---
artifact: audit-evidence-ledger
format: maintain-audit-evidence/v1
subject: <human-readable subject — the milestone, migration, or branch>
subject-basis: <committed | committed-plus-staged | committed-plus-untracked | filesystem-only>
subject-state: <commit hash(es); dirty-tree scope when the basis is not `committed`>
standard:
  - <path or stable identifier of a PRIOR standard — acceptance criteria, design doc, repo contract>
owner: <role or name who accepts residuals and opens gates>
lifecycle: <active | handoff-ready | handed-off | closed>
stale-check: <verbatim result line from the last ledger_stale_check.sh run, with its date>
---

# Evidence Ledger: <subject>

<Save as `docs/audits/<subject-slug>-evidence-ledger.md`. Keep the frontmatter
above — `artifact: audit-evidence-ledger` plus that path is how an auditor
recognizes this file as the producer's claims register. Undated on purpose: this
file is live until `closed`, while reports and remediation records stay dated and
immutable. Values must contain no tab characters (the checker parses them).
Delete this instruction block.>

## Claim register

Navigation only. The per-claim blocks are authoritative.

| ID | Criterion | Short claim | Status | Currency | Authority | Trust |
|---|---|---|---|---|---|---|
| AE-001 | | | | | | |

<Table hygiene: escape any `|` inside a cell as `\|`; keep commands and paths in
the claim block, not the row.>

## Claims

<One block per claim, in ID order. IDs are stable and never reused for a
different proposition: if the proposition changes materially, set the old block
to `currency: invalidated`, add `replaced-by:`, and open a new ID that carries
`replaces:`.

Required in every block: `criterion`, `claim`, `status`, `currency`,
`authority`, `trust`, `trust-reason`, `evidence-class`, `falsifier`,
`checked-at`. Also required unless the class is `assumption` or
`owner-decision`: `basis-derivation`, `evidence-basis-commit`, at least one
`evidence-basis-path`, `evidence-basis-fingerprint`. Class `measurement`
additionally requires `measured`, `threshold`, `comparison`, `result`. Class
`owner-decision` requires `citation`.>

### AE-001 — <what this claim is about>

- criterion: `<clause ID or heading in the prior standard>`
- claim: <one bounded proposition. Not "coverage is good" — "the combined
  required profiles measured 66.62% line coverage at this basis".>
- status: <unknown | assumption | likely | verified>
- currency: <current | stale | invalidated>
- authority: <agent | owner>
- trust: <trusted | diagnostic-only>
- trust-reason: <why the trust contract is met, or which condition is missing>
- evidence-class: <test | static-check | measurement | inspection | source-record | owner-decision | assumption>
- command: `<exact command, runnable from the repo root>`
- artifact: `<repo-relative path; keep heavy output in the ignored report root>`
- artifact-hash: `sha256:<...>`
- measured: `<value as reported>`
- threshold: `<configured threshold, including 0 when that is what is configured>`
- comparison: `<>= | <= | == | ...>`
- result: `<pass | fail>`
- interpretation: <what the number does and does not establish — this is where a
  vacuous threshold gets said out loud>
- falsifier: <the observation that would refute this claim. Write it before or
  with the evidence plan.>
- basis-derivation: <how the affected-path set below was chosen, so a reader can
  judge its breadth>
- evidence-basis-commit: `<sha>`
- evidence-basis-path: `<repo-root-relative git pathspec>`
- evidence-basis-path: `<one line per pathspec: sources, tests, fixtures, config, scripts, lockfiles>`
- evidence-basis-fingerprint: `sha256:<from ledger_stale_check.sh fingerprint>`
- environment: <host/toolchain/run identity, for measurements sensitive to it>
- checked-at: `<YYYY-MM-DD>`
- notes: <what still has to be claimed separately; link IDs with replaces / replaced-by>

## Residuals and open assumptions

<Every surviving `assumption` and `unknown` claim, by ID, with its consequence
if wrong. A status label that does not reach this list is decoration.>

## Handoff record

<One line per projection: date, audit it was handed to, the ledger revision
(commit) projected, and the subject state pinned at that moment. The dated
notes-to-auditor brief is the immutable copy; this is the index to it.>
