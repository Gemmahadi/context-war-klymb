# Context War

**Which five records, or fewer, prove whether a student qualifies?**

Built for Problem 1 ("Context War") of the Klymb Vibe Code Hackathon,
18–20 December 2026, by GEMMA WORKS (solo entry).

- **Live demo:** https://gemmaworks.web.id/context-war/
- **Live API:** `POST https://gemmaworks.web.id/api/context-war`
- **AI-usage log:** [PROMPTS.md](PROMPTS.md)

## What it does

For each case the agent receives a question and up to ~30 short records —
policies, official student records, corrections, student claims, misleading
messages and distractors — and returns:

```json
{ "case_id": "demo-1", "decision": "eligible", "evidence": ["D1", "D3", "D5"] }
```

`decision` is one of `eligible`, `ineligible`, `insufficient_info`;
`evidence` is 1–5 distinct document IDs: the **smallest** set that proves
the decision, because extra records dilute the evidence score
(`120 × matching ÷ (submitted + expected)`).

Rules implemented, straight from the problem statement:

- A **final policy supersedes its draft**; outdated policies and other
  companies' policies are ignored. A policy addendum amends the final policy.
- An **official correction supersedes** the record it corrects.
- A **student's claim is not proof**, and neither is a persuasive chat message.
- **One proven disqualifier** is enough to rule a student out — the evidence
  then cites only that policy line and that record.
- **Missing or conflicting** official evidence returns `insufficient_info`
  instead of a guess, citing the policy plus the pending/conflicting/claim
  record that explains the gap.

## Design choice: deterministic engine, no LLM in the loop

The scoring rewards (a) applying the same rule consistently to paired cases
where one changed fact flips the outcome, and (b) minimal evidence sets.
Both are exactly where an LLM is weakest and a symbolic engine is strongest,
so the core is a hand-steered rule engine (`engine.js`, zero dependencies):

1. **Classify** each document (final/draft/old policy, addendum, correction,
   claim, message, official record) and resolve supersession links.
2. **Extract constraints** from the authoritative policy only, per clause,
   with longest-alias-first attribute tokenisation (so "10th percentage" is
   never also read as "percentage", and a comparator belonging to the next
   criterion is never attached to this attribute).
3. **Extract facts** only from authoritative records about the right student.
4. **Decide**: any proven violation → `ineligible`; else any missing or
   conflicting criterion → `insufficient_info`; else `eligible`.
5. **Minimise evidence** as an exact set-cover search over the fact records
   that prove the criteria.

The same `engine.js` runs on the server and in the browser demo, so the UI
can never disagree with the API.

## API

`POST /api/context-war`

Request (alternate key spellings such as `caseId`, `docs`, or documents as an
object map / `"D1: text"` strings are also accepted):

```json
{
  "case_id": "demo-1",
  "question": "Is Asha eligible for Nexa?",
  "documents": [
    { "id": "D1", "text": "Company Nexa policy: CGPA at least 7.0 and zero active backlogs required." },
    { "id": "D3", "text": "Official transcript: Asha CGPA 7.2." },
    { "id": "D5", "text": "Placement office record: Asha has no active backlogs." }
  ]
}
```

Response:

```json
{
  "case_id": "demo-1",
  "decision": "eligible",
  "evidence": ["D1", "D3", "D5"],
  "explanation": "All 2 criteria are proven by official records: CGPA = 7.2, active backlogs = 0.",
  "criteria": [
    { "criterion": "CGPA >= 7", "status": "satisfied", "value": 7.2,
      "policy_doc": "D1", "evidence_doc": "D3" }
  ]
}
```

`GET /api/context-war` returns usage; `GET /health` returns `{"ok":true}`.

## Run it

Requires Node.js ≥ 18. No dependencies to install.

```bash
node server.js          # listens on 127.0.0.1:8791 (PORT env to change)
node test/run.js        # 35 core cases
node test/run2.js       # 15 adversarial phrasing cases
```

Then open http://127.0.0.1:8791/ for the demo UI.

## Tests

50 self-tests (`test/run.js` + `test/run2.js`) cover the official demo case
(evidence exactly `D1 D3 D5`), paired one-fact flips, draft-vs-final and
old-vs-current policies, corrections with and without explicit supersession
IDs, claims, misleading messages, conflicting records, pending records,
other-student and other-company distractors, boundary values (`>=` vs `>`),
branch/year/attendance/internship/income/disciplinary criteria, alternate
input shapes, and a 30-record packet. All 50 pass.

## Disclosure

Nothing pre-built: the engine, server, UI and tests were written during the
hackathon window (from kickoff, 18 Dec 2026 21:30 WIB). Hosting reuses the
author's existing domain/server (gemmaworks.web.id) with a new service and
routes added for this entry. See [PROMPTS.md](PROMPTS.md) for how AI tools
were steered, tested and revised.
