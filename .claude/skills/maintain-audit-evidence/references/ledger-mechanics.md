# Ledger Mechanics

The file format, the claim grammar the checker parses, and the rules for moving a
claim between states.

## Contents
- [File identity and lifecycle](#file-identity-and-lifecycle)
- [Claim grammar](#claim-grammar)
- [Claim IDs and replacement](#claim-ids-and-replacement)
- [Status transitions](#status-transitions)
- [Currency transitions](#currency-transitions)
- [Choosing basis pathspecs](#choosing-basis-pathspecs)
- [Clean commits versus dirty trees](#clean-commits-versus-dirty-trees)
- [Script field grammar and exit codes](#script-field-grammar-and-exit-codes)
- [Resuming after context loss](#resuming-after-context-loss)

## File identity and lifecycle

One live file per subject: `docs/audits/<subject-slug>-evidence-ledger.md`, or
`audits/` at the root in repos without `docs/`. Undated, because it changes
throughout implementation; reports and remediation records stay dated and
immutable so point-in-time history survives.

Recognition is the path plus `artifact: audit-evidence-ledger` in the
frontmatter, the same contract shape `independent-audit` and `remediate-audit`
use for their own artifacts.

`lifecycle` values:

| Value | Meaning |
|---|---|
| `active` | Implementation and evidence are still changing |
| `handoff-ready` | Currency check is green or every exception is explicitly dispositioned; a brief can be projected |
| `handed-off` | A named audit received a point-in-time projection |
| `closed` | Merged, abandoned, or superseded; retained as producer history, no longer updated |

Closing is an explicit producer action. Do not infer it from a merge — the merge
is the owner's gate, and a skill that reads a gate decision out of git state has
made the owner's call for them.

A `closed` ledger keeps its invalidated claims. Compaction into a final
disclosure section is allowed only at `closed`, and must preserve every ID,
its replacement link, and the count.

## Claim grammar

The checker parses a strict subset. Everything else in the file is prose it
ignores.

- A claim block opens with `### <CLAIM-ID> — <title>`, where `CLAIM-ID` matches
  `[A-Z][A-Z0-9]*-[0-9]+` (e.g. `AE-001`).
- Fields are `- key: value` lines inside the block, one per line. Repeat
  `evidence-basis-path` for each pathspec.
- Surrounding backticks on a value are stripped. **No value may contain a tab
  character** — the checker refuses the whole ledger if one appears, because tabs
  are its field separator.
- Any `###` or `##` heading closes the current block.

Required in every claim: `criterion`, `claim`, `status`, `currency`,
`authority`, `trust`, `trust-reason`, `evidence-class`, `falsifier`,
`checked-at`.

Required unless the class is basis-exempt: `basis-derivation`,
`evidence-basis-commit`, one or more `evidence-basis-path`,
`evidence-basis-fingerprint`.

Class-specific requirements:

| `evidence-class` | Also required | Basis-exempt? |
|---|---|---|
| `test` | `command` | no |
| `static-check` | `command` | no |
| `measurement` | `command`, `measured`, `threshold`, `comparison`, `result` | no |
| `inspection` | what was inspected, in `claim` or `notes` | no |
| `source-record` | `artifact` | no |
| `owner-decision` | `citation` | **yes** |
| `assumption` | — | **yes** |

Basis-exempt classes are not derived from files, so a fingerprint over source
paths would be theatre: an owner's decision does not stop being that decision
when a source file changes. Their currency is a manual trust review, and the
checker says so rather than inventing a green result.

Optional but load-bearing: `interpretation` (what a number does *not*
establish), `environment` (host, toolchain, run identity for anything
host-sensitive), `artifact-hash`, `replaces` / `replaced-by`, `notes`.

## Claim IDs and replacement

IDs are stable and never reused for a different proposition. When a claim's
proposition changes materially — narrowed, re-scoped, or contradicted:

1. Set the old block to `currency: invalidated`.
2. Add `replaced-by: <new ID>` to it.
3. Open a new ID with `replaces: <old ID>` and its own evidence.

Editing the old block's wording in place is the failure mode: the register then
shows a claim that was never actually verified in its current form, and the
auditor has no way to see that the ground moved.

## Status transitions

| From → To | Licensed by |
|---|---|
| `unknown` → `assumption` | A decision to proceed without evidence, with its consequence recorded in the residual list |
| `assumption`/`unknown` → `likely` | Indirect, partial, or sampled evidence |
| any → `verified` | Direct evidence for the bounded proposition at a recorded basis |
| `verified` → lower | Only via `currency`, never by re-labelling status |

Status describes support **at the recorded basis** and does not decay on its own.
When the subject moves, `currency` changes; status stays where the evidence left
it until new evidence moves it. That separation is what stops a stale claim from
being quietly rewritten as a weaker one that nobody has to disclose.

Nothing upgrades status except new evidence — not restatement, not confidence,
not an owner's preference, not the fact that a reviewer accepted it.

## Currency transitions

- `current` → `stale`: the basis fingerprint moved, an artifact vanished or
  changed, an environment or calibration precondition lapsed, or time-varying
  external state was re-queried and differs. Mechanical checks may set or
  recommend `stale`.
- `stale` → `current`: only after the evidence is regenerated and the basis
  fingerprint re-recorded. Never by re-reading the old number.
- any → `invalidated`: **only after an explicit evidence review** in which a
  later observation contradicts the proposition or changes its semantics. The
  checker never sets this; it cannot know the difference between "the file
  changed" and "the claim was wrong".

## Choosing basis pathspecs

Pathspecs are repo-root-relative git pathspecs, and git's `:(glob)` magic works
(`:(glob)crates/**/*.rs`). Choose conservatively — every input capable of
changing the result:

implementation sources · the tests or harness that produced the result ·
fixtures and goldens the run reads · configuration and policy files · the runner
script itself · lockfiles and manifests that pin versions.

Two failure shapes to avoid:

- **Too narrow.** A changed fixture outside the declared set leaves the claim
  reported `current` when its result would now differ. The `basis-derivation`
  field exists so a reviewer can judge breadth without re-deriving it; when the
  checker goes green and you can name an input outside the set, broaden the set
  rather than trusting the green.
- **Too wide.** A basis that matches the whole repo (or the ledger itself)
  churns on every edit, and a checker that always fails gets ignored. The
  checker warns when a basis pathspec matches the ledger.

A basis that matches nothing is an error, not a pass: it cannot detect any
change, so its green result means nothing.

## Clean commits versus dirty trees

The checker fingerprints tracked **and** untracked-non-ignored files matching the
pathspecs and hashes their contents, so it sees committed, staged, unstaged,
added-untracked, deleted, and renamed files alike. A commit-only diff would miss
most of those, and evidence captured against a dirty tree — the normal condition
during implementation — would look stale the moment it was recorded.

Consequences worth stating in the ledger:

- Dirty-tree evidence is legitimate and useful while `lifecycle: active`.
- At handoff it is `diagnostic-only` unless either an immutable snapshot identity
  captures the exact tree, or a later checkpoint commit is proven byte-identical
  and the claim is **rebound** to that commit (update
  `evidence-basis-commit`, keep the fingerprint, and say so in `trust-reason`).
- `subject-basis` in the frontmatter must tell the truth about which of the four
  states the evidence came from. Presenting dirty-tree evidence as
  `committed` is the misrepresentation this field exists to prevent.

## Script field grammar and exit codes

`scripts/ledger_stale_check.sh check <ledger> [CLAIM-ID]`

| Exit | Meaning |
|---|---|
| `0` | Every checked claim's recorded currency matches the measured state |
| `1` | At least one claim needs attention before handoff |
| `2` | Cannot check: missing or unparseable ledger, duplicate claim ID, tab in a value, not a git repository, no usable hash tool |

`FAIL` reason codes:

| Code | Meaning |
|---|---|
| `basis-fingerprint-mismatch` | A `current` claim's matched files no longer hash to the recorded basis |
| `basis-empty` | No file matches the pathspecs, so the basis detects nothing |
| `bad-pathspec` | Git could not resolve a pathspec |
| `artifact-absent` | The cited artifact is not here — expected in a fresh clone when it is git-ignored; regenerate with the recorded command |
| `artifact-hash-mismatch` | The artifact exists and its content changed |
| `missing-field` | A required contract field is absent |

`artifact-absent` and `artifact-hash-mismatch` are deliberately separate. An
auditor working from the clean scratch clone its own contract requires will see
`artifact-absent` for every ignored artifact; that is a regeneration task, not
evidence that the producer's claims decayed. Read the reason code, not the exit
status alone.

`note` lines are informational and never fail the run: `invalidated` (retained as
disclosure), `basis-exempt`, `stale-confirmed` (the label agrees with the
measured change), `stale-but-basis-unchanged` (marked stale for a non-file
reason), `basis-includes-ledger`, `no-replacement`.

`scripts/ledger_stale_check.sh fingerprint <ledger> <CLAIM-ID>` prints the
candidate fingerprint, the matched path count, the current commit, and whether
the worktree is dirty. It writes nothing. Copy the value into the claim yourself
— keeping mutation out of the script is what makes a wrong fingerprint a
reviewable edit instead of a silent overwrite.

## Resuming after context loss

The ledger is durable session state. On resume:

1. Read the frontmatter: subject, subject-basis, standard, lifecycle, and the
   last `stale-check` result line.
2. Read the register table — IDs, status, currency, trust. That is usually
   enough to know what to do next.
3. Open individual claim blocks only for the IDs you are about to touch, or
   `grep` the file for one ID.
4. Run the currency check before trusting any row, because the last thing the
   previous session did may have been an edit.

Never read the whole ledger into context as a matter of course. A long-running
subject accumulates dozens of blocks, and the register plus a targeted `grep`
answers nearly every question about them.
