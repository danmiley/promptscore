#!/bin/bash
# ledger_stale_check.sh — currency checker for an audit evidence ledger.
#
# Checks one thing: whether the ledger's own `currency:` labels are still true.
# It does not judge whether the work is correct, whether coverage is adequate,
# or whether a claim is well chosen. A green run means "the ledger is not
# lying about currency", never "the subject is sound".
#
# Never mutates the ledger or the repository. The agent applies reviewed edits.
#
# Exit codes:
#   0  every checked claim's recorded currency matches the measured state
#   1  at least one claim needs attention (currency wrong, artifact gone,
#      required field missing)
#   2  cannot check (unreadable ledger, malformed block, duplicate claim ID,
#      not a git repository, no usable hash tool)
#
# Bash 3.2 compatible. No process substitution. Requires: git, awk, sort, wc,
# and one of shasum / sha256sum / openssl.

set -u

PROG="$(basename "$0")"
TAB="$(printf '\t')"
WORK=""

cleanup() {
  if [ -n "$WORK" ] && [ -d "$WORK" ]; then
    rm -rf "$WORK"
  fi
}
trap cleanup EXIT

usage() {
  cat <<EOF
Usage:
  $PROG check <ledger.md> [CLAIM-ID]
  $PROG fingerprint <ledger.md> <CLAIM-ID>

check        verify recorded currency for every claim (or one claim)
fingerprint  print the candidate basis fingerprint and matched path count
             for one claim; does not modify the ledger
EOF
}

die() { echo "$PROG: $1" >&2; exit 2; }

# ---------------------------------------------------------------- hash helpers

HASHER=""
pick_hasher() {
  if command -v shasum >/dev/null 2>&1; then
    HASHER="shasum"
  elif command -v sha256sum >/dev/null 2>&1; then
    HASHER="sha256sum"
  elif command -v openssl >/dev/null 2>&1; then
    HASHER="openssl"
  else
    die "no usable hash tool (need shasum, sha256sum, or openssl)"
  fi
}

hash_file() {
  case "$HASHER" in
    shasum)    shasum -a 256 "$1" | awk '{print $1}' ;;
    sha256sum) sha256sum "$1" | awk '{print $1}' ;;
    openssl)   openssl dgst -sha256 "$1" | awk '{print $NF}' ;;
  esac
}

hash_stdin() {
  case "$HASHER" in
    shasum)    shasum -a 256 | awk '{print $1}' ;;
    sha256sum) sha256sum | awk '{print $1}' ;;
    openssl)   openssl dgst -sha256 | awk '{print $NF}' ;;
  esac
}

hash_string() {
  printf '%s' "$1" | hash_stdin
}

# ------------------------------------------------------------------ ledger I/O

# Flatten the ledger into CLAIM-ID<TAB>key<TAB>value records. Claim blocks open
# with `### <CLAIM-ID> ` where CLAIM-ID matches [A-Z][A-Z0-9]*-[0-9]+; fields are
# `- key: value` lines inside a block. Repeated keys emit repeated records.
flatten_ledger() {
  awk -v OFS="$TAB" '
    /^###[ \t]+[A-Z][A-Z0-9]*-[0-9]+([ \t]|$)/ {
      line = $0
      sub(/^###[ \t]+/, "", line)
      id = line
      sub(/[ \t].*$/, "", id)
      print "@@CLAIM", id, ""
      cur = id
      next
    }
    /^###/ { cur = ""; next }
    /^##[^#]/ { cur = ""; next }
    cur != "" && /^-[ \t]+[a-z][a-z0-9-]*:/ {
      line = $0
      sub(/^-[ \t]+/, "", line)
      pos = index(line, ":")
      key = substr(line, 1, pos - 1)
      val = substr(line, pos + 1)
      sub(/^[ \t]+/, "", val)
      sub(/[ \t]+$/, "", val)
      gsub(/^`|`$/, "", val)
      print cur, key, val
    }
  ' "$1"
}

field() { # $1=claim, $2=key -> first value, empty when absent
  awk -F"$TAB" -v c="$1" -v k="$2" '$1==c && $2==k {print $3; exit}' "$WORK/flat"
}

field_all() { # $1=claim, $2=key -> every value, one per line
  awk -F"$TAB" -v c="$1" -v k="$2" '$1==c && $2==k {print $3}' "$WORK/flat"
}

claim_ids() {
  awk -F"$TAB" '$1=="@@CLAIM" {print $2}' "$WORK/flat"
}

# ------------------------------------------------------------------ fingerprint

FP_VALUE=""
FP_COUNT=0
FP_MATCHED_LEDGER="no"

# compute_fingerprint <repo_root> <ledger_rel_path> <pathspec-file>
# Enumerates tracked + untracked-non-ignored files matching the pathspecs,
# hashes each one's content (deleted-but-indexed files hash as ABSENT so a
# deletion moves the fingerprint), then hashes the sorted stream.
compute_fingerprint() {
  local root="$1" ledger_rel="$2" specfile="$3"
  local spec p h ph
  set --
  while IFS= read -r spec; do
    [ -n "$spec" ] || continue
    set -- "$@" "$spec"
  done < "$specfile"
  [ "$#" -gt 0 ] || return 1

  if ! git -C "$root" ls-files -z --cached --others --exclude-standard -- "$@" \
      > "$WORK/paths.z" 2>"$WORK/lserr"; then
    return 1
  fi

  : > "$WORK/pairs"
  FP_MATCHED_LEDGER="no"
  while IFS= read -r -d '' p; do
    [ -n "$p" ] || continue
    if [ "$p" = "$ledger_rel" ]; then
      FP_MATCHED_LEDGER="yes"
    fi
    if [ -f "$root/$p" ]; then
      h="$(hash_file "$root/$p")"
    else
      h="ABSENT"
    fi
    ph="$(hash_string "$p")"
    printf '%s\t%s\t%s\n' "$ph" "$h" "$p" >> "$WORK/pairs"
  done < "$WORK/paths.z"

  FP_COUNT="$(awk 'END{print NR+0}' "$WORK/pairs")"
  LC_ALL=C sort -t"$TAB" -k1,1 "$WORK/pairs" > "$WORK/pairs.sorted"
  FP_VALUE="sha256:$(hash_stdin < "$WORK/pairs.sorted")"
  return 0
}

write_pathspecs() { # $1=claim -> $WORK/specs, returns 1 when none
  field_all "$1" evidence-basis-path > "$WORK/specs"
  [ -s "$WORK/specs" ]
}

# ----------------------------------------------------------------------- checks

FAILED=0

problem() { # claim, code, detail
  echo "FAIL $1  $2: $3"
  FAILED=1
}

advise() { # claim, code, detail
  echo "note $1  $2: $3"
}

is_exempt_class() {
  case "$1" in
    assumption|owner-decision) return 0 ;;
    *) return 1 ;;
  esac
}

check_contract() { # $1=claim, $2=class, $3=trust
  local claim="$1" class="$2" trust="$3" v

  if [ -z "$(field "$claim" falsifier)" ]; then
    problem "$claim" "missing-field" "no falsifier; every claim names the observation that would refute it"
  fi
  if [ -z "$(field "$claim" criterion)" ]; then
    problem "$claim" "missing-field" "no criterion; a claim must cite a prior standard clause"
  fi
  if [ -z "$(field "$claim" trust-reason)" ]; then
    problem "$claim" "missing-field" "no trust-reason; state why the trust contract is met or which condition is missing"
  fi

  if [ "$class" = "measurement" ]; then
    for v in measured threshold comparison result; do
      if [ -z "$(field "$claim" "$v")" ]; then
        problem "$claim" "missing-field" "measurement class requires '$v'; \"passed\" alone is forbidden"
      fi
    done
  fi

  if [ "$class" = "owner-decision" ] && [ -z "$(field "$claim" citation)" ]; then
    problem "$claim" "missing-field" "owner-decision requires a citation to the owner's decision"
  fi

  if ! is_exempt_class "$class" && [ -z "$(field "$claim" basis-derivation)" ]; then
    problem "$claim" "missing-field" "no basis-derivation; say how the affected-path set was derived so its breadth is reviewable"
  fi

  if [ "$trust" = "trusted" ] && [ -n "$(field "$claim" artifact)" ] \
     && [ -z "$(field "$claim" artifact-hash)" ]; then
    problem "$claim" "missing-field" "trusted claim cites an artifact with no artifact-hash"
  fi
}

check_artifact() { # $1=claim, $2=repo_root
  local claim="$1" root="$2" art hash actual
  art="$(field "$claim" artifact)"
  [ -n "$art" ] || return 0
  hash="$(field "$claim" artifact-hash)"

  if [ ! -f "$root/$art" ]; then
    problem "$claim" "artifact-absent" "$art is not present here; regenerate with the recorded command (absence is expected in a fresh clone when the artifact is git-ignored)"
    return 0
  fi
  if [ -n "$hash" ]; then
    actual="sha256:$(hash_file "$root/$art")"
    case "$hash" in
      sha256:*) : ;;
      *) hash="sha256:$hash" ;;
    esac
    if [ "$actual" != "$hash" ]; then
      problem "$claim" "artifact-hash-mismatch" "$art content changed since the evidence was recorded"
    fi
  fi
}

check_claim() { # $1=claim, $2=repo_root, $3=ledger_rel
  local claim="$1" root="$2" ledger_rel="$3"
  local class currency trust recorded

  class="$(field "$claim" evidence-class)"
  currency="$(field "$claim" currency)"
  trust="$(field "$claim" trust)"

  if [ -z "$class" ]; then
    problem "$claim" "missing-field" "no evidence-class"
    class="unknown"
  fi
  if [ -z "$currency" ]; then
    problem "$claim" "missing-field" "no currency"
    currency="unknown"
  fi

  check_contract "$claim" "$class" "$trust"

  if [ "$currency" = "invalidated" ]; then
    advise "$claim" "invalidated" "retained as disclosure; not currency-checked"
    if [ -z "$(field "$claim" replaced-by)" ]; then
      advise "$claim" "no-replacement" "invalidated with no replaced-by; confirm nothing still depends on it"
    fi
    return 0
  fi

  if is_exempt_class "$class"; then
    advise "$claim" "basis-exempt" "$class claims are not file-derived; currency is a manual trust review"
    return 0
  fi

  recorded="$(field "$claim" evidence-basis-fingerprint)"
  if [ -z "$(field "$claim" evidence-basis-commit)" ]; then
    problem "$claim" "missing-field" "no evidence-basis-commit"
  fi
  if [ -z "$recorded" ]; then
    problem "$claim" "missing-field" "no evidence-basis-fingerprint; run '$PROG fingerprint' after capturing evidence"
    return 0
  fi
  if ! write_pathspecs "$claim"; then
    problem "$claim" "missing-field" "no evidence-basis-path"
    return 0
  fi
  if ! compute_fingerprint "$root" "$ledger_rel" "$WORK/specs"; then
    problem "$claim" "bad-pathspec" "git could not resolve the basis pathspecs: $(head -1 "$WORK/lserr" 2>/dev/null)"
    return 0
  fi
  if [ "$FP_COUNT" -eq 0 ]; then
    problem "$claim" "basis-empty" "no files match the basis pathspecs; the basis cannot detect any change"
    return 0
  fi
  if [ "$FP_MATCHED_LEDGER" = "yes" ]; then
    advise "$claim" "basis-includes-ledger" "a basis pathspec matches the ledger itself; editing the ledger will churn this claim"
  fi

  case "$recorded" in
    sha256:*) : ;;
    *) recorded="sha256:$recorded" ;;
  esac

  if [ "$FP_VALUE" = "$recorded" ]; then
    if [ "$currency" = "stale" ]; then
      advise "$claim" "stale-but-basis-unchanged" "marked stale for a non-file reason; regenerate or re-adjudicate, then update currency"
    fi
  else
    if [ "$currency" = "current" ]; then
      problem "$claim" "basis-fingerprint-mismatch" "$FP_COUNT matched files no longer hash to the recorded basis; mark stale and regenerate ($FP_VALUE)"
    else
      advise "$claim" "stale-confirmed" "recorded currency '$currency' agrees with the measured change"
    fi
  fi

  check_artifact "$claim" "$root"
}

# ------------------------------------------------------------------------- main

[ "$#" -ge 2 ] || { usage >&2; exit 2; }
cmd="$1"; ledger="$2"; only="${3:-}"

[ -f "$ledger" ] || die "ledger not found: $ledger"
pick_hasher

# Resolve both sides physically: `pwd` is logical by default while git reports a
# physical path, so on a host where the tree sits under a symlink (/tmp on macOS)
# the prefix strip below silently fails and leaks an absolute host path into
# output the agent may copy into the ledger.
ledger_dir="$(cd "$(dirname "$ledger")" && pwd -P)"
repo_root="$(git -C "$ledger_dir" rev-parse --show-toplevel 2>/dev/null)" \
  || die "not inside a git repository: $ledger"
[ -n "$repo_root" ] || die "not inside a git repository: $ledger"
repo_root="$(cd "$repo_root" && pwd -P)"
# The prefix is quoted inside ${..} so a repo path containing glob
# metacharacters is stripped literally rather than matched as a pattern.
ledger_rel="${ledger_dir#"$repo_root"/}/$(basename "$ledger")"
if [ "$ledger_dir" = "$repo_root" ]; then
  ledger_rel="$(basename "$ledger")"
fi

WORK="$(mktemp -d "${TMPDIR:-/tmp}/ledger-stale.XXXXXX")" || die "cannot create temp dir"

if grep -q "$TAB" "$ledger"; then
  die "ledger contains a tab character; field values must be tab-free for mechanical parsing"
fi

flatten_ledger "$ledger" > "$WORK/flat"
claim_ids > "$WORK/ids"

if [ ! -s "$WORK/ids" ]; then
  die "no claim blocks found (expected '### <CLAIM-ID> ...' headings)"
fi
dupes="$(LC_ALL=C sort "$WORK/ids" | uniq -d)"
if [ -n "$dupes" ]; then
  die "duplicate claim IDs: $(echo "$dupes" | tr '\n' ' ')"
fi

case "$cmd" in
  fingerprint)
    [ -n "$only" ] || { usage >&2; exit 2; }
    grep -qx "$only" "$WORK/ids" || die "no such claim: $only"
    class="$(field "$only" evidence-class)"
    if is_exempt_class "$class"; then
      die "$only is class '$class' and carries no file basis"
    fi
    write_pathspecs "$only" || die "$only has no evidence-basis-path"
    compute_fingerprint "$repo_root" "$ledger_rel" "$WORK/specs" \
      || die "git could not resolve the basis pathspecs for $only"
    echo "claim:        $only"
    echo "matched:      $FP_COUNT file(s)"
    echo "fingerprint:  $FP_VALUE"
    echo "commit:       $(git -C "$repo_root" rev-parse HEAD 2>/dev/null)"
    echo "dirty:        $(git -C "$repo_root" status --porcelain 2>/dev/null | awk 'END{print (NR>0)?"yes":"no"}')"
    exit 0
    ;;
  check) : ;;
  *) usage >&2; exit 2 ;;
esac

if [ -n "$only" ]; then
  grep -qx "$only" "$WORK/ids" || die "no such claim: $only"
  echo "$only" > "$WORK/todo"
else
  cp "$WORK/ids" "$WORK/todo"
fi

echo "ledger:  $ledger_rel"
echo "subject: $(git -C "$repo_root" rev-parse HEAD 2>/dev/null) ($(git -C "$repo_root" status --porcelain 2>/dev/null | awk 'END{print (NR>0)?"dirty worktree":"clean worktree"}'))"
echo

checked=0
while IFS= read -r cid; do
  [ -n "$cid" ] || continue
  check_claim "$cid" "$repo_root" "$ledger_rel"
  checked=$((checked + 1))
done < "$WORK/todo"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "$checked claim(s) checked; recorded currency matches the measured state."
  echo "This is a currency check, not proof of correctness or coverage."
  exit 0
fi
echo "$checked claim(s) checked; at least one needs attention (see FAIL lines)."
echo "This is a currency check, not proof of correctness or coverage."
exit 1
