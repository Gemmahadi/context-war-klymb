'use strict';
const { decide } = require('../engine.js');
let pass=0, fail=0; const failures=[];
function check(name,input,want,wantEv){const r=decide(input);
 const evOk=!wantEv||(r.evidence.length===wantEv.length&&wantEv.every(id=>r.evidence.includes(id)));
 if(r.decision===want&&evOk){pass++}else{fail++;failures.push(`${name}: got ${r.decision} [${r.evidence}] want ${want} [${wantEv||'*'}] — ${r.explanation}`)}}
const D=(id,text)=>({id,text}); const Q='Is Asha eligible for Nexa?';

check('symbols',{question:Q,documents:[
 D('D1','Nexa eligibility: CGPA >= 7.5, no backlogs.'),
 D('D3','Official transcript: Asha CGPA 7.5.'),
 D('D5','Placement office record: Asha is backlog-free.'),
]},'eligible',['D1','D3','D5']);

check('addendum-raises-bar',{question:Q,documents:[
 D('D1','Final policy for Nexa: CGPA at least 7.0 and zero active backlogs.'),
 D('D2','Addendum to the policy: CGPA at least 7.5.'),
 D('D3','Official transcript: Asha CGPA 7.2.'),
 D('D5','Placement office record: Asha has no active backlogs.'),
]},'ineligible',['D2','D3']);

check('correction-no-id',{question:Q,documents:[
 D('D1','Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
 D('D3','Official transcript: Asha CGPA 6.8.'),
 D('D4','Corrected official record: Asha CGPA 7.4.'),
 D('D5','Placement office record: Asha has no active backlogs.'),
]},'eligible',['D1','D4','D5']);

check('two-companies',{question:Q,documents:[
 D('D1','Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
 D('D2','Company Zeta policy: CGPA at least 9.0 and zero active backlogs required.'),
 D('D3','Official transcript: Asha CGPA 7.4.'),
 D('D5','Placement office record: Asha has no active backlogs.'),
]},'eligible',['D1','D3','D5']);

check('not-less-than',{question:Q,documents:[
 D('D1','Nexa policy: CGPA should not be less than 7.0, no active backlogs.'),
 D('D3','Official transcript: Asha CGPA 7.1.'),
 D('D5','Placement office record: Asha has no active backlogs.'),
]},'eligible',['D1','D3','D5']);

check('branch-list',{question:Q,documents:[
 D('D1','Nexa policy: CGPA at least 7.0. Eligible branches: CSE, ECE, IT.'),
 D('D3','Official transcript: Asha CGPA 7.4.'),
 D('D4','Registrar record: Asha branch: Information Technology.'),
]},'eligible',['D1','D3','D4']);

check('branch-list-reject',{question:Q,documents:[
 D('D1','Nexa policy: CGPA at least 7.0. Eligible branches: CSE, ECE.'),
 D('D3','Official transcript: Asha CGPA 7.4.'),
 D('D4','Registrar record: Asha branch: Information Technology.'),
]},'ineligible',['D1','D4']);

check('arrears-nil',{question:Q,documents:[
 D('D1','Nexa policy: CGPA at least 7.0, no standing arrears.'),
 D('D3','Official transcript: Asha CGPA 7.4, arrears: nil.'),
]},'eligible',['D1','D3']);

check('aggregate-or-more',{question:Q,documents:[
 D('D1','Nexa policy: aggregate percentage of 65% or more, no active backlogs.'),
 D('D3','Official record: Asha aggregate percentage: 71%.'),
 D('D5','Placement office record: Asha has no active backlogs.'),
]},'eligible',['D1','D3','D5']);

check('must-not-have',{question:Q,documents:[
 D('D1','Nexa policy: CGPA at least 7.0. Students must not have any active backlogs.'),
 D('D3','Official transcript: Asha CGPA 7.4.'),
 D('D5','Placement office record: Asha active backlogs: 1.'),
]},'ineligible',['D1','D5']);

check('tenth-short',{question:Q,documents:[
 D('D1','Nexa policy: at least 60% in 10th, CGPA at least 7.0.'),
 D('D3','Official record: Asha 10th percentage: 78%.'),
 D('D4','Official transcript: Asha CGPA 7.4.'),
]},'eligible',['D1','D3','D4']);

check('gap-year',{question:Q,documents:[
 D('D1','Nexa policy: CGPA at least 7.0, no education gap.'),
 D('D3','Official transcript: Asha CGPA 7.4.'),
 D('D4','Official record: Asha gap years: 1.'),
]},'ineligible',['D1','D4']);

check('credits',{question:Q,documents:[
 D('D1','Nexa policy: at least 120 credits completed, CGPA at least 7.0.'),
 D('D3','Official record: Asha credits completed: 132.'),
 D('D4','Official transcript: Asha CGPA 7.4.'),
]},'eligible',['D1','D3','D4']);

check('claim-plus-partial',{question:Q,documents:[
 D('D1','Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.'),
 D('D3','Official transcript: Asha CGPA 7.4.'),
 D('D4','Asha claims she has no active backlogs.'),
]},'insufficient_info',['D1','D4']);

check('other-company-fact-flip',{question:'Is Ravi eligible for Zeta?',documents:[
 D('D1','Company Zeta final policy: CGPA at least 8.0, attendance at least 80%.'),
 D('D3','Official transcript: Ravi CGPA 8.4.'),
 D('D4','Official record: Ravi attendance 79%.'),
]},'ineligible',['D1','D4']);

console.log(`\n${pass} passed, ${fail} failed`);
for(const f of failures)console.log('FAIL',f);
process.exit(fail?1:0);
