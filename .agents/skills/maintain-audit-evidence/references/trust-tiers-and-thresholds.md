# Trust Tiers and Thresholds

How to decide whether evidence is `trusted` or `diagnostic-only`, and why a
successful command is not a result.

## Contents
- [Three things a check produces](#three-things-a-check-produces)
- [The trust contract](#the-trust-contract)
- [Disqualifying conditions](#disqualifying-conditions)
- [Numeric claims](#numeric-claims)
- [Owner acceptance is not evidence trust](#owner-acceptance-is-not-evidence-trust)
- [Worked example: the vacuous coverage floor](#worked-example-the-vacuous-coverage-floor)
- [Worked example: the untrusted performance gain](#worked-example-the-untrusted-performance-gain)
- [Worked example: identity confusion in fixture provenance](#worked-example-identity-confusion-in-fixture-provenance)

## Three things a check produces

Every check produces three separable facts, and conflating any two of them is how
a ledger starts lying while every field is technically true.

| Fact | Question | Where it lives |
|---|---|---|
| **Process result** | Did the command run to completion? | `command`, and the exit status in `trust-reason` |
| **Domain result** | What did it report? | `measured` / `result`, or `claim` for non-numeric checks |
| **Trust** | Does that reported value mean what the claim needs it to mean? | `trust`, `trust-reason` |

A command that exits zero, prints a number, and was run on the wrong host has a
successful process result, a real domain result, and no trust at all.

## The trust contract

Mark a claim `trusted` only when every applicable condition holds, and say which
ones in `trust-reason`:

1. **Identity** — the evidence was produced from the claim's subject, not a
   neighbouring branch, an older tree, or a different profile.
2. **Boundary** — the check exercised the interface the claim is about. A
   comparison run *inside* the implementation under test does not establish
   behaviour *at* the implementation's boundary.
3. **Completeness** — every input the claim ranges over was included; no required
   profile, target, or case was skipped.
4. **Environment** — the host, toolchain, and configuration were valid for the
   measurement, and are recorded when they matter.
5. **Calibration** — for comparative or benchmark claims, the baseline is a real
   baseline and the run met the tool's own sufficiency requirements.
6. **Threshold** — the configured threshold the check compares against is
   recorded, whatever its value.

Anything short of that is `diagnostic-only` with the missing condition named. A
`diagnostic-only` claim is not worthless — it is a real signal whose limits are
stated — but it must never be the support for a gate claim.

## Disqualifying conditions

Recognise these and mark `diagnostic-only` without argument:

- The comparison tool reported `insufficient-data`, `trust-fail`, or its own
  equivalent. **The tool declined to conclude; do not conclude for it.**
- The run happened on an incompatible host, or the environment identity was not
  captured and the measurement is host-sensitive.
- The evidence was captured from a dirty tree that no immutable identity pins
  (see `ledger-mechanics.md`).
- The check ran against a source tree while the claim is about the installed,
  packaged, or deployed shape.
- Only a same-session or self-comparison result exists where the claim needs a
  cross-version or cross-boundary comparison.
- A visual or manual inspection was too coarse to discriminate the outcome the
  claim asserts — a difference you can see is not the same as a difference you
  can attribute.
- The artifact that carries the result no longer exists and cannot be
  regenerated.

## Numeric claims

Any claim whose support is a number records four fields, always:

- `measured` — the value as the tool reported it, not rounded into a story.
- `threshold` — the configured threshold, **including zero**.
- `comparison` — the operator actually applied.
- `result` — pass or fail.

**"Passed" alone is forbidden.** It is the specific defect this skill was built
to prevent: it survives every later edit, reads as a control, and cannot be
falsified by anyone who was not there.

When the threshold is vacuous or the number does not mean what a reader will
assume, `interpretation` is mandatory. Recording a valid measurement and a
meaningless floor in the same block is correct and is not a contradiction.

## Owner acceptance is not evidence trust

An owner can accept a risk, waive a threshold, or decide to ship with a known
gap. Record that as its own claim with `authority: owner`, `evidence-class:
owner-decision`, and a `citation` to where the decision was made.

What an owner decision cannot do:

- convert `diagnostic-only` evidence into `trusted`;
- move an `assumption` to `verified`;
- make a `stale` claim `current`;
- retire the underlying claim, which stays in the ledger with its real status.

Recording an agent's recommendation as an owner acceptance is the laundering
failure to watch for. If there is no citation, it is `authority: agent`.

## Worked example: the vacuous coverage floor

A coverage run completed on the named subject and emitted a parseable report
measuring 66.62% line coverage. The configured gate floor was 0%.

Correct ledger entry: `status: verified`, `trust: trusted` (the measurement is
sound), `measured: 66.62%`, `threshold: 0%`, `comparison: >=`, `result: pass`,
and `interpretation: the measurement is valid; the configured bootstrap floor is
not a minimum-quality control.`

What must not happen: a claim reading "coverage gate passed". That sentence is
true, useless, and unfalsifiable, and it will be repeated in a status report six
weeks later by someone who never sees the floor. Whether 66.62% is *adequate*
for the gate is a **separate claim** against a separate criterion, and probably
`authority: owner`.

## Worked example: the untrusted performance gain

A benchmark comparison showed a large apparent improvement. The canonical
cross-version comparison reported `insufficient-data` / `trust-fail`; only a
same-session diagnostic run was neutral.

Correct entry: the *diagnostic* observation, `trust: diagnostic-only`,
`trust-reason: the canonical comparison declined to conclude (insufficient-data);
only a same-session diagnostic run is available`, and **no gain claim at all**.

The gain is not a claim with weak evidence — it is a claim with no admissible
evidence. Writing it down at reduced confidence still puts the number in front of
the next reader, and the number is the thing that travels.

## Worked example: identity confusion in fixture provenance

A fixture's provenance was recorded as "pinned by source commit X", where X was a
historical commit of the generator. The current checkout cannot derive the
generator identity from that, and the identity of whatever *verifies* the fixture
is a different thing again.

Four identities are distinct, and a claim that needs one may not borrow another:

| Identity | What it pins |
|---|---|
| Generator identity | The code that produced the fixture |
| Source-corpus identity | The inputs it consumed |
| Subject identity | The tree the claim is about |
| Verification-run identity | The run that checked the fixture |

When only some are recoverable, say which, and mark the claim
`diagnostic-only` naming the missing identity rather than presenting the
recoverable one as if it were the required one.
