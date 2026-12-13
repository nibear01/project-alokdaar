import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_DIR, buildIndex, loadBundle, parseConcept, search, sections, tokens,
} from '../src/services/knowledge.js';

const concepts = loadBundle();
const index = buildIndex(concepts);
const top = (q, opts = {}) => search(index, q, { role: 'student', ...opts })[0]?.id;

// ---- OKF v0.2 conformance (§11) ----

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
