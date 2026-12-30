/**
 * `npm run gemini:check -w server` — confirms the AI assistant can reach Gemini.
 * Prints which model answered and a one-line reply, or the exact error
 * (missing key, invalid key, retired model…). Never prints the key itself.
 */
import 'dotenv/config';
import * as gemini from '../services/gemini.js';






// ============================================================================
// IS THERE AN API KEY?
// ============================================================================
if (!gemini.isConfigured()) {
  console.log('GEMINI_API_KEY is not set: the assistant answers from help articles only.');
  console.log('Get a key at https://aistudio.google.com/apikey and put it in server/.env (and on Render).');
  process.exit(1);
}






// ============================================================================
// ASK GEMINI ONE SMALL QUESTION
// ============================================================================
try {
  const reply = await gemini.generate('Reply with exactly: Alokdaar assistant is connected.');
  console.log(`OK: model "${gemini.currentModel()}" answered: ${reply}`);
} catch (e) {
  console.error(`FAILED: ${e.message}`);
  process.exit(1);
}
