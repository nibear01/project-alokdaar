import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  answerQuestion, buildIndex, loadBundle, resolveFollowUp, search,
} from '../src/services/knowledge.js';
import {
  buildSystemPrompt, devAnswer, extractProgramTerms, summarizeEligibility,
} from '../src/modules/assistant/service.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const index = buildIndex(loadBundle());




// ============================================================================
// TESTS FOR CHATBOT SEARCH AND ANSWERS
// CODE SEGMENT 442 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('hybrid OKF search handles Banglish and everyday domain synonyms', () => {
  assert.equal(search(index, 'amar kisti kobe asbe', { lang: 'en', role: 'student' })[0]?.id, 'en/payments');
  assert.equal(search(index, 'kagoj batil hoyeche', { lang: 'en', role: 'student' })[0]?.id, 'en/document-vault');
  assert.equal(search(index, 'when is my payout delayed', { lang: 'en', role: 'student' })[0]?.id, 'en/payments');
  assert.equal(search(index, 'how to reschedule viva slot', { lang: 'en', role: 'student' })[0]?.id, 'en/interviews');
  assert.equal(search(index, 'marksheet reading wrong cgpa', { lang: 'en', role: 'student' })[0]?.id, 'en/check-what-we-read');
});




test('typo-tolerant fallback recovers misspelled domain words without matching off-topic queries', () => {
  const hits = search(index, 'intervew reschdul', { lang: 'en', role: 'student' });
  assert.equal(hits[0]?.id, 'en/interviews');
  assert.equal(hits[0]?.fuzzy, true);

  assert.deepEqual(search(index, 'weather in dhaka today', { lang: 'en' }), []);
  assert.deepEqual(search(index, 'cricket score today', { lang: 'en' }), []);
  assert.deepEqual(search(index, 'capital of france', { lang: 'en' }), []);
});




test('resolveFollowUp expands short pronoun follow-ups from the previous user turn only', () => {
  const history = [
    { role: 'user', content: 'My transcript document was rejected' },
    { role: 'assistant', content: 'Re-upload it from your vault.' },
  ];

  const fu = resolveFollowUp('how do I fix it?', history);

  // Check the result.
  assert.equal(fu.expanded, true);
  assert.match(fu.query, /transcript/);
  assert.match(fu.query, /document/);

  const standalone = resolveFollowUp('When will my stipend arrive?', history);

  // Check the result.
  assert.equal(standalone.expanded, false);
  assert.equal(standalone.query, 'When will my stipend arrive?');
});




test('extractProgramTerms keeps 3-letter domain acronyms (HSC, SSC, GPA, NID, CSE) and drops stopwords', () => {
  const terms = extractProgramTerms('Are there any open HSC scholarships in Kurigram for CSE?');
  assert.ok(terms.includes('hsc'));
  assert.ok(terms.includes('kurigram'));
  assert.ok(terms.includes('cse'));
  assert.ok(!terms.includes('are'));
  assert.ok(!terms.includes('any'));
  assert.ok(!terms.includes('for'));
});




test('devAnswer evaluates live eligibility and returns exact failure reasons, actions & suggestions', () => {
  const programs = [
    {
      id: 1,
      title: 'Kurigram STEM Grant',
      amount_per_student: 25000,
      deadline: null,
      criteria: { min_gpa: 4.5, districts: ['Kurigram'] },
      required_docs: ['transcript'],
    },
    {
      id: 2,
      title: 'Dhaka Merit Aid',
      amount_per_student: 18000,
      deadline: null,
      criteria: { min_cgpa: 3.5, districts: ['Dhaka'] },
      required_docs: ['transcript'],
    },
  ];

  const snapshot = {
    cgpa: 4.8,
    grade_scale: 5,
    monthly_income: 12000,
    district: 'Kurigram',
    education_level: 'hsc',
    verified_kinds: [],
  };

  const eligibility = summarizeEligibility(programs, snapshot);

  const ctx = {
    programs,
    programsMatched: false,
    documents: [],
    applications: [],
    payments: [],
    interviews: [],
    snapshot,
    eligibility,
  };

  const ans = devAnswer('Which scholarships am I eligible for?', ctx, 'en', null, { id: 7, role: 'student' });

  // Check the result.
  assert.match(ans.reply, /eligible for 1 of 2/);
  assert.match(ans.reply, /Kurigram STEM Grant/);
  assert.equal(ans.listedPrograms, true);
  assert.ok(ans.actions.some((a) => a.to === '/student/scholarships'));
  assert.ok(ans.suggestions.length >= 2);

  // Student meeting no criteria gets exact failure reasons
  const lowSnap = { ...snapshot, cgpa: 3.8, district: 'Sylhet' };
  const missCtx = { ...ctx, snapshot: lowSnap, eligibility: summarizeEligibility(programs, lowSnap) };
  const missAns = devAnswer('Am I eligible for any scholarship?', missCtx, 'en', null, { id: 7, role: 'student' });

  // Check the result.
  assert.match(missAns.reply, /GPA 3\.8 < 4\.5/);
  assert.match(missAns.reply, /Sylhet is not an eligible district/);

  // System prompt carries ELIGIBILITY SUMMARY for Gemini mode
  const sys = buildSystemPrompt({ locale: 'en', help: '(none)', ctx });
  assert.match(sys, /ELIGIBILITY SUMMARY:.*"eligible_count":1/);
});




test('devAnswer attaches deep-link actions for documents, payments, and Banglish queries', () => {
  const ctx = {
    programs: [],
    documents: [{ kind: 'transcript', status: 'rejected', reject_reason: 'Blurry corner' }],
    applications: [],
    payments: [],
    interviews: [],
  };

  const docKb = answerQuestion(index, 'kagoj batil hoyeche', { lang: 'en', role: 'student' });
  const docAns = devAnswer('kagoj batil hoyeche', ctx, 'en', docKb, { id: 7, role: 'student' });

  // Check the result.
  assert.match(docAns.reply, /Blurry corner/);
  assert.ok(docAns.actions.some((a) => a.to === '/student/vault'));
  assert.ok(docAns.suggestions.length >= 1);

  const payAns = devAnswer('amar kisti kobe', ctx, 'bn', null, { id: 7, role: 'student' });

  // Check the result.
  assert.ok(payAns.actions.some((a) => a.to === '/student/payments'));
});
