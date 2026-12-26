---
name: scratch-lifecycle
description: "Use whenever a task is about to create anything outside the working tree — a clone, a worktree, a build or target dir (CARGO_TARGET_DIR, --target-dir), coverage or bisect builds, an install target, a download — and before reporting any such task done. Puts scratch under one leased root, <volume>/scratch/<repo>/<date>-<purpose>-<session>/, with owner, purpose, and expiry recorded at creation; keeps evidence out of build caches; releases build caches at close-out without asking and says what was released or kept; reaps only by rule (done runs, expired build caches), reporting everything else to the admin."
license: MIT
metadata:
  version: "2"
  track: addon
  model-posture: any
---

# Scratch Lifecycle
## Rules
1. **One root.** Out-of-tree scratch goes only in a run dir made by
   `scratch.sh new`. Never the volume root, an ad-hoc `tmp/`, or your own
   scratchpad. Never inside the working tree.
2. **Lease at creation.** `new` writes `.scratch.json` before anything else
   exists; `mk` creates and records each path in one step with its kind:
   `build-cache` (regenerable output: targets, coverage builds, caches),
   `checkout` (clones, worktrees), `evidence` (logs, receipts a report cites).
3. **Evidence never lives in a build cache.** Make a separate `evidence` path.
   If a report needs a file from a build cache, copy it into an evidence path.
4. **Close out before "done".** Run `scratch.sh done <run>` before you report
   the task finished, and end your report with its line: `scratch released:
   <size>` or `kept: <reason>`.
5. **Reap by rule, never by guess.** Do not delete another creator's run dir or
   anything without a lease. `reap` handles those, and by default it only reports.
6. **Disk cost is build output, not git objects.** Point every build at a
   leased `build-cache` (`CARGO_TARGET_DIR`, `--target-dir`, coverage and
   install prefixes). Prefer a same-volume clone for isolation: its objects
   hard-link.

## Commands
`scratch.sh` is installed at `scripts/polymath/scratch-lifecycle/scratch.sh`.

```sh
scratch.sh leftovers <repo>                    # first: finish your own old runs
run="$(scratch.sh new <repo> --purpose gate-build --expect-gb 12 | sed -n 's/^run-dir=//p')"
export CARGO_TARGET_DIR="$(scratch.sh mk "$run" build-cache target)"
clone="$(scratch.sh mk "$run" checkout clone)"; git clone -q <repo> "$clone"
logs="$(scratch.sh mk "$run" evidence logs)"
scratch.sh done "$run" --evidence-to <dir>   # or --keep "<reason>"
```

- `new` exit `3`: free space is under 2× `--expect-gb`. Nothing was created.
  Ask the owner, then re-run with `--accept-low-space`.
  A `WARNING` line means the system temp volume was used; copy it into the report.
- `done` releases every `build-cache` and every clean `checkout`.
  `--evidence-to` copies evidence out and verifies the copy before releasing it.
  It keeps, with a reason, any checkout with uncommitted or unpushed work or
  a stash, uncopied evidence, and unrecorded paths. Uncertainty keeps: a
  checkout whose `git` fails is kept, never assumed clean.
  Exit `1` means something was kept: say so. `--cite <report>` refuses when the
  report cites a non-evidence path.
- `reap [--repo R] [--scan DIR] [--apply]`: an admin command. It reports
  every run with its state, unleased dirs, orphaned `tmp_pack_*` files, and
  (with `--scan`) large in-tree build dirs. `--apply` deletes only `done` runs
  and expired runs that hold nothing but build cache. A `done` run that still
  holds evidence, a blocked checkout or an unrecorded path is reported as
  `done-holds-work`, not deleted.
- `mk` and `record` take names of `A-Z a-z 0-9 . _ - / @ + = ,` only. Any
  other name is refused, so it stays unrecorded and `done` keeps it.
- `status <run>` lists paths with kind and size. Every `new`, `done` and
  deletion is logged to `<root>/.scratch-log`.
- Cite scratch evidence as `<run-id>/<path>`, never as an absolute path.

Lease (one field per line; the per-path kinds are in `scratch-manifest.tsv`):

```json
{"schema": 1, "created": "2026-10-19T18:00:00Z", "creator": "agent-session", "repo": "demo",
 "commit": "abc123def456", "purpose": "gate-build", "expires": "2026-11-02T18:00:00Z",
 "expires_epoch": 1793642400, "done": false, "kept": ""}
```

`SCRATCH_ROOT` overrides the root (`AUDIT_SCRATCH` is still read as an alias).
`SCRATCH_ACTOR` names the creator. Setting either in a shell profile is
standing configuration: suggest it, but do not write it yourself.

## Reference Routing
- Why a rule exists, or what the measured field failure was: `references/why.md`.
