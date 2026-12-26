---
name: maintain-audit-evidence
description: "Use when multi-session or multi-commit work is heading for a named audit, release, migration, or milestone gate and its claims must stay falsifiable while implementation continues. Trigger on 'keep auditor notes up', 'prepare this milestone for audit', 'maintain the evidence ledger', 'which claims went stale after these edits', 'make this implementation falsifiable', 'tell the next reviewer exactly what was tested'. Maintains a live producer-side claim ledger keeping claim support, evidence currency, owner authority, and evidence trust as separate axes; records exact commands, artifacts, measured-versus-threshold values, affected-path bases, and falsifiers; mechanically detects evidence needing regeneration; projects a bounded notes-to-auditor handoff. Never audits, never issues a verdict, never opens a gate. Not for conducting audits (independent-audit), acting on findings (remediate-audit), grading auditors, tracking audit debt, replacing an engineering log, or one-commit work with no gate."
license: MIT
metadata:
  version: "3"
  track: addon
  model-posture: any
---

# Maintain Audit Evidence

## Purpose
Keep a live, claim-oriented ledger of what the work being built actually claims,
what evidence supports each claim, and **when that evidence stops being current**
because implementation moved. This is the producer-side object between ordinary
implementation notes and independent audit.

The skill does not make an implementation trustworthy. It makes producer claims
bounded, falsifiable, attributable, and visibly stale when the subject moves —
so that "coverage passed" cannot outlive the fact that the coverage floor was
zero, and a performance gain cannot outlive the fact that its canonical
comparison was untrusted.

## Applicability Gate (apply before anything else)
Keep a ledger only when **both** hold: the work spans multiple sessions or
commits, **and** it is heading for a named gate (audit, release, tag, migration
cutover, milestone sign-off).

Otherwise say so and stop: a one-commit change is served by its commit message
or an engineering-log note. A ledger that is mandatory everywhere is ceremony
teams route around, and every field in it must change a decision or enable a
check or be deleted.

## Authority Boundaries
- The ledger is a **claims register, never evidence**. A complete green ledger
  establishes nothing and cannot substitute for an audit.
- Never issue a verdict, open a gate, or declare the work ready to merge.
  "Ready for independent audit" describes handoff state and is the strongest
  statement available here.
- Never grant residual acceptance. Record an owner acceptance only by citing the
  owner's decision, with `authority: owner`.
- Cite a **prior** standard. The ledger points at acceptance criteria and clauses
  that existed before the evidence did; it never invents a threshold after
  seeing a measurement.

## Integrating With Work Already Underway
Most ledgers start mid-flight. Three protocols make that cheap.

**Adopt mid-flight.** Reconstruct claims from what the work already relies on —
plan exit criteria, checks already run, numbers already quoted in status updates.
Record each at the support you can *re-derive right now*: a check you can rerun
is `verified`; a result you remember but cannot reproduce is `likely` or
`unknown`, never back-filled to `verified`. Reconstruction is not evidence, and
the gap it exposes is the first thing worth fixing.

**Touch the ledger at four moments, not continuously.**

| Moment | Action |
|---|---|
| You first rely on a claim (in a plan, a status report, a commit message) | Add the row, its criterion, and its falsifier — before the evidence exists |
| You run a check | Record command, artifact, measured-vs-threshold, trust, basis paths, fingerprint |
| After a meaningful edit, and before any status report or handoff | Run `scripts/ledger_stale_check.sh check`; regenerate, narrow, or invalidate |
| A fix lands from remediation | Update currency for claims whose basis paths moved |

**Resume from the ledger, not from memory.** After context loss, read the
frontmatter and the register table first; open individual claim blocks only for
the IDs you are about to touch. The ledger is durable session state as well as a
handoff artifact — treat it the way `agentic-debugging` treats its hypothesis
ledger, and never read the whole file into context when a `grep` on one claim ID
answers the question.

## The Four Axes
Keeping these apart is the skill's core mechanism; collapsing any two of them is
how "coverage passed" gets published.

| Axis | Question | Values |
|---|---|---|
| **Status** | How well supported is the proposition *at its recorded basis*? | `unknown` · `assumption` · `likely` · `verified` |
| **Currency** | Does that evidence still describe the current subject? | `current` · `stale` · `invalidated` |
| **Authority** | Whose call is this? | `agent` · `owner` |
| **Trust** | Does the evidence satisfy the claim's identity, environment, completeness, and threshold contract? | `trusted` · `diagnostic-only` |

Two rules do the real work:

- **Status only moves on new evidence.** Rewording, repetition, confidence, and
  owner preference never upgrade it. An owner may accept a risk; that does not
  convert `diagnostic-only` into `trusted` or an assumption into a fact.
- **Process success, domain result, and trust are three different things.** A
  command can exit zero, report a number, and still be `diagnostic-only` because
  the host was wrong or a required profile was missing.

Full vocabulary, transitions, and the numeric-claim contract:
`references/ledger-mechanics.md`. Trust decisions and worked examples:
`references/trust-tiers-and-thresholds.md`.

## Workflow
1. **Apply the applicability gate.** Decline unnecessary ledgers out loud.
2. **Name the prior standard, the subject, and the gate** in the frontmatter.
   Reuse the subject's own vocabulary: `subject-basis` takes the same values an
   audit report uses (`committed`, `committed-plus-staged`,
   `committed-plus-untracked`, `filesystem-only`).
3. **Create exactly one ledger** from `assets/evidence-ledger-template.md` at
   `docs/audits/<subject-slug>-evidence-ledger.md` (repos without `docs/`:
   `audits/`). One live file per subject — no auxiliary manifests.
4. **Add a claim when it is first relied on**, with its criterion and falsifier.
   A claim that cannot name a refuting observation is not ready to be presented
   as verified.
5. **Run evidence and record identity**: exact command, artifact path and hash,
   measured value *and* configured threshold *and* comparison *and* result,
   trust with its reason, environment where it matters, the affected-path
   pathspecs, how that path set was derived, and the basis fingerprint from
   `scripts/ledger_stale_check.sh fingerprint`.
6. **Check currency after meaningful edits and before every status report.**
   Then regenerate the evidence, narrow the claim, or mark it `invalidated` —
   the checker reports, it never edits.
7. **Keep invalidated claims visible.** Link the replacement ID. Do not rewrite
   history into a continuous green story; a silently deleted claim is the defect
   this skill exists to prevent.
8. **Project a handoff brief** into `independent-audit`'s existing
   `assets/notes-to-auditor-template.md` — see
   `references/handoff-projection.md`. Include stale and invalidated claims;
   they are disclosure, not cleanup noise.
9. **Mark the ledger `handed-off`** and record the projection. The auditor is
   free to ignore the producer's risk map and must build its own first.
10. **Close the ledger** after merge, abandonment, or supersession, as an
    explicit producer action. Audit debt and auditor calibration continue in
    their own artifacts, not here.

## Hard Rules
- Numeric gate claims record `measured`, `threshold`, `comparison`, and
  `result`. **"Passed" alone is forbidden**, and a threshold of zero is recorded
  as zero with its interpretation stated.
- Dirty-tree evidence may be `current` and useful during implementation, but it
  is `diagnostic-only` at handoff unless an immutable snapshot identity captures
  the tree or a later checkpoint commit is proven byte-identical and the claim is
  rebound to it.
- Heavy evidence artifacts live in the target's git-ignored report root, where
  the checker can hash them, and stay regenerable by their recorded command.
  Commit the ledger and any deliberately promoted summary or golden — never the
  whole raw log pile. Clones and build folders that produce that evidence are
  scratch, not evidence: lease them with `scratch-lifecycle` as `build-cache`
  or `checkout`, never in the report root, and release them with `done`.
- **A path basis is not coverage.** The affected-path set is a conservative
  staleness trigger; a green currency check is not proof of correctness, and it
  cannot see semantic or transitive dependencies you did not declare.
- The ledger is not a second engineering log. Chronology, rationale, and
  roads-not-taken belong in the repo's decision record; the ledger carries a
  decision only where it bears on a specific claim.

## Reference Routing
Open one per decision; these are not a bundle.

- Frontmatter, lifecycle, claim grammar, status/currency transitions, ID and
  replacement rules, basis-path selection, dirty-tree handling, resuming after
  context loss, script field grammar and exit codes:
  `references/ledger-mechanics.md`
- Trusted versus diagnostic-only, process-versus-domain results, required
  numeric fields, disqualifying identity/environment conditions, owner
  acceptance versus evidence trust, worked examples:
  `references/trust-tiers-and-thresholds.md`
- Projecting into the notes-to-auditor template, inclusion and exclusion rules,
  subject pinning, dirty-tree checkpoint conversion, the auditor-independence
  boundary: `references/handoff-projection.md`

## Script Entrypoint
- `scripts/ledger_stale_check.sh check <ledger> [CLAIM-ID]` — verifies that the
  ledger's own `currency` labels are true. Exit `0` recorded currency matches
  the measured state; `1` a claim needs attention (currency wrong, artifact
  absent or changed, required field missing); `2` cannot check (malformed
  ledger, duplicate ID, not a git repository, no hash tool).
- `scripts/ledger_stale_check.sh fingerprint <ledger> <CLAIM-ID>` — prints the
  candidate basis fingerprint and matched path count.

It never edits the ledger or the repository: the agent applies reviewed changes.
It sees committed, staged, unstaged, untracked-non-ignored, deleted, and renamed
matched files, because a commit-only diff misses most of them on the dirty trees
this work actually happens on.

## Use With Other Skills
- `independent-audit` consumes the ledger as the producer's claims register,
  **after** building its own risk map, and treats every status, trust, and
  currency label as a lead to verify. Its `assets/notes-to-auditor-template.md`
  is the projection target and remains the right artifact when no ledger exists.
- `remediate-audit` updates claim currency when a fix lands and basis paths
  move. Audit findings, dispositions, and inherited audit debt stay in its
  records — they never become producer claims here.
- `retrieve-source-evidence` supplies cited source artifacts; its retrieval fate
  is a fourth axis that this skill's status, currency, and trust do not replace.
- `agentic-debugging` owns fault isolation; a probe artifact or hypothesis
  ledger may support a claim, but the two ledgers stay separate — their
  lifecycles differ.
- `scratch-lifecycle` owns where clean-checkout and clean-build evidence runs
  put their clones and build folders, and releases them at close-out.
- `agent-cli-tools` owns selecting and confirming a CLI when an evidence command
  needs one; an unavailable tool is recorded as an unmet trust condition, not a
  passing claim.

## Validation
- The applicability gate was applied and stated.
- Exactly one ledger exists for the subject, at the canonical path, with its
  recognition frontmatter intact.
- Every claim carries a prior criterion, a bounded proposition, status,
  currency, authority, trust with a reason, a falsifier, and — unless its class
  is `assumption` or `owner-decision` — a basis commit, pathspecs, a derivation
  note, and a fingerprint.
- No numeric claim is complete without measured, threshold, comparison, and
  result.
- `scripts/ledger_stale_check.sh check` was run after the last meaningful edit,
  and its verbatim result line is in the frontmatter's `stale-check` field.
- Stale and invalidated claims are present and linked, not deleted.
- No verdict, gate opening, or residual acceptance was issued by this skill.
