import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outcome, isConfigured } from '../src/services/shurjopay.js';
import { activeProvider } from '../src/modules/donations/service.js';




// ============================================================================
// TESTS FOR SHURJOPAY RESULT CODES
// CODE SEGMENT 459 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('ShurjoPay verification codes map to our outcomes', () => {
  assert.equal(outcome({ sp_code: '1000' }), 'paid');
  assert.equal(outcome({ sp_code: 1000 }), 'paid');
  assert.equal(outcome({ sp_code: '1001' }), 'failed');
  assert.equal(outcome({ sp_code: '1002' }), 'failed');
  assert.equal(outcome({ sp_code: '1068' }), 'pending'); // initiated, not paid yet
  assert.equal(outcome(null), 'pending');
});




test('PAYMENT_PROVIDER picks the gateway; missing credentials fall back to dev mode', () => {
  const keys = ['PAYMENT_PROVIDER', 'SHURJOPAY_USERNAME', 'SHURJOPAY_PASSWORD', 'SSLCOMMERZ_STORE_ID', 'SSLCOMMERZ_STORE_PASSWORD'];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));

  try {
    for (const k of keys) delete process.env[k];
    assert.equal(activeProvider(), null);

    process.env.SHURJOPAY_USERNAME = 'u';
    process.env.SHURJOPAY_PASSWORD = 'p';

    // Check the result.
    assert.equal(isConfigured(), true);
    assert.equal(activeProvider(), 'shurjopay');

    process.env.SSLCOMMERZ_STORE_ID = 's';
    process.env.SSLCOMMERZ_STORE_PASSWORD = 'p';

    // Check the result.
    assert.equal(activeProvider(), 'sslcommerz'); // both set, nothing chosen → SSLCommerz first

    process.env.PAYMENT_PROVIDER = 'shurjopay';
    assert.equal(activeProvider(), 'shurjopay');

    delete process.env.SHURJOPAY_PASSWORD;

    // Check the result.
    assert.equal(activeProvider(), null); // chosen gateway lacks credentials → no silent switch
  } finally {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});
