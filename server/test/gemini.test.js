import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { pickFlashModel } from '../src/services/gemini.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const m = (name, methods = ['generateContent']) => ({ name: `models/${name}`, supportedGenerationMethods: methods });




// ============================================================================
// TESTS FOR CHOOSING AN AI MODEL
// CODE SEGMENT 450 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('pickFlashModel prefers the rolling alias, then stable full Flash, newest first', () => {
  assert.equal(pickFlashModel([m('gemini-3.5-flash'), m('gemini-flash-latest'), m('gemini-3.1-flash-lite')]), 'gemini-flash-latest');
  assert.equal(pickFlashModel([m('gemini-3.1-flash-lite'), m('gemini-3.5-flash'), m('gemini-2.5-flash'), m('gemini-3.6-flash-preview')]), 'gemini-3.5-flash');
});




test('pickFlashModel skips non-text and non-generate models', () => {
  const models = [m('gemini-3.5-flash-image'), m('gemini-3.5-flash-tts'), m('text-embedding-004', ['embedContent']), m('gemini-3.5-pro'), m('gemini-3.1-flash-lite')];
  assert.equal(pickFlashModel(models), 'gemini-3.1-flash-lite');
  assert.equal(pickFlashModel([m('gemini-3.5-pro')]), null);
});

let realFetch;




beforeEach(() => { realFetch = globalThis.fetch; process.env.GEMINI_API_KEY = 'test-key'; delete process.env.GEMINI_MODEL; });




afterEach(() => { globalThis.fetch = realFetch; delete process.env.GEMINI_API_KEY; });




test('generate switches to an available Flash model when the configured one is retired (404)', async () => {
  const { generate, currentModel } = await import('../src/services/gemini.js');
  process.env.GEMINI_MODEL = 'gemini-2.0-flash';
  const calls = [];

  globalThis.fetch = async (url) => {
    calls.push(String(url).replace(/key=[^&]+/, 'key=…'));
    if (String(url).includes('gemini-2.0-flash:generateContent')) {
      return new Response(JSON.stringify({ error: { message: 'models/gemini-2.0-flash is not found' } }), { status: 404 });
    }
    if (String(url).includes('/models?')) {
      return new Response(JSON.stringify({ models: [m('gemini-3.5-flash'), m('gemini-3.1-flash-lite')] }), { status: 200 });
    }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'connected' }] } }] }), { status: 200 });
  };

  const reply = await generate('hi');

  // Check the result.
  assert.equal(reply, 'connected');
  assert.equal(currentModel(), 'gemini-3.5-flash');
  assert.ok(calls.some((u) => u.includes('gemini-3.5-flash:generateContent')));
  assert.ok(calls.every((u) => !u.includes('test-key')));
});




test('generate reports Google\'s error message for a bad key', async () => {
  const { generate } = await import('../src/services/gemini.js');
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'API key not valid. Please pass a valid API key.' } }), { status: 400 });

  // This must be refused.
  await assert.rejects(generate('hi'), /HTTP 400: API key not valid/);
});
