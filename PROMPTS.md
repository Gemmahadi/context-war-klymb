# PROMPTS.md — AI-usage log

How this entry was vibe-coded: the prompts given to the AI assistant
(Muse), the steering decisions made in response, and the test/revise loop.
Summarised faithfully from the build session of 18 Dec 2026 (kickoff
21:30 WIB); personal/account details redacted.

## 1. Kickoff prompt (paraphrased)

> Klymb AI Hackathon kickoff. Registered solo, deadline Sunday 20 Dec 2026
> 22:15 WIB, prizes up to ₹100,000, any AI allowed, judged on product
> judgment + prompting skill + polish/deploy. Open the official page, read
> the problem statements that appear at kickoff, pick the strongest one,
> build a real live product, public cloneable GitHub repo, PROMPTS.md AI
> log, live deployed URL, submit through the "Your entry" form well before
> the deadline. Don't pay anything, don't join the WhatsApp group.

Steering applied before building:

- Read the official page first (public page, then the signed-in view after
  kickoff) and recorded a gate check: eligibility, AI rule, no paywall,
  window in IST + WIB, exact submission fields.
- Compared the three problems against the scoring rubric instead of picking
  by taste. **Context War** was chosen because it is the only problem with an
  explicit machine-checkable contract (`POST /api/context-war`, decision +
  1–5 evidence IDs, published evidence-scoring formula). The other two
  state no endpoint or input format, so their test-case points depend on
  unstated UI interaction.
- Verified the delivery path *before* writing product code: GitHub API
  access for creating a public repo, and SSH + Node + nginx on the existing
  server for a live deploy with a spec-exact `/api/context-war` route.

## 2. Architecture prompt (self-directed steering)

> The score is 40 for the decision and up to 60 for minimal evidence, with
> paired cases where one changed fact flips the outcome. An LLM in the loop
> is inconsistent on paired flips and sloppy about minimality. Build a
> deterministic symbolic engine instead: classify documents, resolve
> supersession (final > draft policy, correction > record, claim ≠ proof),
> extract constraints only from the authoritative policy, extract facts only
> from official records about the right student, decide
> eligible / ineligible / insufficient_info, and minimise evidence as exact
> set cover. Zero dependencies; same engine file on server and in browser.

## 3. Test-first revision loop (actual failures and fixes)

Tests were written alongside the engine, starting from the official demo
case (must return `eligible` with evidence exactly `D1 D3 D5`).

**Round 1 — 27/35 passed.** Failures diagnosed from test output, not guessed:

- "attendance at least 75%" was being attached to *backlogs* because the
  constraint regex crossed the comma into the next criterion.
  → Extract constraints **per clause** (split on commas/semicolons/"and").
- "CGPA 7.0 or above" extracted nothing: capture-group order was swapped
  for that pattern. → Tagged each pattern with its group indices.
- "10th percentage" was double-read as plain "percentage", creating a fake
  conflict. → **Longest-alias-first tokenisation** of attribute names
  (`attr_tenth_percentage`) before any numeric extraction.
- "at most 1 active backlog" / "maximum 0 active backlogs" missed.
  → Comparator-first patterns + singular alias.
- Another student's record leaked in: the `Student:` label regex was
  case-sensitive. → Fixed, plus a pending-record citation bug (label case).

Result: **35/35.**

**Round 2 — adversarial phrasing, 10/15 passed.** New cases: `CGPA >= 7.5`
symbols, policy addendum raising the bar, correction without an explicit
superseded ID, two companies' policies in one packet, "should not be less
than", branch lists (`CSE, ECE, IT`), "arrears: nil", "must not have any
active backlogs", "at least 60% in 10th", gap years, credits.

- A rival company's policy was being read as a *fact* record ("zero active
  backlogs required" → backlog fact). → Policy-like documents are never
  student records.
- "should not be less than 7.0" parsed as `< 7`. → Comparator phrases
  ordered longest-first, including `not be less than` / `not exceed`.
- "backlog-free", "must not have any…", bare "10th" needed patterns/aliases.

Result: **50/50** across both suites.

## 4. Polish + deploy prompts

> Ship it like a product, not a script: demo UI with preset scenarios
> (demo, one-fact flip, draft vs final, correction, claim, conflict) that
> calls the live API and highlights cited evidence in the packet; README
> with inputs/outputs/run instructions and pre-built disclosure; deploy
> behind the existing domain with the exact `/api/context-war` route;
> verify from outside with curl (health, UI, demo POST) before submitting;
> then push the public repo and submit the entry form well before deadline.

## 5. What the AI was *not* allowed to do

- No payment, no WhatsApp group, no submitting someone else's work.
- No API keys or personal data in the repo or demo (fictional data only).
- No claiming success from a local run: deploy and submission each verified
  against the live service / form confirmation.
