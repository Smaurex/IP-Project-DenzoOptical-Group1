const test = require('node:test');
const assert = require('node:assert/strict');
const { contactSpamProtection } = require('../src/middleware/contactSpamProtection');

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('contact honeypot rejects automated submissions', () => {
  const res = responseRecorder();
  let continued = false;

  contactSpamProtection(
    { body: { website: 'bot' }, ip: 'honeypot-test', socket: {} },
    res,
    () => { continued = true; },
  );

  assert.equal(res.statusCode, 400);
  assert.equal(continued, false);
});

test('contact rate limit allows five requests and blocks the sixth', () => {
  const req = { body: { website: '' }, ip: 'rate-limit-test', socket: {} };

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const res = responseRecorder();
    let continued = false;
    contactSpamProtection(req, res, () => { continued = true; });
    assert.equal(continued, true);
  }

  const res = responseRecorder();
  let continued = false;
  contactSpamProtection(req, res, () => { continued = true; });

  assert.equal(res.statusCode, 429);
  assert.equal(continued, false);
});
