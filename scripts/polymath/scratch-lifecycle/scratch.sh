#!/usr/bin/env bash
# scratch.sh — leased agent scratch: create, record, release, reap.
#
# Every run dir is <root>/<repo>/<date>-<purpose>-<session>/ with a lease
# (.scratch.json: owner, purpose, expiry, done) and a manifest
# (scratch-manifest.tsv: one row per path, kind build-cache|evidence|checkout).
# Root: $SCRATCH_ROOT (alias $AUDIT_SCRATCH), else <repo volume>/scratch, else
# $TMPDIR/scratch with a warning. Cleanup reads the lease and manifest, never memory.
#
#   new       <repo> --purpose P [--session S] [--creator C] [--days N]
#                    [--expect-gb N] [--accept-low-space]
#   mk        <run> <build-cache|evidence|checkout> <name>   create + record, print path
#   record    <run> <build-cache|evidence|checkout> <path> [note]
#   status    <run>
#   done      <run> [--evidence-to DIR] [--cite FILE]... [--keep REASON]
#   reap      [--repo R] [--root DIR]... [--scan DIR] [--min-gb N] [--apply]
#   leftovers <repo>
#
# Exit: 0 ok · 1 something kept or found (done/reap/leftovers) ·
#       2 usage/refused/error · 3 free space below threshold (new; nothing created).
# Stock bash 3.2: no associative arrays, no process substitution.
set -euo pipefail

prog="scratch.sh"
die() { echo "$prog: $*" >&2; exit 2; }
manifest_name="scratch-manifest.tsv"
lease_name=".scratch.json"
log_name=".scratch-log"
legacy_manifest="scratch-manifest.tsv"   # audit-scratch 1 used the same name, no lease

# --- helpers ----------------------------------------------------------------

phys() { (cd "$1" 2>/dev/null && pwd -P); }

mount_of() { # mount point of the filesystem holding $1 (spaces allowed)
  df -P "$1" 2>/dev/null | awk 'NR==2 { m=$6; for (i=7; i<=NF; i++) m=m" "$i; print m }'
}
free_kb() { df -Pk "$1" 2>/dev/null | awk 'NR==2 { print $4 }'; }
size_kb() { if [ -e "$1" ]; then du -sk "$1" 2>/dev/null | awk '{ print $1 }'; else echo 0; fi; }
human() {
  awk -v k="$1" 'BEGIN { if (k < 1024) printf "%d KB", k; else if (k < 1048576) printf "%d MB", (k + 512) / 1024; else printf "%.1f GB", k / 1048576 }'
}
gb_of_kb() { awk -v k="$1" 'BEGIN { printf "%.1f", k / 1048576 }'; }
now_epoch() { date -u +%s; }
iso_of() { date -u -r "$1" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -d "@$1" +%Y-%m-%dT%H:%M:%SZ; }
clean_word() { printf '%s' "$1" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9-' '-' | sed 's/--*/-/g; s/^-//; s/-$//' | cut -c1-40; }
clean_text() { printf '%s' "$1" | tr -d '"\\' | tr '\t\n' '  ' | cut -c1-200; }

repo_top() {
  local t
  t="$(git -C "$1" rev-parse --show-toplevel 2>/dev/null)" || die "not a git repository: $1"
  phys "$t"
}
inside() { case "$1/" in "$2"/*) return 0 ;; *) return 1 ;; esac; }
writable_dir() { [ -d "$1" ] && [ -w "$1" ]; }

repo_volume() {
  # _SCRATCH_TEST_VOLUME is a test seam standing in for the repo's mount point.
  if [ -n "${_SCRATCH_TEST_VOLUME:-}" ]; then echo "$_SCRATCH_TEST_VOLUME"; else mount_of "$1"; fi
}

explicit_root() { echo "${SCRATCH_ROOT:-${AUDIT_SCRATCH:-}}"; }

# roots where run dirs may exist (scan order), one per line; $1 = volume
scan_roots() {
  local vol="${1%/}" e; e="$(explicit_root)"
  [ -n "$e" ] && echo "$e"
  echo "$vol/scratch"
  echo "$vol/tmp"                      # legacy: audit-scratch 1 tier 2, ad-hoc scratch
  echo "$vol/.scratch"
  echo "${TMPDIR:-/tmp}/scratch"
  echo "${TMPDIR:-/tmp}/audit-scratch" # legacy fallback
}

lease_get() { # lease_get <run> <key>; the lease is written one field per line
  awk -v k="$2" 'index($0, "  \"" k "\": ") == 1 {
    v = substr($0, length(k) + 7); sub(/,$/, "", v)
    if (v ~ /^".*"$/) v = substr(v, 2, length(v) - 2)
    print v; exit }' "$1/$lease_name" 2>/dev/null
}
lease_set() { # lease_set <run> <key> <json-value>
  local f="$1/$lease_name" tmp="$1/$lease_name.tmp.$$"
  awk -v k="$2" -v v="$3" '
    $0 ~ "^  \"" k "\": " { c = ($0 ~ /,$/) ? "," : ""; print "  \"" k "\": " v c; next } { print }' "$f" > "$tmp"
  mv "$tmp" "$f"
}

actor() { clean_text "${SCRATCH_ACTOR:-${USER:-unknown}}"; }

log_event() { # log_event <run> <action> <kb> <note>
  local root; root="$(dirname "$(dirname "$1")")"
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$(iso_of "$(now_epoch)")" "$(actor)" "$2" "$1" "$3" "$(clean_text "$4")" \
    >> "$root/$log_name" 2>/dev/null || true
}

require_run() { # prints physical run dir or dies
  local run; run="$(phys "$1")" || die "no such run dir: $1"
  [ -f "$run/$manifest_name" ] && [ -f "$run/$lease_name" ] || die "$run is not a run dir from '$prog new' (no lease)"
  echo "$run"
}

check_kind() {
  case "$1" in build-cache|evidence|checkout) ;; *) die "kind must be build-cache, evidence or checkout (got '$1')" ;; esac
}

# --- new --------------------------------------------------------------------

cmd_new() {
  [ $# -ge 1 ] || die "usage: new <repo> --purpose P [--session S] [--creator C] [--days N] [--expect-gb N] [--accept-low-space]"
  local repo="$1"; shift
  local purpose="" session="" creator="" days=14 expect="" accept_low=0
  while [ $# -gt 0 ]; do
    case "$1" in
      --purpose) purpose="${2:-}"; shift 2 ;;
      --session) session="${2:-}"; shift 2 ;;
      --creator) creator="${2:-}"; shift 2 ;;
      --days) days="${2:-}"; shift 2 ;;
      --expect-gb) expect="${2:-}"; shift 2 ;;
      --accept-low-space) accept_low=1; shift ;;
      *) die "new: unknown argument: $1" ;;
    esac
  done
  purpose="$(clean_word "$purpose")"
  [ -n "$purpose" ] || die "new: --purpose is required (what this scratch is for, e.g. audit, gate-build, bisect)"
  case "$days" in ''|*[!0-9]*) die "--days takes a whole number" ;; esac
  case "$expect" in ''|*[!0-9.]*) [ -z "$expect" ] || die "--expect-gb takes a number" ;; esac
  [ -n "$session" ] || session="$(od -An -N3 -tx1 /dev/urandom | tr -d ' \n')"
  session="$(clean_word "$session")"
  [ -n "$creator" ] || creator="$(actor)"

  local top name vol
  top="$(repo_top "$repo")"; name="$(basename "$top")"
  vol="$(repo_volume "$top")"
  [ -n "$vol" ] || die "cannot determine the volume of $top"

  local tier="" parent="" notes="" e pp
  e="$(explicit_root)"
  if [ -n "$e" ]; then
    if ! writable_dir "$e"; then
      notes="${notes}note: SCRATCH_ROOT=$e is not an existing writable directory; skipped
"
    elif inside "$(phys "$e")" "$top"; then
      notes="${notes}note: SCRATCH_ROOT=$e is inside the repo working tree; skipped
"
    else
      tier=explicit; parent="$e"
    fi
  fi
  if [ -z "$tier" ]; then
    local vs="${vol%/}/scratch"
    if { [ -d "$vs" ] && writable_dir "$vs"; } || { [ ! -d "$vs" ] && writable_dir "$vol"; }; then
      pp="$vs"; [ -d "$vs" ] && pp="$(phys "$vs")"
      if inside "$pp" "$top"; then
        notes="${notes}note: $vs is inside the repo working tree; skipped
"
      else
        tier=volume; parent="$vs"
      fi
    fi
  fi
  if [ -z "$tier" ]; then
    writable_dir "${TMPDIR:-/tmp}" || die "no writable scratch root (set SCRATCH_ROOT to an existing writable directory)"
    tier=fallback; parent="${TMPDIR:-/tmp}"; parent="${parent%/}/scratch"
  fi

  local run_id run
  run_id="$(date +%Y%m%d)-$purpose-$session"
  run="${parent%/}/$name/$run_id"
  [ ! -e "$run" ] || die "run dir already exists: $run (pass a different --session)"

  local probe="$parent"
  while [ ! -d "$probe" ]; do probe="$(dirname "$probe")"; done
  local free scratch_vol factor=2 space=unknown
  free="$(free_kb "$probe")"; scratch_vol="$(mount_of "$probe")"
  [ "$tier" = fallback ] && factor=4
  if [ -n "$expect" ]; then
    if awk -v f="$free" -v e="$expect" -v x="$factor" 'BEGIN { exit !(f >= e * x * 1048576) }'; then space=ok; else space=low; fi
  fi

  printf '%s' "$notes"
  echo "tier=$tier"
  echo "repo=$top"
  echo "repo-volume=$vol"
  echo "scratch-volume=$scratch_vol"
  echo "free-gb=$(gb_of_kb "$free")"
  echo "expect-gb=${expect:-unknown}"
  echo "space=$space"
  if [ "$tier" = fallback ]; then
    echo "WARNING: fallback scratch on the system temp volume ($scratch_vol, $(gb_of_kb "$free") GB free); no writable scratch root on the repo volume ($vol). Say so in the report."
  fi
  if [ "$space" = low ] && [ "$accept_low" -eq 0 ]; then
    echo "STOP: free space is below ${factor}x the expected size; ask the owner, then re-run with --accept-low-space or another SCRATCH_ROOT. Nothing was created." >&2
    exit 3
  fi

  local created exp commit
  created="$(now_epoch)"; exp=$((created + days * 86400))
  commit="$(git -C "$top" rev-parse --short=12 HEAD 2>/dev/null || echo none)"
  mkdir -p "$run"
  {
    printf '{\n'
    printf '  "schema": 1,\n'
    printf '  "created": "%s",\n' "$(iso_of "$created")"
    printf '  "creator": "%s",\n' "$(clean_text "$creator")"
    printf '  "repo": "%s",\n' "$name"
    printf '  "commit": "%s",\n' "$commit"
    printf '  "purpose": "%s",\n' "$purpose"
    printf '  "expires": "%s",\n' "$(iso_of "$exp")"
    printf '  "expires_epoch": %s,\n' "$exp"
    printf '  "done": false,\n'
    printf '  "kept": ""\n'
    printf '}\n'
  } > "$run/$lease_name"
  printf '# scratch-lifecycle manifest v1\n# kind\tpath\tnote\n' > "$run/$manifest_name"
  run="$(phys "$run")"
  log_event "$run" new 0 "$purpose"
  echo "run-dir=$run"
}

# --- record / mk ------------------------------------------------------------

rel_in_run() { # relpath of $2 under run $1, or die
  local run="$1" path="$2" abs head tail=""
  case "$path" in /*) abs="$path" ;; *) abs="$(pwd -P)/$path" ;; esac
  head="$abs"
  while [ ! -d "$head" ]; do tail="/$(basename "$head")$tail"; head="$(dirname "$head")"; done
  abs="$(phys "$head")$tail"
  inside "$abs" "$run" || die "$path is outside the run dir $run; point every clone and build dir at the run dir"
  [ "$abs" != "$run" ] || die "record a path inside the run dir, not the run dir itself"
  safe_name "${abs#"$run"/}"
  echo "${abs#"$run"/}"
}

# The manifest is TSV and its names reach shell loops and awk: only names that
# survive both verbatim are recorded. Anything else stays unrecorded, and so kept.
safe_name() {
  case "$1" in
    *[!A-Za-z0-9._/@+=,-]*) die "name $(printf '%q' "$1") has a character outside A-Z a-z 0-9 . _ - / @ + = , (no spaces, quotes or shell syntax); rename it" ;;
  esac
}

cmd_record() {
  [ $# -ge 3 ] || die "usage: record <run> <build-cache|evidence|checkout> <path> [note]"
  local run m rel; run="$(require_run "$1")"; m="$run/$manifest_name"
  check_kind "$2"
  rel="$(rel_in_run "$run" "$3")"
  case "$rel" in "$manifest_name"|"$lease_name") die "the lease and manifest are not scratch paths" ;; esac
  if awk -F'\t' -v r="$rel" '!/^#/ && $2 == r { f=1 } END { exit !f }' "$m"; then
    echo "$rel already recorded" >&2; return 0
  fi
  printf '%s\t%s\t%s\n' "$2" "$rel" "$(clean_text "${4:-}")" >> "$m"
}

cmd_mk() {
  [ $# -eq 3 ] || die "usage: mk <run> <build-cache|evidence|checkout> <name>"
  local run; run="$(require_run "$1")"
  check_kind "$2"
  case "$3" in /*|*..*|'') die "mk takes a name relative to the run dir" ;; esac
  safe_name "$3"
  mkdir -p "$run/$3"
  if [ "$2" = build-cache ] && [ ! -e "$run/$3/CACHEDIR.TAG" ]; then
    printf 'Signature: 8a477f597d28d172789f06886806bc55\n# Cache directory tag created by scratch-lifecycle; contents are regenerable.\n' > "$run/$3/CACHEDIR.TAG"
  fi
  cmd_record "$run" "$2" "$run/$3" >/dev/null
  echo "$run/$3"
}

# --- status / done ----------------------------------------------------------

top_unrecorded() { # top-level entries of run $1 the manifest does not cover, one per line
  local run="$1" entry base
  for entry in "$run"/* "$run"/.[!.]*; do
    [ -e "$entry" ] || [ -L "$entry" ] || continue
    base="${entry##*/}"
    case "$base" in "$manifest_name"|"$lease_name"|"$lease_name".tmp.*) continue ;; esac
    # ENVIRON, not -v: awk -v rewrites backslashes and rejects newlines in the value.
    if ! r="$base" awk -F'\t' 'BEGIN { r = ENVIRON["r"] } !/^#/ { split($2, a, "/"); if (a[1] == r) f=1 } END { exit !f }' "$run/$manifest_name"; then
      printf '%s\n' "$(printf '%s' "$base" | tr '\n' '?')"   # a newline in a name shows as ?
    fi
  done
}

cmd_status() {
  [ $# -eq 1 ] || die "usage: status <run>"
  local run kind rel note kb; run="$(require_run "$1")"
  echo "run-dir=$run"
  echo "purpose=$(lease_get "$run" purpose) creator=$(lease_get "$run" creator) expires=$(lease_get "$run" expires) done=$(lease_get "$run" done)"
  printf '%-12s %10s  %s\n' kind size path
  while IFS='	' read -r kind rel note; do
    case "$kind" in '#'*|'') continue ;; esac
    [ -e "$run/$rel" ] || { printf '%-12s %10s  %s\n' "$kind" gone "$rel"; continue; }
    printf '%-12s %10s  %s\n' "$kind" "$(human "$(size_kb "$run/$rel")")" "$rel"
  done < "$run/$manifest_name"
  local u; while IFS= read -r u; do
    [ -n "$u" ] || continue
    printf '%-12s %10s  %s\n' unrecorded "$(human "$(size_kb "$run/$u")")" "$u"
  done <<EOF
$(top_unrecorded "$run")
EOF
}

cited() { # cited <run> <rel> <cite-file>...
  local run="$1" rel="$2" id f; shift 2; id="$(basename "$run")"
  for f in "$@"; do grep -F -q -e "$run/$rel" -e "$id/$rel" "$f" 2>/dev/null && return 0; done
  return 1
}

# why a checkout cannot be deleted, or nothing if it can
# Uncertainty keeps: a git that fails (missing, safe.directory, corrupt repo)
# cannot prove the checkout is clean and pushed, so it is not deleted.
checkout_blocker() {
  local p="$1" st lost
  [ -e "$p/.git" ] || return 0
  st="$(git -C "$p" status --porcelain 2>/dev/null)" || { echo "a git that failed (git status), so it is not provably clean"; return 0; }
  [ -z "$st" ] || { echo "uncommitted changes"; return 0; }
  # Unborn HEAD in a working git: nothing was ever committed, and status was clean.
  git -C "$p" rev-parse -q --verify HEAD >/dev/null 2>&1 || return 0
  if [ -f "$p/.git" ]; then   # linked worktree: shares refs and stash with its main repo
    lost="$(git -C "$p" rev-list -n1 HEAD --not --branches --remotes --tags 2>/dev/null)" \
      || { echo "a git that failed (git rev-list), so it is not provably pushed"; return 0; }
  else                        # clone: its local branches and stash die with it
    if git -C "$p" rev-parse -q --verify refs/stash >/dev/null 2>&1; then echo "a stash"; return 0; fi
    lost="$(git -C "$p" rev-list -n1 HEAD --branches --not --remotes 2>/dev/null)" \
      || { echo "a git that failed (git rev-list), so it is not provably pushed"; return 0; }
  fi
  [ -z "$lost" ] || echo "commits not on any remote or surviving branch"
}

remove_path() {
  local p="$1" common
  if [ -f "$p/.git" ] && common="$(git -C "$p" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)"; then
    rm -rf "$p"; git --git-dir="$common" worktree prune 2>/dev/null || true
  else
    rm -rf "$p"
  fi
}

prune_parents() { # remove now-empty parents of a deleted nested entry, never the run dir
  local run="$1" d; d="$(dirname "$2")"
  while [ "$d" != . ] && rmdir "$run/$d" 2>/dev/null; do d="$(dirname "$d")"; done
}

remove_run_if_empty() { # $1 run; returns 0 if removed
  local run="$1" left
  left="$(find "$run" -mindepth 1 ! -name "$manifest_name" ! -name "$lease_name" | head -1)"
  [ -z "$left" ] || return 1
  rm -rf "$run"; rmdir "$(dirname "$run")" 2>/dev/null || true
}

cmd_done() {
  [ $# -ge 1 ] || die "usage: done <run> [--evidence-to DIR] [--cite FILE]... [--keep REASON]"
  local run; run="$(require_run "$1")"; shift
  local ev_to="" keep="" cites=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --evidence-to) ev_to="${2:-}"; [ -n "$ev_to" ] || die "--evidence-to needs a directory"; shift 2 ;;
      --cite) [ -f "${2:-}" ] || die "--cite needs an existing file"; cites="$cites
$2"; shift 2 ;;
      --keep) keep="$(clean_text "${2:-}")"; [ -n "$keep" ] || die "--keep needs a reason"; shift 2 ;;
      *) die "done: unknown argument: $1" ;;
    esac
  done
  set --; local c
  while IFS= read -r c; do [ -n "$c" ] && set -- "$@" "$c"; done <<EOF
$cites
EOF

  if [ -n "$keep" ]; then
    lease_set "$run" kept "\"$keep\""
    log_event "$run" keep "$(size_kb "$run")" "$keep"
    echo "kept: $keep ($(human "$(size_kb "$run")") in $run; lease expires $(lease_get "$run" expires))"
    return 1
  fi

  if [ -n "$ev_to" ]; then
    mkdir -p "$ev_to" || die "cannot create $ev_to"
    ev_to="$(phys "$ev_to")"
    inside "$ev_to" "$run" && die "--evidence-to must be outside the run dir"
  fi

  # pass 1: decide; nothing is deleted while any decision is still open
  local kind rel note reasons="" freed=0 n=0 kb b id
  id="$(basename "$run")"
  while IFS='	' read -r kind rel note; do
    case "$kind" in '#'*|'') continue ;; esac
    [ -e "$run/$rel" ] || continue
    if [ "$kind" != evidence ] && [ $# -gt 0 ] && cited "$run" "$rel" "$@"; then
      die "the report cites $kind path $id/$rel; record what it needs as evidence (mk ... evidence) and re-run done"
    fi
  done < "$run/$manifest_name"

  # pass 2: release build caches (regenerable by definition), copy evidence out,
  # delete clean checkouts; everything else is kept with a reason.
  local tmp="$run/$manifest_name.tmp.$$"
  : > "$tmp"
  while IFS= read -r line; do
    case "$line" in '#'*|'') printf '%s\n' "$line" >> "$tmp"; continue ;; esac
    kind="${line%%	*}"; rel="${line#*	}"; rel="${rel%%	*}"
    [ -e "$run/$rel" ] || continue
    kb="$(size_kb "$run/$rel")"
    case "$kind" in
      build-cache)
        remove_path "$run/$rel"; prune_parents "$run" "$rel"
        freed=$((freed + kb)); n=$((n + 1)); echo "released build-cache $rel ($(human "$kb"))" ;;
      evidence)
        if [ -z "$ev_to" ]; then
          printf '%s\n' "$line" >> "$tmp"; reasons="${reasons}evidence $rel not copied out (pass --evidence-to DIR); "
        else
          mkdir -p "$ev_to/$id/$(dirname "$rel")"
          cp -R "$run/$rel" "$ev_to/$id/$(dirname "$rel")/"
          if diff -r "$run/$rel" "$ev_to/$id/$rel" >/dev/null 2>&1; then
            remove_path "$run/$rel"; prune_parents "$run" "$rel"
            freed=$((freed + kb)); n=$((n + 1)); echo "copied evidence $rel -> $ev_to/$id/$rel"
          else
            printf '%s\n' "$line" >> "$tmp"; reasons="${reasons}evidence $rel copy did not verify; "
          fi
        fi ;;
      checkout)
        b="$(checkout_blocker "$run/$rel")"
        if [ -n "$b" ]; then
          printf '%s\n' "$line" >> "$tmp"; reasons="${reasons}checkout $rel has $b; "
        else
          remove_path "$run/$rel"; prune_parents "$run" "$rel"
          freed=$((freed + kb)); n=$((n + 1)); echo "released checkout $rel ($(human "$kb"))"
        fi ;;
    esac
  done < "$run/$manifest_name"
  mv "$tmp" "$run/$manifest_name"

  local u; while IFS= read -r u; do
    [ -n "$u" ] && reasons="${reasons}unrecorded $u (classify with record); "
  done <<EOF
$(top_unrecorded "$run")
EOF

  if [ -z "$reasons" ]; then
    lease_set "$run" done true
    log_event "$run" done "$freed" "released $n path(s)"
    remove_run_if_empty "$run" || true
    echo "scratch released: $(human "$freed") ($n path(s))"
    return 0
  fi
  reasons="${reasons%; }"
  lease_set "$run" kept "\"$reasons\""
  log_event "$run" done-partial "$freed" "$reasons"
  echo "scratch released: $(human "$freed") ($n path(s))"
  echo "kept: $reasons"
  return 1
}

# --- reap / leftovers -------------------------------------------------------

may_exist() { # present, or not provably absent (an unsearchable parent): keep either way
  [ -e "$1" ] || [ -L "$1" ] || ! [ -x "$(dirname "$1")" ]
}

only_build_cache_left() { # run has nothing but build-cache entries (or nothing)
  local run="$1" kind rel note
  [ -r "$run/$manifest_name" ] || return 1
  [ -z "$(top_unrecorded "$run")" ] || return 1
  # The names are tested here, never handed to a shell that would parse them.
  while IFS='	' read -r kind rel note; do
    case "$kind" in '#'*|''|build-cache) continue ;; esac
    [ -n "$rel" ] || continue
    if may_exist "$run/$rel"; then return 1; fi
  done < "$run/$manifest_name"
  return 0
}

run_holds_work() { # first reason a done-flagged run must not be deleted wholesale, or nothing
  local run="$1" kind rel note b u
  [ -r "$run/$manifest_name" ] || { echo "unreadable manifest"; return 0; }
  u="$(top_unrecorded "$run")"; u="${u%%$'\n'*}"
  [ -z "$u" ] || { echo "unrecorded $u"; return 0; }
  while IFS='	' read -r kind rel note; do
    case "$kind" in '#'*|''|build-cache) continue ;; esac
    [ -n "$rel" ] || continue
    may_exist "$run/$rel" || continue
    case "$kind" in
      checkout) b="$(checkout_blocker "$run/$rel")"; [ -z "$b" ] || { echo "checkout $rel has $b"; return 0; } ;;
      *) echo "$kind $rel"; return 0 ;;
    esac
  done < "$run/$manifest_name"
}

is_run() { [ -f "$1/$lease_name" ] || [ -f "$1/$legacy_manifest" ]; }

reap_run() { # reap_run <run> <apply>; one row per run dir
  local r="$1" apply="$2" kb state
  kb="$(size_kb "$r")"
  if [ ! -f "$r/$lease_name" ]; then
    reap_attention=$((reap_attention + 1))
    printf '%-22s %10s  %s\n' legacy-no-lease "$(human "$kb")" "$r"; return 0
  fi
  if [ "$(lease_get "$r" done)" = true ]; then
    # done sets the flag only once nothing is left, but a hand edit or a crash
    # between the flag and the removal must not turn it into a delete switch.
    if [ -n "$(run_holds_work "$r")" ]; then state=done-holds-work; else state=delete-done; fi
  elif [ "$(lease_get "$r" expires_epoch)" -lt "$(now_epoch)" ] 2>/dev/null; then
    if only_build_cache_left "$r"; then state=delete-expired-cache; else state=expired-ask-admin; fi
  else
    state=active
  fi
  case "$state" in
    delete-*)
      reap_attention=$((reap_attention + 1))
      if [ "$apply" -eq 1 ]; then
        log_event "$r" "reap-${state#delete-}" "$kb" "creator=$(lease_get "$r" creator)"
        rm -rf "$r"; rmdir "$(dirname "$r")" 2>/dev/null || true
        reap_freed=$((reap_freed + kb)); state="deleted-${state#delete-}"
      fi ;;
    expired-ask-admin|done-holds-work) reap_attention=$((reap_attention + 1)) ;;
  esac
  printf '%-22s %10s  %s  (creator=%s purpose=%s expires=%s)\n' "$state" "$(human "$kb")" "$r" \
    "$(lease_get "$r" creator)" "$(lease_get "$r" purpose)" "$(lease_get "$r" expires)"
}

no_lease_row() {
  reap_attention=$((reap_attention + 1))
  printf '%-22s %10s  %s\n' no-lease "$(human "$(size_kb "$1")")" "$1"
}

reap_root() { # reap_root <root> <apply>: <root>/<repo>/<run>, or a flat <root>/<run>
  local root="$1" apply="$2" d r has_runs
  for d in "$root"/* "$root"/.[!.]*; do
    [ -d "$d" ] || continue
    if is_run "$d"; then reap_run "$d" "$apply"; continue; fi
    has_runs=0
    for r in "$d"/*; do [ -d "$r" ] && is_run "$r" && has_runs=1; done
    if [ "$has_runs" -eq 0 ]; then no_lease_row "$d"; continue; fi
    for r in "$d"/*; do
      [ -d "$r" ] || continue
      if is_run "$r"; then reap_run "$r" "$apply"; else no_lease_row "$r"; fi
    done
  done
  # interrupted git transfers leave tmp_pack_* behind; report only
  find "$root" -path '*/objects/pack/tmp_pack_*' -mtime +1 2>/dev/null | while IFS= read -r p; do
    printf '%-22s %10s  %s\n' orphan-tmp-pack "$(human "$(size_kb "$p")")" "$p"
  done || true
}

scan_build_dirs() { # report large in-tree build output under repos in $1; never deletes
  local dir="$1" min_kb="$2" g repo b kb
  find "$dir" -maxdepth 4 -name .git -prune 2>/dev/null | while IFS= read -r g; do
    repo="$(dirname "$g")"
    for b in target node_modules .venv dist DerivedData .build; do
      [ -d "$repo/$b" ] || continue
      kb="$(size_kb "$repo/$b")"
      [ "$kb" -ge "$min_kb" ] || continue
      printf '%-22s %10s  %s  (last commit %s)\n' in-tree-build "$(human "$kb")" "$repo/$b" \
        "$(git -C "$repo" log -1 --format=%cs 2>/dev/null || echo unknown)"
    done
    [ -d "$g/objects/pack" ] || continue
    find "$g/objects/pack" -name 'tmp_pack_*' -mtime +1 2>/dev/null | while IFS= read -r p; do
      printf '%-22s %10s  %s\n' orphan-tmp-pack "$(human "$(size_kb "$p")")" "$p"
    done || true
  done || true
}

cmd_reap() {
  local apply=0 roots="" repo="" scan="" min_gb=5
  while [ $# -gt 0 ]; do
    case "$1" in
      --apply) apply=1; shift ;;
      --root) roots="$roots
${2:?--root needs a directory}"; shift 2 ;;
      --repo) repo="${2:?--repo needs a path}"; shift 2 ;;
      --scan) scan="${2:?--scan needs a directory}"; shift 2 ;;
      --min-gb) min_gb="${2:?--min-gb needs a number}"; shift 2 ;;
      *) die "reap: unknown argument: $1" ;;
    esac
  done
  if [ -z "$roots" ]; then
    local vol
    if [ -n "$repo" ]; then vol="$(repo_volume "$(repo_top "$repo")")"; else vol="$(repo_volume "$(pwd -P)")"; fi
    roots="$(scan_roots "$vol")"
  fi
  reap_freed=0; reap_attention=0
  [ "$apply" -eq 1 ] && echo "mode=apply (deletes done runs and expired build-cache-only runs; reports everything else)" \
                     || echo "mode=report (nothing deleted; --apply deletes only done runs and expired build-cache-only runs)"
  local seen="" r p
  while IFS= read -r r; do
    [ -n "$r" ] && [ -d "$r" ] || continue
    p="$(phys "$r")"
    case " $seen " in *" $p "*) continue ;; esac
    seen="$seen $p"
    echo "root=$p"
    reap_root "$p" "$apply"
  done <<EOF
$roots
EOF
  if [ -n "$scan" ]; then
    local rows
    echo "scan=$scan (in-tree build output >= ${min_gb} GB; report only)"
    rows="$(scan_build_dirs "$scan" "$(awk -v g="$min_gb" 'BEGIN { printf "%d", g * 1048576 }')")"
    [ -z "$rows" ] || { echo "$rows"; reap_attention=$((reap_attention + $(printf '%s\n' "$rows" | wc -l))); }
  fi
  [ "$apply" -eq 0 ] || echo "freed=$(human "$reap_freed")"
  [ "$reap_attention" -eq 0 ] && return 0
  echo "ASK: $reap_attention item(s) above are not active leases; delete-* rows go with --apply, the rest are the admin's call."
  return 1
}

cmd_leftovers() {
  [ $# -eq 1 ] || die "usage: leftovers <repo>"
  local top name vol r d p found=0 seen=""
  top="$(repo_top "$1")"; name="$(basename "$top")"; vol="$(repo_volume "$top")"
  while IFS= read -r r; do
    p="${r%/}/$name"
    [ -d "$p" ] || continue
    p="$(phys "$p")"
    case " $seen " in *" $p "*) continue ;; esac
    seen="$seen $p"
    for d in "$p"/*; do
      [ -d "$d" ] || continue
      found=$((found + 1))
      if [ -f "$d/$lease_name" ]; then
        echo "leftover $(human "$(size_kb "$d")")  $d  (creator=$(lease_get "$d" creator) done=$(lease_get "$d" done) expires=$(lease_get "$d" expires))"
      else
        echo "leftover $(human "$(size_kb "$d")")  $d  (no lease: classify by hand)"
      fi
    done
  done <<EOF
$(scan_roots "$vol")
EOF
  if [ "$found" -eq 0 ]; then echo "no leftover scratch for $name"; return 0; fi
  echo "ASK: $found run dir(s) for $name. Finish your own with 'done'; leave other creators' active leases alone."
  return 1
}

# --- main -------------------------------------------------------------------

[ $# -ge 1 ] || die "usage: new | mk | record | status | done | reap | leftovers  (see header)"
sub="$1"; shift
case "$sub" in
  new) cmd_new "$@" ;;
  mk) cmd_mk "$@" ;;
  record) cmd_record "$@" ;;
  status) cmd_status "$@" ;;
  done) cmd_done "$@" ;;
  reap) cmd_reap "$@" ;;
  leftovers) cmd_leftovers "$@" ;;
  -h|--help) sed -n '2,20p' "$0" ;;
  *) die "unknown subcommand: $sub" ;;
esac
