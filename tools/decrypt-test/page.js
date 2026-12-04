// Runs scripts/test_decrypt.js in the browser and shows its lines. Local test page, never published.
const out = document.getElementById('out');
try {
  await import('../../scripts/test_decrypt.js');
  out.textContent = globalThis.__testResult.lines.join('\n');
} catch (e) {
  globalThis.__testResult = { total: 0, failures: 1, lines: ['the test run threw: ' + (e && e.stack ? e.stack : e)] };
  out.textContent = globalThis.__testResult.lines.join('\n');
}
