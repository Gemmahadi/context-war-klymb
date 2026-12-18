'use strict';
/* Self-test suite: demo case from the problem statement, paired flips,
 * supersession (draft/final, correction/record), claims, conflicts,
 * missing evidence, distractors, and minimal-evidence checks. */
const { decide } = require('../engine.js');

let pass = 0, fail = 0;
const failures = [];
function check(name, input, wantDecision, wantEvidence) {
  const r = decide(input);
  const evOk = !wantEvidence ||
    (r.evidence.length === wantEvidence.length &&
     wantEvidence.every(id => r.evidence.includes(id)));
  const ok = r.decision === wantDecision && evOk &&
    r.evidence.length >= 1 && r.evidence.length <= 5 &&
    new Set(r.evidence).size === r.evidence.length;
  if (ok) { pass++; }
  else {
    fail++;
    failures.push(`${name}: got ${r.decision} [${r.evidence}] want ${wantDecision} [${wantEvidence || '*'}] — ${r.explanation}`);
  }
}
const D = (id, text) => ({ id, text });
const Q = 'Is Asha eligible for Nexa?';

// 1. Official demo case: eligible, evidence exactly D1 D3 D5 (scores 100)
check('demo', { case_id: 'demo', question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D2', 'Cafeteria menu for Friday.'),
  D('D3', 'Official transcript: Asha CGPA 7.2.'),
  D('D4', 'Library notice: books due Monday.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'eligible', ['D1', 'D3', 'D5']);

// 2. Paired flip: CGPA below threshold -> ineligible, minimal proof
check('flip-cgpa', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D3', 'Official transcript: Asha CGPA 6.8.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'ineligible', ['D1', 'D3']);

// 3. Paired flip: one active backlog -> ineligible
check('flip-backlog', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D3', 'Official transcript: Asha CGPA 7.9.'),
  D('D5', 'Placement office record: Asha active backlogs: 1.'),
]}, 'ineligible', ['D1', 'D5']);

// 4. Missing backlog record -> insufficient, policy only (minimal)
check('missing', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D3', 'Official transcript: Asha CGPA 7.2.'),
  D('D9', 'Sports day schedule.'),
]}, 'insufficient_info', ['D1']);

// 5. Claim is not proof
check('claim-not-proof', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D3', 'Asha claims her CGPA is 8.5 and says she has no backlogs.'),
]}, 'insufficient_info', ['D1', 'D3']);

// 6. Draft vs final policy: final (7.5) supersedes draft (6.5)
check('draft-vs-final', { question: Q, documents: [
  D('D1', 'Draft policy for Nexa: CGPA at least 6.5.'),
  D('D2', 'Final policy for Nexa: CGPA at least 7.5 and zero active backlogs.'),
  D('D3', 'Official transcript: Asha CGPA 7.2.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'ineligible', ['D2', 'D3']);

// 7. Same, but CGPA clears the final bar
check('draft-vs-final-pass', { question: Q, documents: [
  D('D1', 'Draft policy for Nexa: CGPA at least 6.5.'),
  D('D2', 'Final policy for Nexa: CGPA at least 7.5 and zero active backlogs.'),
  D('D3', 'Official transcript: Asha CGPA 7.8.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'eligible', ['D2', 'D3', 'D5']);

// 8. Correction supersedes record: CGPA corrected upward
check('correction-up', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D3', 'Official transcript: Asha CGPA 6.8.'),
  D('D4', 'Correction: this supersedes D3. Asha CGPA is 7.4.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'eligible', ['D1', 'D4', 'D5']);

// 9. Correction supersedes record: backlog appears after correction
check('correction-down', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D3', 'Official transcript: Asha CGPA 7.4.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
  D('D6', 'Official correction: supersedes D5. Asha active backlogs: 2.'),
]}, 'ineligible', ['D1', 'D6']);

// 10. Conflicting official records, no correction -> insufficient
check('conflict', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D3', 'Official transcript: Asha CGPA 7.4.'),
  D('D4', 'Registrar record: Asha CGPA 6.9.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'insufficient_info', ['D1', 'D3', 'D4']);

// 11. Misleading message does not override policy
check('misleading-message', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D2', 'WhatsApp message: everyone with 6.0 got into Nexa last year, do not worry.'),
  D('D3', 'Official transcript: Asha CGPA 6.4.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'ineligible', ['D1', 'D3']);

// 12. Other student's record is a distractor
check('other-student', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D3', 'Student: Ravi. Official transcript: CGPA 9.1, no active backlogs.'),
  D('D4', 'Student: Asha. Official transcript: CGPA 7.3.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'eligible', ['D1', 'D4', 'D5']);

// 13. One doc proves two criteria -> smaller evidence set
check('combined-record', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D3', 'Official transcript: Asha CGPA 7.6, active backlogs: 0.'),
  D('D7', 'Hostel allotment list.'),
]}, 'eligible', ['D1', 'D3']);

// 14. Attendance + branch criteria
check('attendance-branch', { question: Q, documents: [
  D('D1', 'Nexa eligibility policy: attendance at least 75%, only CSE and ECE branches.'),
  D('D3', 'Official record: Asha attendance 82%.'),
  D('D4', 'Registrar record: Asha branch: Computer Science.'),
]}, 'eligible', ['D1', 'D3', 'D4']);

// 15. Wrong branch -> ineligible
check('wrong-branch', { question: Q, documents: [
  D('D1', 'Nexa eligibility policy: attendance at least 75%, only CSE and ECE branches.'),
  D('D3', 'Official record: Asha attendance 82%.'),
  D('D4', 'Registrar record: Asha branch: Mechanical Engineering.'),
]}, 'ineligible', ['D1', 'D4']);

// 16. Boundary: exactly at threshold passes (>=)
check('boundary-pass', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D3', 'Official transcript: Asha CGPA 7.0.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'eligible', ['D1', 'D3', 'D5']);

// 17. Strictly above: exactly at threshold fails (>)
check('strict-above', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA above 7.0 required.'),
  D('D3', 'Official transcript: Asha CGPA 7.0.'),
]}, 'ineligible', ['D1', 'D3']);

// 18. At most backlogs
check('at-most', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 6.5, at most 1 active backlog allowed.'),
  D('D3', 'Official transcript: Asha CGPA 6.9.'),
  D('D5', 'Placement office record: Asha active backlogs: 1.'),
]}, 'eligible', ['D1', 'D3', 'D5']);

// 19. Minimum-first phrasing
check('minimum-first', { question: Q, documents: [
  D('D1', 'Nexa policy: minimum CGPA of 7.0, maximum 0 active backlogs.'),
  D('D3', 'Official transcript: Asha CGPA 7.1.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'eligible', ['D1', 'D3', 'D5']);

// 20. "7.0 or above" phrasing
check('or-above', { question: Q, documents: [
  D('D1', 'Nexa policy: CGPA 7.0 or above, no active backlogs.'),
  D('D3', 'Official transcript: Asha CGPA 6.9.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'ineligible', ['D1', 'D3']);

// 21. Pending transcript -> insufficient with pending doc cited
check('pending', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D3', 'Examination cell notice: Asha CGPA result pending, not yet declared.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'insufficient_info', ['D1', 'D3']);

// 22. Draft-only policy -> insufficient
check('draft-only', { question: Q, documents: [
  D('D1', 'Draft policy for Nexa: CGPA at least 7.0.'),
  D('D3', 'Official transcript: Asha CGPA 7.9.'),
]}, 'insufficient_info', ['D1']);

// 23. Old policy vs current policy
check('old-vs-current', { question: Q, documents: [
  D('D1', 'Old policy for Nexa: CGPA at least 8.5.'),
  D('D2', 'Current policy for Nexa: CGPA at least 7.0 and zero active backlogs.'),
  D('D3', 'Official transcript: Asha CGPA 7.4.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'eligible', ['D2', 'D3', 'D5']);

// 24. Disqualifier beats missing evidence (one proven disqualifier is enough)
check('disqualifier-beats-missing', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0, zero active backlogs, attendance at least 75%.'),
  D('D3', 'Official transcript: Asha CGPA 6.2.'),
]}, 'ineligible', ['D1', 'D3']);

// 25. Three criteria, three records + policy = 4 evidence
check('three-criteria', { question: Q, documents: [
  D('D1', 'Nexa policy: CGPA at least 7.0, zero active backlogs, attendance at least 75%.'),
  D('D3', 'Official transcript: Asha CGPA 7.4.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
  D('D6', 'Official record: Asha attendance 88%.'),
  D('D8', 'Canteen price list.'),
]}, 'eligible', ['D1', 'D3', 'D5', 'D6']);

// 26. Final-year constraint
check('final-year', { question: Q, documents: [
  D('D1', 'Nexa policy: final year students only, CGPA at least 7.0.'),
  D('D3', 'Official record: Asha is a third year student.'),
  D('D4', 'Official transcript: Asha CGPA 8.1.'),
]}, 'ineligible', ['D1', 'D3']);

// 27. Internship months
check('internship', { question: Q, documents: [
  D('D1', 'Nexa policy: at least 3 months of internship experience, CGPA at least 7.0.'),
  D('D3', 'Official record: Asha internship experience: 6 months.'),
  D('D4', 'Official transcript: Asha CGPA 7.8.'),
]}, 'eligible', ['D1', 'D3', 'D4']);

// 28. Documents as an object map (alternate input shape)
check('object-map', { caseId: 'x1', question: Q, documents: {
  D1: 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.',
  D3: 'Official transcript: Asha CGPA 7.2.',
  D5: 'Placement office record: Asha has no active backlogs.',
}}, 'eligible', ['D1', 'D3', 'D5']);

// 29. Documents as "D1: text" strings (alternate input shape)
check('string-docs', { question: Q, documents: [
  'D1: Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.',
  'D3: Official transcript: Asha CGPA 7.2.',
  'D5: Placement office record: Asha has no active backlogs.',
]}, 'eligible', ['D1', 'D3', 'D5']);

// 30. 30-record packet full of distractors
(function () {
  const docs = [
    D('D1', 'Company Nexa final policy: CGPA at least 7.0, zero active backlogs, attendance at least 75%.'),
    D('D7', 'Official transcript: Asha CGPA 7.6.'),
    D('D12', 'Placement office record: Asha has no active backlogs.'),
    D('D19', 'Official record: Asha attendance 91%.'),
  ];
  const fillers = ['Cafeteria menu.', 'Library hours.', 'Bus schedule.', 'Hostel notice.',
    'Sports trials on Sunday.', 'Alumni talk at 5 pm.', 'Wi-Fi maintenance window.',
    'Exam timetable draft.', 'Club recruitment open.', 'Parking rules updated.'];
  let n = 2;
  for (const f of fillers) { if (!docs.some(d => d.id === 'D' + n)) docs.push(D('D' + n, f)); n++; }
  check('thirty-records', { question: Q, documents: docs }, 'eligible', ['D1', 'D7', 'D12', 'D19']);
})();

// 31. Claim contradicts official record: official wins, still eligible
check('claim-vs-official', { question: Q, documents: [
  D('D1', 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
  D('D2', 'Asha says her CGPA is 6.0 and she is worried.'),
  D('D3', 'Official transcript: Asha CGPA 7.5.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'eligible', ['D1', 'D3', 'D5']);

// 32. Percentage criteria (10th/12th)
check('percentages', { question: Q, documents: [
  D('D1', 'Nexa policy: 10th percentage at least 60%, 12th percentage at least 60%, CGPA at least 7.0.'),
  D('D3', 'Official record: Asha 10th percentage: 78%.'),
  D('D4', 'Official record: Asha 12th percentage: 81%.'),
  D('D5', 'Official transcript: Asha CGPA 7.4.'),
]}, 'eligible', ['D1', 'D3', 'D4', 'D5']);

// 33. No policy at all -> insufficient
check('no-policy', { question: Q, documents: [
  D('D3', 'Official transcript: Asha CGPA 7.4.'),
  D('D5', 'Placement office record: Asha has no active backlogs.'),
]}, 'insufficient_info', null);

// 34. Income ceiling with lakh
check('income', { question: 'Is Asha eligible for the scholarship?', documents: [
  D('D1', 'Scholarship policy: family income at most 6 lakh, CGPA at least 7.0.'),
  D('D3', 'Official record: Asha family income: 450000.'),
  D('D4', 'Official transcript: Asha CGPA 7.9.'),
]}, 'eligible', ['D1', 'D3', 'D4']);

// 35. Disciplinary disqualifier
check('disciplinary', { question: Q, documents: [
  D('D1', 'Nexa policy: CGPA at least 7.0, no disciplinary action.'),
  D('D3', 'Official transcript: Asha CGPA 8.0.'),
  D('D4', 'Dean record: Asha disciplinary action: 1.'),
]}, 'ineligible', ['D1', 'D4']);

console.log(`\n${pass} passed, ${fail} failed`);
for (const f of failures) console.log('FAIL', f);
process.exit(fail ? 1 : 0);
