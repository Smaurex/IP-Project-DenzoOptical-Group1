const test = require('node:test');
const assert = require('node:assert/strict');
const { canAccessPage, homeForRole } = require('../src/middleware/pageAccess');

test('page access requires the page role', () => {
  assert.equal(canAccessPage('doctor', ['doctor']), true);
  assert.equal(canAccessPage('patient', ['doctor']), false);
  assert.equal(canAccessPage('assistant', ['doctor', 'assistant']), true);
});

test('role home pages are mapped to the authenticated role', () => {
  assert.equal(homeForRole('doctor'), '/pages/doctor/index.html');
  assert.equal(homeForRole('assistant'), '/pages/assistant/index.html');
  assert.equal(homeForRole('patient'), '/pages/patient/index.html');
  assert.equal(homeForRole('unknown'), '/pages/patient/index.html');
});
