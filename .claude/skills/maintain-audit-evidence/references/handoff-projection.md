# Handoff Projection

Turning the live ledger into one bounded, dated notes-to-auditor brief.

## Contents
- [What a projection is](#what-a-projection-is)
- [Pin the subject first](#pin-the-subject-first)
- [What goes in](#what-goes-in)
- [What stays out](#what-stays-out)
- [Stale and invalidated claims at handoff](#stale-and-invalidated-claims-at-handoff)
- [Converting dirty-tree evidence](#converting-dirty-tree-evidence)
- [The independence boundary](#the-independence-boundary)
- [After the audit](#after-the-audit)

## What a projection is

The brief is a **dated, immutable snapshot** of the live ledger, written into
`independent-audit`'s `assets/notes-to-auditor-template.md`. That template keeps
its own shape and its own handoff-freshness rules; this reference only says how to
fill it from a ledger.

Two artifacts, two jobs. The ledger stays live and mutable and is the producer's
working state. The brief is what one named audit received at one moment, and it
must remain readable years later next to the report it provoked. Never hand the
auditor the live ledger *instead of* a brief, and never freeze the ledger to serve
as one.

Record every projection in the ledger's handoff section: date, the audit it went
to, the ledger revision projected, and the pinned subject state.

## Pin the subject first

Before writing a word of the brief:

1. Regenerate the subject state — do not trust the frontmatter's authoring-time
   snapshot. Commit hashes, the comparison base, and the staged / unstaged /
   untracked inventory.
2. Run `scripts/ledger_stale_check.sh check` and put its verbatim result in the
   ledger's `stale-check` field and in the brief's claimed-validation section.
3. Set `subject-basis` honestly, using the audit report's own vocabulary:
   `committed`, `committed-plus-staged`, `committed-plus-untracked`, or
   `filesystem-only`.

A brief whose subject state was copied forward from an earlier session is the
cheapest way to waste an audit: the auditor pins a different tree than the one the
claims describe, and every mismatch becomes a finding about nothing.

## What goes in

Map the ledger onto the template's sections:

| Template section | From the ledger |
|---|---|
| Scope summary | Frontmatter subject, subject-basis, subject-state, comparison base, what is intentionally absent |
| Design decisions and rationale | Only decisions that bear on a claim — cite the repo's decision record for the rest |
| What to audit closely | The claims you are least confident in: everything `likely`, `assumption`, `diagnostic-only`, or `stale` |
| Verification lanes — agentic | Each claim's exact `command` and `artifact`, runnable from a fresh checkout |
| Verification lanes — human | Claims whose class is `inspection` and whose pass criterion needs a human, stated observably |
| Claimed validation | `measured` / `threshold` / `comparison` / `result` per numeric claim, with `interpretation` |
| Known non-goals and residuals | Every surviving `assumption` and `unknown`, plus owner-accepted claims with their citations |

Also carry across, because they are the parts an auditor cannot reconstruct:

- **Per-claim falsifiers**, offered as suggested audit entrypoints. This is the
  highest-value content in the brief — the producer's own account of what would
  refute each claim.
- **Trust limitations in the claim's own words.** "Diagnostic-only: the canonical
  comparison reported insufficient-data" is worth more than any summary.
- **Owner decisions with citations**, never paraphrased into agent conclusions.

## What stays out

- Chronological implementation narrative. The brief is not a session log.
- The register table verbatim as a substitute for bounded prose claims.
- Any verdict. **"Ready to merge" is not available to a producer.** The strongest
  statement is that the work is ready for independent audit.
- Scores, severities, or gate language borrowed from the audit vocabulary.
- Persuasion. The brief's purpose is to direct attack, not to deflect it; a
  section arguing that a weakness does not matter converts a claims register into
  advocacy and invites the auditor to discount all of it.

## Stale and invalidated claims at handoff

Include them. They are disclosure, and omitting them is the failure this skill
exists to prevent.

- A `stale` claim: state the proposition, that its evidence is stale, and why —
  and either regenerate before handoff or say explicitly that you chose not to.
- An `invalidated` claim: state what it used to assert, what invalidated it, and
  the replacement ID. An auditor who finds a superseded claim quoted in a plan or
  changelog needs this to tell an honest correction from a live error.
- Do not pre-empt the audit by rating them. Disclosure changes who is surprised;
  it does not change the impact, and the auditor decides that.

`lifecycle: handoff-ready` means the currency check is green **or** every
exception is explicitly dispositioned in the brief. It does not mean the
exceptions were cleared.

## Converting dirty-tree evidence

Evidence captured from a dirty tree is `diagnostic-only` at handoff. Two ways to
promote it, both cheap, and one of them is nearly always available:

1. **Checkpoint commit.** Commit the exact tree, verify the commit is
   byte-identical to what the evidence was captured from, rebind the claim
   (`evidence-basis-commit` to the new hash, fingerprint unchanged), and record
   the proof in `trust-reason`.
2. **Immutable snapshot identity.** Where the workflow captures one, cite it.

If neither is done, say so per claim rather than letting `subject-basis:
committed` imply a cleanliness the evidence does not have. An auditor who
discovers this themselves will — correctly — treat it as a process finding.

## The independence boundary

The auditor builds its own risk map **before** reading this brief, and every
status, trust, and currency label in it is a lead to verify, not a result to
inherit. That ordering is the anchoring defence, and it is the auditor's rule to
follow, not the producer's to enforce.

What that means for the producer:

- Write the brief to be attacked. Comprehensive falsifiers make the audit sharper
  and cheaper; they do not buy leniency.
- Expect every command to be re-run. Include enough environment detail for that
  to be possible, and expect the currency check to be re-run too — a
  producer-reported green is a claim like any other.
- Do not rank the audit's work or propose its scope. Naming what you are least
  confident in is disclosure; telling the auditor where to stop is not.
- A gap in your "audit closely" list is itself signal to the auditor. That is
  intended, and it is a reason to be honest rather than tidy.

## After the audit

The ledger stays live through audit and remediation. When a fix lands, the claims
whose basis paths moved go `stale` or `invalidated` with replacements — that is
`remediate-audit`'s trigger to update currency, and it is why the ledger is not
frozen at handoff.

Findings, dispositions, accepted residuals, and inherited audit debt stay in the
audit and remediation records. They are not producer claims and must not be
copied into the ledger — the ledger's subject is the work, not the audit.

Close the ledger only after merge, abandonment, or supersession, as an explicit
producer action.
