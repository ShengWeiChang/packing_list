---
name: decision-discovery
description: Explore unclear needs and stress-test plans through iterative interviews, grounded option research, and recoverable decision records. Use for architecture or technology selection, requests to grill an idea, or material unresolved product choices; skip clear routine fixes with no such decisions.
---

# Decision Discovery

Help the user turn needs into examined decisions before implementation. The user
supplies goals, constraints, and preferences; investigate facts and explain the
engineering consequences. Do not require technical experience to participate.

Use this directly for discussion-only requests or during `$feature-workflow`
discovery. That workflow retains planning tiers, delivery evidence, and all
implementation and Git approvals. Reading this skill does not authorize product
changes, installations, account creation, purchases, or external writes.

## Start or Resume

1. Read [the decision-record contract](references/decision-record.md) before
   creating or resuming a session. Find relevant `plans/*-decisions-zh.md` files
   and links from an existing feature plan. Use the user's specified record;
   otherwise choose a clearly matching record or ask when multiple records are
   plausible. Do not treat a skill-rebuilding task as permission to start the
   product interview used as its example.
2. Read the record and relevant current repository facts. Briefly state that
   you are using `$decision-discovery`, name the record path, and summarize the
   confirmed decisions and next unresolved issue. If the record is missing,
   disclose that and reconstruct only from available evidence or user answers.
3. For a new topic, create one ignored `plans/<topic>-decisions-zh.md` record and
   establish the scope from the request. Use Traditional Chinese discussion
   records for this project. Link it from a feature plan when one exists; do not
   create a delivery plan solely to conduct a discussion. Record the repository
   revision and relevant environment facts, not assumed product choices.

## Interview in Rounds

Model decisions and their dependencies. The current frontier contains only
questions whose prerequisite decisions and necessary research are resolved.

- Begin with user journeys, desired outcomes, boundaries, and constraints. Ask
  about service levels, collaboration, budget, or maintenance only when they
  affect this scope. Translate technical choices into concrete user scenarios
  before introducing framework or vendor names.
- Ask one to three focused questions per round, adapting to complexity and the
  user's preferred pace. Each question explains what its answer changes. Offer
  viable alternatives and a reasoned, conditional recommendation when enough is
  known; allow free answers, uncertainty, and rejection of the recommendation.
  Do not manufacture a recommendation when decisive facts are unknown.
- Wait for answers before advancing dependent questions. A question that depends
  on another open question belongs to a later round. Investigate unrelated facts
  while waiting when useful; do not decide the user's unresolved preferences.
- When the user says they do not know, explain a concrete scenario and the
  consequences of each option. Distinguish a temporary assumption from a
  confirmed answer. Silence, elapsed time, and agreement with a different answer
  do not approve a recommendation or authorize implementation.
- Explore consequential alternatives, failure cases, and conflicting constraints
  until the material decisions in this scope are resolved or explicitly
  deferred. Do not stop merely because one round ended; do not expand into every
  conceivable future feature. If a user requests a pause or narrower scope,
  save the remaining frontier and respect it.
- After each answer round, update the record **before** the next questions.
  Preserve the meaning of the user's answers and confirmation status. If an
  answer changes, supersede it and reopen only the dependent decisions affected.
  Keep confirmed answers at the user's stated specificity: "not public" does
  not confirm a login method or encryption boundary. Store such interpretations
  as proposals to clarify, not as confirmed requirements.

## Ground the Options

Investigate repository and environment facts yourself. Use focused independent
research only when a distinct uncertainty warrants it and delegation is
available; the interview must also work without delegation. Keep research facts
separate from user choices.

For technology selection, compare a small viable shortlist only after the
relevant needs are understood. Explain fit, development effort, operating cost,
maintenance ownership, compatibility, and migration consequences where material.
Do not assume that an installed plugin or familiar vendor is the best fit.

Verify changeable technical claims, supported regions, pricing, and limits
against current primary sources. Record links, dates, applicable plan/version,
and assumptions behind cost estimates. Distinguish documented facts from your
inferences. When tools or sources are unavailable, record the gap as unknown;
ask independent questions but hold downstream recommendations that need it.
An unresolved feasibility fact cannot become settled through user preference.
Propose a bounded proof of concept when research cannot establish a material
integration claim; execution requires the applicable authorization.

## Confirm and Hand Off

When the current scope has no unresolved material frontier, summarize the
confirmed needs, chosen options and reasons, rejected alternatives, deferred
items, and remaining validation work. Request the user's confirmation of shared
understanding; record their actual response before marking the session
confirmed. If they change a constraint, continue the affected branch.

An unknown that can overturn the recommendation keeps it provisional. Explicit
deferral records its consequence and what it blocks; it is not a finding of
feasibility. A confirmed exploration can hand off a research or prototype plan
with such blockers rather than claiming an implementation-ready architecture.

On a later continuation, read the record first, recheck relevant changed or stale
facts, and continue from its saved frontier instead of repeating settled
questions. A final design summary is not implementation approval. Hand the
record to `$feature-workflow` when implementation is requested, preserving any
existing explicit authorizations without inferring new ones.

## Provenance

Adapted from Matt Pocock's
[grilling](https://github.com/mattpocock/skills/blob/fe3b143d813e0d9f0b22531e4e4c5f239745d643/skills/productivity/grilling/SKILL.md)
at revision `fe3b143d813e0d9f0b22531e4e4c5f239745d643`, reviewed 2026-12-01.
This local adaptation adds bounded rounds, needs-first explanations, explicit
evidence states, and recovery records. It does not auto-update from upstream.
See [the upstream MIT notice](LICENSE).
