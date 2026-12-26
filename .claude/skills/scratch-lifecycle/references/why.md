# Why the scratch rules exist

Open this only when a rule seems wrong for the task in front of you.

## Field measurements

- **2026-10-14, boot disk.** Audit rounds on one Rust repo left about 49 GB of
  clones and `target/` dirs in agent scratchpads and `/tmp`, 3–10 GB per
  session. The boot disk had 11 GB free while the repo's own volume had 90 GB.
  This led to the first version of these rules, which covered audit lanes only.
- **2026-10-18, a 932 GB build volume at 93% full.** Scratch sat in three
  places: the volume root, `<volume>/tmp/`, and a `_audit-scratch/` folder.
  None of it recorded an owner, a purpose, or an end condition. One cleanup
  pass freed 51 GB of Cargo build output and 14 GB of orphaned git
  `tmp_pack_*` files. Four dirs stayed blocked because evidence and build
  output were mixed in them. The largest single cost was about ten copies of
  one repo, each with its own 10–117 GB `target/`. A 17 GB dir was deleted
  mid-scan by another actor, and nothing recorded who did it or why.

## What each rule answers

- **One root.** Admins cannot clean three roots they have to discover. The
  old lookup order preferred an existing `<volume>/tmp`, which is how the
  spread kept growing. `reap` and `leftovers` still scan `tmp/` and `.scratch/`
  so that old scratch shows up; `new` never creates anything there.
- **Lease at creation.** A dir with no owner, purpose, or expiry can only be
  cleaned by guessing. A lease written after the build has already started is
  missing in exactly the crash cases that matter.
- **Per-path kinds.** A single kind per dir is what blocked the four mixed
  dirs. With a kind for every path, `done` can release the cache and keep the
  evidence in the same run.
- **Release without asking.** The earlier rule (ask the owner before deleting
  anything) left build output in place whenever the question went
  unanswered, which happened at most wrap-ups. A `build-cache` is regenerable
  by definition, so releasing it needs no decision. Evidence, unpushed work,
  and unknown paths still need one, and `done` keeps them with a reason.
- **Reap by rule.** `--apply` deletes two classes only: runs whose creator
  marked them done, and expired runs that hold nothing but cache. It never
  touches anything without a lease. Every deletion is logged with the
  creator's name, which closes the "who deleted this?" gap.
- **Clone, not worktree, for isolation.** A same-volume `git clone`
  hard-linked 423 of 423 object files (measured 2026-10-14), so a clone costs
  almost nothing extra in git objects. A worktree writes a registration into
  the subject's `.git`. The ten-copy cost was ten `target/` dirs, and ten
  worktrees would have had ten too. The fix is leasing `--target-dir` and
  releasing it, not choosing worktrees over clones.
- **In-tree build output is not scratch.** A primary checkout's own `target/`
  is outside any lease. `reap --scan` reports it with the repo's last commit
  date. Whether to run `cargo clean` there is the owner's call, because the
  next build pays for a full rebuild.

## Not done (future work)

- A shared `CARGO_TARGET_DIR` or sccache across worktrees. Concurrent builds
  would compete for its lock.
- A scheduled reaper. Run it by hand until the `.scratch-log` data shows how
  often it is needed.
- Updating managed `AGENTS.md` blocks in place. Today they are appended once
  and never rewritten.
