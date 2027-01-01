import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_DIR, answerQuestion, buildIndex, loadBundle, parseConcept, search, sections, tokens,
} from '../src/services/knowledge.js';






// ============================================================================
// TEST HELPERS AND SAMPLE DATA
// ============================================================================
const concepts = loadBundle();
const index = buildIndex(concepts);




const top = (q, opts = {}) => search(index, q, { role: 'student', ...opts })[0]?.id;

// ---- OKF v0.2 conformance (§11) ----




// ============================================================================
// TESTS FOR HELP ARTICLES AND THEIR SEARCH
// CODE SEGMENT 452 - a test for a new function: copy one test(...) block, change the name, the input and the
//          expected value in assert.
// ============================================================================
// Each test runs real code with small sample data and compares the answer with the
// expected one. Run all tests from the project folder with: npm test
test('every concept has frontmatter with a non-empty type (OKF §11)', () => {
  assert.ok(concepts.length >= 30);
  for (const c of concepts) assert.ok(c.type.trim(), `${c.id} has no type`);
});




test('bundle root index declares okf_version and reserved files carry no concepts', () => {
  // Windows checkouts may have CRLF line endings (core.autocrlf).
  const read = (f) => readFileSync(join(DEFAULT_DIR, f), 'utf8').replace(/\r\n/g, '\n');
  const root = read('index.md');
  assert.match(root, /^---\nokf_version: "0\.2"\n---/);
  assert.ok(!concepts.some((c) => /(^|\/)(index|log)$/.test(c.id)));
  assert.match(read('log.md'), /^## \d{4}-\d{2}-\d{2}$/m);
});




test('every article has a translation in the other language, and they point at each other', () => {
  const byId = new Map(concepts.map((c) => [c.id, c]));

  for (const c of concepts) {
    const other = byId.get(c.translation?.replace(/^\/|\.md$/g, ''));
    assert.ok(other, `${c.id} → missing translation ${c.translation}`);
    assert.notEqual(other.lang, c.lang);
    assert.equal(other.translation, `/${c.id}.md`);
  }
});




test('bundle-relative links resolve to files that exist', () => {
  for (const c of concepts) {
    for (const s of c.sections) {
      for (const [, href] of s.text.matchAll(/\]\((\/[^)]+\.md)\)/g)) {
        assert.ok(existsSync(join(DEFAULT_DIR, href)), `${c.id} links to missing ${href}`);
      }
    }
  }
});




test('parseConcept rejects files that are not conformant', () => {
  assert.throws(() => parseConcept('# no frontmatter'), /no YAML frontmatter/);
  assert.throws(() => parseConcept('---\ntitle: x\n---\nbody'), /type/);
  assert.throws(() => parseConcept('---\ntype: ""\n---\nbody'), /type/);
  const { meta } = parseConcept('---\ntype: Help Article\nverified: { by: human:hemel, at: 2026-12-13T00:00:00Z }\n---\nbody');
  assert.equal(meta.type, 'Help Article');
  assert.equal(meta.verified.by, 'human:hemel');
});




test('sections split on headings and keep the text under each', () => {
  const s = sections('# A\none\n\n## B\ntwo\nthree');
  assert.deepEqual(s, [{ heading: 'A', text: 'one' }, { heading: 'B', text: 'two\nthree' }]);
});




test('tokens keep Bangla vowel signs and strip common inflections', () => {
  assert.deepEqual(tokens('আমার টাকা'), ['আমার', 'টাকা']);
  assert.equal(tokens('সাক্ষাৎকারের')[0], 'সাক্ষাৎকার');
  assert.equal(tokens('মিলছে')[0], tokens('মিললে')[0]);
  assert.deepEqual(tokens('payments installments'), ['payment', 'installment']);
});

// ---- retrieval ----




test('English questions find the article that answers them', () => {
  assert.equal(top('When will I get my stipend money?'), 'en/payments');
  assert.equal(top('my document got rejected what do i do'), 'en/document-vault');
  assert.equal(top('can I cancel my application after the deadline'), 'en/edit-withdraw');
  assert.equal(top('the app read my cgpa wrong'), 'en/check-what-we-read');
  assert.equal(top('how do I change my name'), 'en/profile-changes');
  assert.equal(top('I cannot attend the interview time'), 'en/interviews');
  assert.equal(top('what file size can I upload'), 'en/document-vault');
  assert.equal(top('how is the score calculated'), 'en/ranking');
});




test('Bangla questions find Bangla articles', () => {
  assert.equal(top('আমার টাকা কবে আসবে', { lang: 'bn' }), 'bn/payments');
  assert.equal(top('ডকুমেন্ট বাতিল হয়েছে', { lang: 'bn' }), 'bn/document-vault');
});




test('when the summary matches best, the detail section that answers is included too', () => {
  const [en] = search(index, 'I cannot attend the interview time', { lang: 'en', role: 'student' });
  assert.match(en.text, /Request another slot/);
  const [bn] = search(index, 'সাক্ষাৎকারের সময় মিলছে না, কী করব?', { lang: 'bn', role: 'student' });
  assert.equal(bn.id, 'bn/interviews');
  assert.match(bn.text, /অন্য সময় চান/);
});




test('an English question in the Bangla UI answers with the Bangla translation', () => {
  assert.equal(top('How do I donate to a programme?', { lang: 'bn' }), 'bn/donating');
});




test('off-topic questions match nothing, so the assistant offers a ticket instead of guessing', () => {
  assert.deepEqual(search(index, 'weather in dhaka today', { lang: 'en' }), []);
  assert.deepEqual(search(index, 'what is the capital of france', { lang: 'en' }), []);
  assert.deepEqual(search(index, '???', { lang: 'en' }), []);

  // One shared word is not enough: "history" (Change history) and "score" (ranking).
  assert.deepEqual(search(index, 'history of bangladesh', { lang: 'en' }), []);
  assert.deepEqual(search(index, 'cricket score today', { lang: 'en' }), []);
  assert.equal(top('how is the score calculated'), 'en/ranking');
  assert.equal(top('how do I change my name'), 'en/profile-changes');
});




test('a hit carries plain text with the summary, and flags stale articles (OKF §5.5)', () => {
  const [hit] = search(index, 'stipend payment', { lang: 'en' });
  assert.doesNotMatch(hit.text, /\]\(|\*\*/);
  assert.match(hit.text, /installments/);
  assert.equal(hit.stale, false);
  const [later] = search(index, 'stipend payment', { lang: 'en', now: new Date('2027-07-01') });
  assert.equal(later.stale, true);
});




test('deprecated concepts are not searched (OKF §5.4)', () => {
  const c = { ...concepts.find((x) => x.id === 'en/payments'), status: 'deprecated' };
  const idx = buildIndex([c]);
  assert.deepEqual(search(idx, 'stipend payment', { lang: 'en' }), []);
});




test('greetings and thanks are small talk; real questions that start with hello are not', async () => {
  const { isSmallTalk } = await import('../src/modules/assistant/service.js');
  for (const q of ['Hello', 'hi!', 'thanks', 'Thank you.', 'good morning', 'হ্যালো', 'ধন্যবাদ', 'আসসালামু আলাইকুম', 'what can you do?']) {
    assert.ok(isSmallTalk(q.toLowerCase()), q);
  }
  for (const q of ['hello, when will my stipend arrive?', 'hi my document was rejected what should i do', 'history']) {
    assert.ok(!isSmallTalk(q), q);
  }
});

// ---- extractive answers (no AI model) ----




const ask = (q, lang = 'en') => answerQuestion(index, q, { lang, role: 'student' });




test('a general question gets the summary plus the matching list, not the whole article', () => {
  const r = ask('how eligibility works?');
  assert.equal(r.article.id, 'en/eligibility');
  assert.match(r.answer.text, /The criteria a programme can set:\n• Minimum grade/);
  assert.doesNotMatch(r.answer.text, /Tips/);
});




test('a specific question gets the one sentence that answers it', () => {
  assert.match(ask('my stipend is late').answer.text, /If money hasn't arrived 3 days after the due date, create a help-desk ticket\./);
  assert.match(ask('what if my document is rejected').answer.text, /After a rejection, use Re-upload\./);
  assert.match(ask('can my GPA be converted to CGPA?').answer.text, /never converted between the two scales/);
});




test('the article whose answer covers the rarer question words wins', () => {
  // "change" alone points at profile changes; "interview" + "time" point at interviews.
  const r = ask('can I change my interview time');
  assert.equal(r.article.id, 'en/interviews');
  assert.match(r.answer.text, /Request another slot/);
  assert.ok(r.related.some((h) => h.id === 'en/profile-changes'));
});




test('Bangla questions get Bangla answers from the Bangla articles', () => {
  const late = ask('আমার কিস্তি দেরি হচ্ছে', 'bn');
  assert.equal(late.article.id, 'bn/payments');
  assert.match(late.answer.text, /৩ দিন পরেও টাকা না এলে/);
  assert.match(ask('যোগ্যতা কীভাবে ঠিক হয়?', 'bn').answer.text, /প্রোগ্রাম যেসব শর্ত দিতে পারে:\n• ন্যূনতম ফলাফল/);
});




test('answers only contain text that is in the article', () => {
  for (const q of ['how eligibility works?', 'my stipend is late', 'how do I donate', 'how do I withdraw my application']) {
    const r = ask(q);
    const full = r.article.full.replace(/\s+/g, ' ');
    for (const line of r.answer.text.split('\n').map((l) => l.replace(/^• /, '').replace(/:$/, '').trim()).filter(Boolean)) {
      for (const sentence of line.split(/(?<=[.!?])\s+/)) assert.ok(full.includes(sentence.trim()), `"${sentence}" is not in ${r.article.id}`);
    }
  }
});




test('nothing relevant → no answer, so the chat offers a ticket', () => {
  assert.equal(ask('cricket score today'), null);
});




test('admin-written articles from the database are searchable next to the bundle', async () => {
  const { buildIndex, conceptFromArticle, loadBundle, search: find, setExtraConcepts, knowledge: kb } = await import('../src/services/knowledge.js');

  const row = {
    id: 7, lang: 'en', title: 'Hostel seat allowance', description: 'Some programmes add a hostel allowance.',
    tags: ['hostel', 'allowance'], audience: ['student'],
    body: 'Programmes may add a monthly hostel allowance on top of the stipend.\n\n## How to claim\n\nUpload your hostel receipt to the Document vault.',
  };

  const c = conceptFromArticle(row);

  // Check the result.
  assert.equal(c.id, 'admin/en/7');
  assert.equal(c.sections.length, 2);

  const hits = find(buildIndex([...loadBundle(), c]), 'how do I claim the hostel allowance', { lang: 'en' });

  // Check the result.
  assert.equal(hits[0]?.id, 'admin/en/7');

  // setExtraConcepts swaps them into the shared index and back out
  setExtraConcepts([conceptFromArticle(row)]);
  assert.equal(find(kb(), 'hostel allowance', { lang: 'en' })[0]?.id, 'admin/en/7');
  setExtraConcepts([]);

  // Check the result.
  assert.ok(!find(kb(), 'hostel allowance', { lang: 'en' }).some((h) => h.id === 'admin/en/7'));
});
