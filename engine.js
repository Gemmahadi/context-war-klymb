'use strict';
/*
 * Context War engine — deterministic eligibility reasoning with minimal evidence.
 *
 * Rules implemented (from the Klymb problem statement):
 *  - A final policy supersedes its draft; an official correction supersedes
 *    the record it corrects; a student's claim is not proof.
 *  - One proven disqualifier is enough to rule a student out.
 *  - Missing or conflicting evidence is flagged (insufficient_info), never guessed.
 *  - Evidence is the smallest record set that proves the decision (1–5 IDs),
 *    because extra records reduce the evidence score.
 *
 * The engine is deliberately symbolic, not an LLM call: the same rule must be
 * applied consistently to paired cases where one changed fact flips the
 * outcome, and evidence minimality is a set-cover problem, not a vibe.
 */

const WORD_NUMBERS = {
  zero: 0, no: 0, none: 0, nil: 0, one: 1, two: 2, three: 3, four: 4,
  five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const YEAR_WORDS = { first: 1, second: 2, third: 3, fourth: 4, final: 4, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4 };

// Attribute lexicon: canonical key -> aliases (longest first when matching).
const ATTRIBUTES = [
  ['cgpa', ['cumulative grade point average', 'cgpa', 'gpa', 'grade point average']],
  ['backlogs', ['active backlogs', 'active backlog', 'standing arrears', 'active arrears', 'backlogs', 'backlog', 'arrears', 'arrear']],
  ['attendance', ['attendance percentage', 'attendance']],
  ['tenth_percentage', ['10th percentage', 'class 10 percentage', 'tenth percentage', '10th marks', 'sslc percentage', 'class 10', '10th', 'sslc']],
  ['twelfth_percentage', ['12th percentage', 'class 12 percentage', 'twelfth percentage', '12th marks', 'hsc percentage', 'class 12', '12th', 'hsc']],
  ['percentage', ['aggregate percentage', 'overall percentage', 'percentage', 'aggregate marks']],
  ['credits', ['credits completed', 'completed credits', 'credits']],
  ['internship_months', ['months of internship', 'internship duration', 'internship experience', 'internship']],
  ['experience_months', ['months of experience', 'work experience']],
  ['coding_score', ['coding score', 'coding test score', 'aptitude score', 'test score']],
  ['income', ['annual family income', 'family income', 'annual income', 'income']],
  ['age', ['age']],
  ['gap_years', ['education gap', 'gap years', 'gap year', 'academic gap']],
  ['disciplinary', ['disciplinary actions', 'disciplinary action', 'disciplinary record', 'misconduct']],
  ['dues', ['outstanding dues', 'fee dues', 'pending dues', 'dues']],
  ['projects', ['completed projects', 'projects']],
  ['certifications', ['certifications', 'certificates']],
];
const ALIAS_TO_KEY = new Map();
for (const [key, aliases] of ATTRIBUTES) for (const a of aliases) ALIAS_TO_KEY.set(a, key);
const ALL_ALIASES = [...ALIAS_TO_KEY.keys()].sort((a, b) => b.length - a.length);
const ALIAS_RE = new RegExp('\\b(' + ALL_ALIASES.map(escapeRe).join('|') + ')\\b', 'gi');

const BRANCHES = [
  ['CSE', ['computer science and engineering', 'computer science', 'cse', 'cs']],
  ['IT', ['information technology', 'it']],
  ['ECE', ['electronics and communication engineering', 'electronics and communication', 'electronics', 'ece']],
  ['EEE', ['electrical and electronics engineering', 'electrical engineering', 'electrical', 'eee']],
  ['ME', ['mechanical engineering', 'mechanical', 'mech']],
  ['CE', ['civil engineering', 'civil']],
  ['AI', ['artificial intelligence', 'ai/ml', 'aiml']],
  ['DS', ['data science']],
  ['BT', ['biotechnology', 'biotech']],
  ['CHE', ['chemical engineering', 'chemical']],
];

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim(); }

function parseNumber(raw) {
  if (raw == null) return null;
  let s = String(raw).toLowerCase().replace(/,/g, '').trim();
  let mult = 1;
  if (/\blakh/.test(s)) mult = 100000;
  if (/\bcrore/.test(s)) mult = 10000000;
  if (/\bk\b/.test(s)) mult = 1000;
  s = s.replace(/(lakh|crore|rs\.?|inr|₹|%)/g, '').trim();
  if (Object.prototype.hasOwnProperty.call(WORD_NUMBERS, s)) return WORD_NUMBERS[s] * mult;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n * mult : null;
}
const NUM = '(\\d[\\d,]*(?:\\.\\d+)?\\s*(?:lakh|crore)?|zero|one|two|three|four|five|six|seven|eight|nine|ten)';

/* ---------------- input normalisation ---------------- */

function normalizeInput(body) {
  const b = body && typeof body === 'object' ? body : {};
  const caseId = b.case_id ?? b.caseId ?? b.id ?? b.case ?? null;
  const question = b.question ?? b.query ?? b.prompt ?? b.ask ?? '';
  let rawDocs = b.documents ?? b.docs ?? b.records ?? b.packet ?? b.context ?? [];
  const docs = [];
  const push = (id, text) => {
    if (id == null || text == null) return;
    docs.push({ id: String(id).trim(), text: String(text).trim() });
  };
  if (Array.isArray(rawDocs)) {
    rawDocs.forEach((d, i) => {
      if (d && typeof d === 'object' && !Array.isArray(d)) {
        push(d.id ?? d.doc_id ?? d.document_id ?? d.name ?? ('D' + (i + 1)),
             d.text ?? d.content ?? d.body ?? d.record ?? d.value ?? '');
      } else if (Array.isArray(d) && d.length >= 2) {
        push(d[0], d[1]);
      } else if (typeof d === 'string') {
        const m = d.match(/^\s*\[?([A-Za-z]{1,4}\d{1,3})\]?\s*[:.\-|]\s*([\s\S]+)$/);
        if (m) push(m[1], m[2]); else push('D' + (i + 1), d);
      }
    });
  } else if (rawDocs && typeof rawDocs === 'object') {
    for (const [id, text] of Object.entries(rawDocs)) {
      push(id, text && typeof text === 'object' ? (text.text ?? text.content ?? JSON.stringify(text)) : text);
    }
  }
  // de-duplicate IDs, keep first
  const seen = new Set();
  return { caseId, question: String(question), docs: docs.filter(d => d.id && !seen.has(d.id) && seen.add(d.id)) };
}

/* ---------------- document classification ---------------- */

const RE = {
  draft: /\b(draft|proposed|preliminary|tentative|for (?:internal )?review|not (?:yet )?(?:approved|final|effective))\b/i,
  finalPolicy: /\b(final|approved|effective|official|revised|updated|current|new)\b[^.]{0,40}\b(policy|eligibility|criteria|rules?|guidelines?)\b|\b(policy|eligibility|criteria)\b[^.]{0,40}\b(final|approved|effective|revised|updated)\b/i,
  policyWord: /\b(policy|eligibility criteria|criteria|requirements?|guidelines?|rules?)\b/i,
  oldPolicy: /\b(old|previous|earlier|outdated|superseded|last year'?s|former)\b[^.]{0,40}\b(policy|criteria|rules?|guidelines?)\b|\b(policy|criteria)\b[^.]{0,30}\b(superseded|withdrawn|no longer (?:valid|applicable))\b/i,
  addendum: /\b(addendum|amendment|corrigendum to (?:the )?policy|policy update|clarification to (?:the )?policy)\b/i,
  correction: /\b(correction|corrected|amended record|revised record|errata|supersedes|replaces|rectified)\b/i,
  claim: /\b(claims?|claimed|says?|said|believes?|insists?|asserts?|states? that (?:he|she|they)|my cgpa|i have|i scored|i got|please consider|request(?:s|ing)? (?:an )?exception|appeal)\b/i,
  message: /\b(whatsapp|chat message|text message|sms|social media|post(?:ed)? (?:on|in)|rumou?r|heard that|a friend|senior (?:said|told)|group (?:chat|message))\b/i,
  official: /\b(official|registrar|transcript|placement office|verified|certified|certificate|record(?:s)? (?:show|confirm)|university|institute record|examination cell|dean)\b/i,
  pending: /\b(pending|awaited|not (?:yet )?(?:available|recorded|declared|published|received)|incomplete|missing|to be (?:declared|updated))\b/i,
};

function classify(doc) {
  const t = doc.text;
  const kinds = new Set();
  if (RE.correction.test(t)) kinds.add('correction');
  if (RE.policyWord.test(t) || /\b(eligible|eligibility)\b/i.test(t)) kinds.add('policy-like');
  if (RE.draft.test(t)) kinds.add('draft');
  if (RE.finalPolicy.test(t)) kinds.add('final-policy');
  if (RE.oldPolicy.test(t)) kinds.add('old-policy');
  if (RE.addendum.test(t)) kinds.add('addendum');
  if (RE.claim.test(t)) kinds.add('claim');
  if (RE.message.test(t)) kinds.add('message');
  if (RE.official.test(t)) kinds.add('official');
  return kinds;
}

// Which document does a correction supersede? "supersedes D7", "corrects D7", "replaces record D7"
function supersededId(doc, allIds) {
  const m = doc.text.match(/\b(?:supersedes?|corrects?|replaces?|amends?|rectifies?)\b[^.]{0,30}?\b([A-Za-z]{1,4}\d{1,3})\b/i);
  if (m && allIds.has(m[1]) && m[1] !== doc.id) return m[1];
  return null;
}

/* ---------------- subject / company ---------------- */

function subjectOf(question, docs) {
  let student = null, company = null;
  let m = question.match(/\bis\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+eligible/i)
       || question.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)(?:'s|’s)\s+eligibility/i)
       || question.match(/\bstudent\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i)
       || question.match(/\bfor\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*\?/);
  if (m) student = m[1].trim();
  m = question.match(/\b(?:company|for|at|to)\s+([A-Z][A-Za-z0-9&]+(?:\s+[A-Z][A-Za-z0-9&]+)?)\s*(?:placement|drive|recruitment|\?|$)/)
   || question.match(/\b([A-Z][A-Za-z0-9&]+)\s+(?:placement|drive|recruitment|eligibility)/);
  if (m && (!student || norm(m[1]) !== norm(student))) company = m[1].trim();
  if (!student) {
    // most frequent "Student: Name" / "Name —" label across docs
    const counts = new Map();
    for (const d of docs) {
      const mm = d.text.match(/\bstudent\s*[:\-]\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);
      if (mm) counts.set(mm[1], (counts.get(mm[1]) || 0) + 1);
    }
    if (counts.size) student = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  return { student, company };
}

function mentionsName(text, name) {
  if (!name) return false;
  const first = name.split(/\s+/)[0];
  return new RegExp('\\b' + escapeRe(first) + '\\b', 'i').test(text);
}

// A doc is about somebody else if it labels a different student explicitly.
function aboutOtherStudent(doc, student) {
  if (!student) return false;
  const m = doc.text.match(/\bstudent\s*[:\-]\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i);
  if (m && norm(m[1].split(/\s+/)[0]) !== norm(student.split(/\s+/)[0])) return true;
  return false;
}


const LABELS = {
  cgpa: 'CGPA', backlogs: 'active backlogs', attendance: 'attendance',
  tenth_percentage: '10th percentage', twelfth_percentage: '12th percentage',
  percentage: 'percentage', credits: 'credits', internship_months: 'internship months',
  experience_months: 'experience months', coding_score: 'coding score', income: 'family income',
  age: 'age', gap_years: 'gap years', disciplinary: 'disciplinary action', dues: 'outstanding dues',
  projects: 'projects', certifications: 'certifications', branch: 'branch', year: 'year of study',
};
// Replace attribute aliases (longest first) with attr_<key> tokens so that
// "10th percentage" is never also read as plain "percentage", and
// "active backlogs" is never also read as "backlogs".
function tokenizeAttrs(low) {
  let out = ' ' + low + ' ';
  for (const alias of ALL_ALIASES) {
    out = out.replace(new RegExp('\\b' + escapeRe(alias) + '\\b', 'gi'),
      ' attr_' + ALIAS_TO_KEY.get(alias) + ' ');
  }
  return out.replace(/\s+/g, ' ');
}
function clausesOf(tok) {
  return tok.split(/[,;]|\band\b|\bbut\b/).map(c => c.trim()).filter(Boolean);
}

/* ---------------- constraint extraction (from policy) ---------------- */

function comparatorOf(phrase) {
  const p = norm(phrase);
  if (/(at least|minimum|min\.?|not (?:be )?less than|no less than|or (?:above|higher|more)|>=|≥)/.test(p)) return '>=';
  if (/(more than|above|over|greater than|exceeds?|>|strictly above)/.test(p)) return '>';
  if (/(at most|maximum|max\.?|not more than|no more than|not exceed|up to|or (?:below|lower|less)|<=|≤)/.test(p)) return '<=';
  if (/(less than|below|under|fewer than|<)/.test(p)) return '<';
  if (/(exactly|equal to|=)/.test(p)) return '==';
  return null;
}

function extractConstraints(doc) {
  const text = doc.text;
  const low = norm(text);
  const out = [];
  const add = (c) => {
    if (!out.some(x => x.key === c.key && x.op === c.op && String(x.value) === String(c.value))) {
      out.push({ ...c, policyDoc: doc.id });
    }
  };

  // Numeric attribute constraints, extracted per clause so a comparator
  // belonging to the next criterion is never attached to this attribute.
  const tok = tokenizeAttrs(low);
  for (const clause of clausesOf(tok)) {
    for (const [key] of ATTRIBUTES) {
      const a = 'attr_' + key;
      if (!clause.includes(a)) continue;
      const label = LABELS[key] || key;
      const tries = [
        // "CGPA at least 7.0" / "attendance must be at least 75"
        { re: new RegExp('\\b' + a + '\\b(?:(?!attr_)[^.;]){0,25}?(should not be less than|not be less than|not less than|no less than|should not exceed|not exceed|at least|minimum|more than|above|over|greater than|at most|maximum|not more than|no more than|up to|less than|below|under|fewer than|exactly|>=|<=|>|<)\\s*(?:of\\s*)?' + NUM, 'i'), cmp: 1, num: 2 },
        // "at least 3 months of internship" / "maximum 0 active backlogs"
        { re: new RegExp('\\b(at least|minimum|min\\.?|maximum|max\\.?|at most|not less than|not more than|no more than)\\s+(?:of\\s+)?' + NUM + '\\s*(?:%|months?|years?)?\\s*(?:of\\s+|in\\s+)?' + a + '\\b', 'i'), cmp: 1, num: 2 },
        // "minimum CGPA of 7.0"
        { re: new RegExp('\\b(at least|minimum|min\\.?|maximum|max\\.?|at most)\\s+' + a + '\\b\\s*(?:of|:|=|is)?\\s*' + NUM, 'i'), cmp: 1, num: 2 },
        // "CGPA 7.0 or above"
        { re: new RegExp('\\b' + a + '\\b\\s*(?:of|:|=|is)?\\s*' + NUM + '\\s*(?:%\\s*)?(or above|or higher|or more|or below|or lower|or less)\\b', 'i'), cmp: 2, num: 1 },
        // "CGPA >= 7.0"
        { re: new RegExp('\\b' + a + '\\b\\s*(>=|<=|>|<|=)\\s*' + NUM, 'i'), cmp: 1, num: 2 },
      ];
      for (const t of tries) {
        const m = clause.match(t.re);
        if (m) {
          const op = comparatorOf(m[t.cmp]);
          const value = parseNumber(m[t.num]);
          if (op && value != null) add({ key, op, value, label });
        }
      }
      if (new RegExp('\\b(no|zero|without|nil|not have|never had)\\s+(?:any\\s+)?' + a + '\\b', 'i').test(clause)
          && ['backlogs', 'disciplinary', 'dues', 'gap_years'].includes(key)) {
        add({ key, op: '==', value: 0, label });
      }
      if (new RegExp('\\b' + a + '\\b[^.;]{0,20}\\b(must be zero|should be zero|nil)\\b', 'i').test(clause)) {
        add({ key, op: '==', value: 0, label });
      }
    }
  }

  // Branch constraint: "only CSE and ECE", "branches: CSE, IT", "open to CSE/ECE students"
  const branchHit = low.match(/\b(?:only|open to|branches?|departments?|streams?|eligible branches?)\b[^.;]{0,60}/i);
  if (branchHit || /\bstudents? from\b[^.;]{0,40}\bonly\b/i.test(low)) {
    const seg = branchHit ? branchHit[0] : low;
    const allowed = [];
    for (const [code, names] of BRANCHES) {
      if (names.some(n => new RegExp('\\b' + escapeRe(n) + '\\b', 'i').test(seg))) allowed.push(code);
    }
    if (allowed.length && allowed.length < BRANCHES.length) {
      add({ key: 'branch', op: 'in', value: allowed, label: 'branch' });
    }
  }

  // Year constraint: "final year students only", "third year", "year 4"
  let ym = low.match(/\b(final|first|second|third|fourth|1st|2nd|3rd|4th)[ -]year\b[^.;]{0,30}\b(only|students?|eligible)\b/i)
        || low.match(/\bonly\b[^.;]{0,30}\b(final|first|second|third|fourth|1st|2nd|3rd|4th)[ -]year\b/i);
  if (ym) add({ key: 'year', op: '==', value: YEAR_WORDS[ym[1].toLowerCase()], label: 'year of study' });
  ym = low.match(/\byear\s*(?:of study\s*)?(?:>=|at least|minimum)\s*(\d)\b/i);
  if (ym) add({ key: 'year', op: '>=', value: parseInt(ym[1], 10), label: 'year of study' });

  // Boolean requirements: "must have completed an internship", "valid passport required"
  const boolRules = [
    ['has_internship', /\b(?:must|required|should)\b[^.;]{0,40}\binternship\b|\binternship\b[^.;]{0,20}\b(?:required|mandatory|must)\b/i],
    ['has_certification', /\b(?:must|required|should)\b[^.;]{0,40}\bcertif(?:ication|ied|icate)\b|\bcertification\b[^.;]{0,20}\b(?:required|mandatory)\b/i],
    ['has_passport', /\bpassport\b[^.;]{0,20}\b(?:required|mandatory|must)\b|\bmust\b[^.;]{0,30}\bpassport\b/i],
  ];
  for (const [key, re] of boolRules) {
    if (re.test(low) && !out.some(c => c.key === 'internship_months' && key === 'has_internship')) {
      add({ key, op: '==', value: true, label: key.replace('has_', '') });
    }
  }

  // Generic numeric constraint for unseen attributes:
  // "coding score of at least 70" is covered above; catch "X at least N" phrases
  // whose attribute is not in the lexicon, keyed by the phrase itself.
  const generic = low.matchAll(/\b([a-z][a-z ]{2,28}?)\s+(?:of\s+)?(at least|minimum|not less than|at most|maximum|not more than|no more than|more than|above|below|under)\s+(\d[\d,]*(?:\.\d+)?)\b/g);
  for (const g of generic) {
    const phrase = g[1].trim().replace(/^(?:a|an|the|with|having|requires?|required|must have|should have)\s+/, '');
    if (ALL_ALIASES.some(a => phrase.includes(a))) continue;
    if (/\b(student|students|candidate|applicant|eligible|eligibility)\b/.test(phrase)) continue;
    const key = 'generic:' + phrase;
    const op = comparatorOf(g[2]);
    if (op) add({ key, op, value: parseNumber(g[3]), label: phrase });
  }
  return out;
}

/* ---------------- fact extraction (from records) ---------------- */

function extractFacts(doc) {
  const low = norm(doc.text);
  const facts = new Map(); // key -> value
  const set = (k, v) => { if (v != null && !facts.has(k)) facts.set(k, v); };

  const tok = tokenizeAttrs(low);
  for (const clause of clausesOf(tok)) {
    for (const [key] of ATTRIBUTES) {
      const a = 'attr_' + key;
      if (!clause.includes(a)) continue;
      let m;
      if ((m = clause.match(new RegExp('\\b' + a + '\\b\\s*(?:is|:|=|of|-|–)?\\s*' + NUM + '\\s*(?:%|months?|years?)?\\b', 'i')))) {
        const around = clause.slice(Math.max(0, m.index - 5), m.index + m[0].length + 5);
        if (!/(at least|minimum|maximum|at most|required|must)/.test(around)) set(key, parseNumber(m[1]));
      }
      if (new RegExp('\\b(no|zero|without|nil|never had any|free of|not have)\\s+(?:any\\s+)?' + a + '\\b', 'i').test(clause) || new RegExp('\\b' + a + '\\s*-free\\b', 'i').test(clause)
          || new RegExp('\\b' + a + '\\b\\s*(?::|is|=)?\\s*(zero|nil|none|0)\\b', 'i').test(clause)) {
        set(key, 0);
      }
    }
  }

  // Branch fact
  const bm = low.match(/\b(?:branch|department|stream|major)\s*(?::|is|=|-)?\s*([a-z][a-z /&]{1,40})/i);
  if (bm) {
    for (const [code, names] of BRANCHES) {
      if (names.some(n => new RegExp('\\b' + escapeRe(n) + '\\b', 'i').test(bm[1]))) { set('branch', code); break; }
    }
  }
  if (!facts.has('branch')) {
    for (const [code, names] of BRANCHES) {
      if (names.some(n => new RegExp('\\b' + escapeRe(n) + '\\s+(?:student|branch|department)\\b', 'i').test(low))) {
        set('branch', code); break;
      }
    }
  }

  // Year fact
  let ym = low.match(/\b(final|first|second|third|fourth|1st|2nd|3rd|4th)[ -]year\b/i)
        || low.match(/\byear\s*(?:of study)?\s*(?::|is|=)\s*(\d)\b/i);
  if (ym) set('year', YEAR_WORDS[ym[1].toLowerCase()] ?? parseInt(ym[1], 10));

  // Boolean facts
  const boolFacts = [
    ['has_internship', /\b(completed|did|has|have|finished)\b[^.;]{0,30}\binternship\b|\binternship\b[^.;]{0,20}\b(completed|done)\b/i,
                        /\b(no|not|never|without)\b[^.;]{0,20}\binternship\b/i],
    ['has_certification', /\b(certified|holds?|has|have|earned|completed)\b[^.;]{0,30}\bcertif/i,
                          /\b(no|not|never|without)\b[^.;]{0,20}\bcertif/i],
    ['has_passport', /\b(has|holds?|valid)\b[^.;]{0,20}\bpassport\b/i,
                     /\b(no|not|without)\b[^.;]{0,20}\bpassport\b/i],
  ];
  for (const [key, yes, no] of boolFacts) {
    if (yes.test(low)) set(key, true);
    else if (no.test(low)) set(key, false);
  }

  // Generic "phrase: number" / "phrase is number" facts for unseen attributes
  for (const g of low.matchAll(/\b([a-z][a-z ]{2,28}?)\s*(?::|=|\bis\b)\s*(\d[\d,]*(?:\.\d+)?)\b/g)) {
    const phrase = g[1].trim();
    if (ALL_ALIASES.some(a => phrase.includes(a))) continue;
    set('generic:' + phrase, parseNumber(g[2]));
  }
  return facts;
}

function satisfies(value, op, target) {
  if (op === 'in') return Array.isArray(target) && target.includes(value);
  if (typeof target === 'boolean') return value === target;
  if (typeof value !== 'number' || typeof target !== 'number') return false;
  switch (op) {
    case '>=': return value >= target;
    case '>': return value > target;
    case '<=': return value <= target;
    case '<': return value < target;
    case '==': return value === target;
    default: return false;
  }
}
function describe(c) {
  const target = c.target !== undefined ? c.target : c.value;
  if (c.op === 'in') return `${c.label} in {${[].concat(target).join(', ')}}`;
  if (typeof target === 'boolean') return `${c.label} required`;
  return `${c.label} ${c.op} ${target}`;
}

/* ---------------- main decision ---------------- */

function decide(body) {
  const { caseId, question, docs } = normalizeInput(body);
  const allIds = new Set(docs.map(d => d.id));
  const { student, company } = subjectOf(question, docs);
  for (const d of docs) d.kinds = classify(d);

  const superseded = new Set();
  for (const d of docs) {
    if (d.kinds.has('correction')) {
      const sid = supersededId(d, allIds);
      if (sid) superseded.add(sid);
    }
  }

  // --- pick authoritative policy docs ---
  const policyCandidates = docs.filter(d =>
    (d.kinds.has('policy-like') || d.kinds.has('addendum')) &&
    !d.kinds.has('claim') && !d.kinds.has('message'));
  const companyMatch = (d) => !company || mentionsName(d.text, company) || !/\bcompany\b/i.test(d.text);
  const rank = (d) => {
    let r = 0;
    if (d.kinds.has('final-policy')) r += 40;
    if (d.kinds.has('addendum')) r += 35;
    if (d.kinds.has('official')) r += 10;
    if (company && mentionsName(d.text, company)) r += 15;
    if (d.kinds.has('draft')) r -= 50;
    if (d.kinds.has('old-policy')) r -= 50;
    if (superseded.has(d.id)) r -= 100;
    return r;
  };
  const ranked = policyCandidates.map(d => ({ d, r: rank(d), c: extractConstraints(d) }))
    .filter(x => x.c.length > 0)
    .sort((a, b) => b.r - a.r);

  const finish = (decision, evidence, explanation, criteria) => ({
    case_id: caseId,
    decision,
    evidence: [...new Set(evidence)].slice(0, 5),
    explanation,
    criteria: criteria || [],
  });

  if (!ranked.length) {
    const fallback = policyCandidates[0] || docs[0];
    return finish('insufficient_info', fallback ? [fallback.id] : [],
      'No authoritative policy with readable criteria was found in the packet, so eligibility cannot be proven.');
  }

  const topRank = ranked[0].r;
  // Draft-only / old-only policy is not proof of the current rule.
  if (topRank < 0) {
    return finish('insufficient_info', [ranked[0].d.id],
      'Only a draft or superseded policy is present; there is no final policy to judge against.');
  }
  // Authoritative set: top-ranked docs, plus addenda (they amend the final policy).
  const authoritative = ranked.filter(x =>
    x.r === topRank || (x.d.kinds.has('addendum') && x.r > 0));
  // If two different companies' policies tie, prefer the one naming the company.
  const chosen = authoritative.filter(x => companyMatch(x.d));
  const policyDocs = (chosen.length ? chosen : authoritative);
  const constraints = [];
  for (const x of policyDocs) {
    for (const c of x.c) {
      if (!constraints.some(y => y.key === c.key && y.op === c.op && String(y.value) === String(c.value))) {
        constraints.push(c);
      }
    }
  }
  // Same attribute constrained twice with different thresholds by the chosen
  // policy set: keep the stricter one (both cited via their policy docs only
  // if actually needed — the stricter proof implies the weaker).
  const byKey = new Map();
  for (const c of constraints) {
    const prev = byKey.get(c.key);
    if (!prev) { byKey.set(c.key, c); continue; }
    if (typeof c.value === 'number' && typeof prev.value === 'number' && c.op === prev.op) {
      const stricter = (c.op === '>=' || c.op === '>') ? Math.max(c.value, prev.value)
                     : (c.op === '<=' || c.op === '<') ? Math.min(c.value, prev.value) : prev.value;
      byKey.set(c.key, stricter === c.value ? c : prev);
    }
  }
  const finalConstraints = [...byKey.values()];

  // --- gather facts from authoritative records ---
  const factDocs = docs.filter(d =>
    !superseded.has(d.id) &&
    !policyDocs.some(p => p.d.id === d.id) &&
    !d.kinds.has('draft') && !d.kinds.has('old-policy'));
  const proofDocs = factDocs.filter(d =>
    !d.kinds.has('claim') && !d.kinds.has('message') && !d.kinds.has('policy-like') &&
    !aboutOtherStudent(d, student));
  const claimDocs = factDocs.filter(d => d.kinds.has('claim') || d.kinds.has('message'));
  for (const d of docs) d.facts = extractFacts(d);

  const criteria = finalConstraints.map(c => {
    const corrections = proofDocs.filter(d => d.kinds.has('correction') && d.facts.has(c.key));
    const sources = corrections.length ? corrections
      : proofDocs.filter(d => d.facts.has(c.key));
    const values = [...new Set(sources.map(d => String(d.facts.get(c.key))))];
    let status, value = null, sourceDoc = null;
    if (!sources.length) status = 'missing';
    else if (values.length > 1) status = 'conflicting';
    else {
      value = sources[0].facts.get(c.key);
      sourceDoc = sources[0].id;
      status = satisfies(value, c.op, c.value) ? 'satisfied' : 'violated';
    }
    return { ...c, target: c.value, status, value, sourceDoc, sourceDocs: sources.map(d => d.id) };
  });

  const criteriaOut = criteria.map(c => ({
    criterion: describe(c), status: c.status,
    value: c.value, policy_doc: c.policyDoc, evidence_doc: c.sourceDoc,
  }));

  // 1) One proven disqualifier rules the student out — cite only that proof.
  const violated = criteria.filter(c => c.status === 'violated');
  if (violated.length) {
    const v = violated[0];
    return finish('ineligible', [v.policyDoc, v.sourceDoc],
      `Proven disqualifier: policy requires ${describe(v)}, but the official record shows ${v.label} = ${v.value}.`,
      criteriaOut);
  }

  // 2) Missing or conflicting evidence is flagged, not guessed.
  const unresolved = criteria.filter(c => c.status === 'missing' || c.status === 'conflicting');
  if (unresolved.length) {
    const u = unresolved[0];
    if (u.status === 'conflicting') {
      return finish('insufficient_info', [u.policyDoc, ...u.sourceDocs.slice(0, 4)],
        `Official records conflict on ${u.label} (${u.sourceDocs.join(' vs ')}), and no correction resolves it.`,
        criteriaOut);
    }
    // Missing: cite policy, plus a doc that shows why it is missing
    // (pending record, or a student claim that is not proof) if one exists.
    const pendingDoc = proofDocs.find(d => RE.pending.test(d.text) &&
      (d.facts.has(u.key) || norm(d.text).includes(u.label.toLowerCase().split(' ')[0])));
    const claimDoc = claimDocs.find(d => d.facts.has(u.key));
    const extra = pendingDoc ? [pendingDoc.id] : (claimDoc ? [claimDoc.id] : []);
    return finish('insufficient_info', [u.policyDoc, ...extra],
      extra.length && claimDoc && !pendingDoc
        ? `The only support for ${u.label} is a student claim, which is not proof; no official record confirms it.`
        : `No official record proves ${describe(u)}; the packet lacks that evidence.`,
      criteriaOut);
  }

  // 3) Everything proven: smallest set of fact docs covering all criteria.
  const factDocIds = [...new Set(criteria.map(c => c.sourceDoc))];
  const policyIds = [...new Set(criteria.map(c => c.policyDoc))];
  let best = factDocIds;
  const coversAll = (set) => criteria.every(c =>
    proofDocs.some(d => set.includes(d.id) && d.facts.has(c.key) &&
      satisfies(d.facts.get(c.key), c.op, c.value) &&
      // a covering doc must agree with the accepted value, not a conflicting one
      String(d.facts.get(c.key)) === String(c.value)));
  for (let size = 1; size <= factDocIds.length; size++) {
    const combos = combinations(factDocIds, size);
    const hit = combos.find(coversAll);
    if (hit) { best = hit; break; }
  }
  // Evidence order: policy first, then fact docs in packet order.
  const order = new Map(docs.map((d, i) => [d.id, i]));
  const evidence = [...policyIds, ...best.sort((a, b) => order.get(a) - order.get(b))];
  return finish('eligible', evidence,
    `All ${criteria.length} criteria are proven by official records: ` +
    criteria.map(c => `${c.label} = ${c.value}`).join(', ') + '.',
    criteriaOut);
}

function combinations(arr, size) {
  if (size === 0) return [[]];
  if (arr.length < size) return [];
  const [head, ...tail] = arr;
  return [
    ...combinations(tail, size - 1).map(c => [head, ...c]),
    ...combinations(tail, size),
  ];
}

const api = { decide, normalizeInput, extractConstraints, extractFacts, classify };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.ContextWar = api;
