'use strict';
/* Context War — zero-dependency Node server.
 * POST /api/context-war  {case_id, question, documents:[{id,text}]}
 *   -> {case_id, decision, evidence:[1-5 ids], explanation, criteria}
 * GET  /                 -> demo UI
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { decide } = require('./engine.js');

const PORT = process.env.PORT || 8791;
const INDEX = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));
const ENGINE = fs.readFileSync(path.join(__dirname, 'engine.js'));

const USAGE = {
  service: 'Context War — eligibility decisions with minimal evidence',
  endpoint: 'POST /api/context-war',
  request: {
    case_id: 'demo-1',
    question: 'Is Asha eligible for Nexa?',
    documents: [
      { id: 'D1', text: 'Company Nexa policy: CGPA at least 7.0 and zero active backlogs required.' },
      { id: 'D3', text: 'Official transcript: Asha CGPA 7.2.' },
      { id: 'D5', text: 'Placement office record: Asha has no active backlogs.' },
    ],
  },
  response: {
    case_id: 'demo-1',
    decision: 'eligible | ineligible | insufficient_info',
    evidence: ['D1', 'D3', 'D5'],
  },
};

function send(res, code, type, body) {
  res.writeHead(code, {
    'Content-Type': type,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0].replace(/\/+$/, '') || '/';
  const isApi = url === '/api/context-war' || url === '/context-war/api/context-war';

  if (req.method === 'OPTIONS') return send(res, 204, 'text/plain', '');
  if (url === '/health' || url === '/context-war/health') {
    return send(res, 200, 'application/json', JSON.stringify({ ok: true, service: 'context-war' }));
  }
  if (isApi && req.method === 'GET') {
    return send(res, 200, 'application/json', JSON.stringify(USAGE, null, 2));
  }
  if (isApi && req.method === 'POST') {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 1024 * 1024) { req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => {
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
      catch (e) {
        return send(res, 400, 'application/json',
          JSON.stringify({ error: 'Request body must be valid JSON.' }));
      }
      try {
        return send(res, 200, 'application/json', JSON.stringify(decide(body)));
      } catch (e) {
        return send(res, 500, 'application/json',
          JSON.stringify({ error: 'Engine error', detail: String(e && e.message || e) }));
      }
    });
    return;
  }
  if (req.method === 'GET' && (url === '/' || url === '/context-war')) {
    return send(res, 200, 'text/html; charset=utf-8', INDEX);
  }
  if (req.method === 'GET' && (url === '/engine.js' || url === '/context-war/engine.js')) {
    return send(res, 200, 'text/javascript; charset=utf-8', ENGINE);
  }
  return send(res, 404, 'application/json', JSON.stringify({ error: 'Not found', usage: USAGE.endpoint }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`context-war listening on 127.0.0.1:${PORT}`);
});
