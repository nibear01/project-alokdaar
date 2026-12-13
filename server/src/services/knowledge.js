/**
 * Help knowledge for the assistant: an OKF v0.2 bundle (server/knowledge) of
 * markdown concepts with YAML frontmatter, searched in memory with BM25.
 *
 * Why in memory: ~30 short articles fit in a few hundred KB, so a keyword
 * index answers in microseconds, costs nothing, and needs no embeddings API
 * or vector database. Swap `search()` for embeddings later without touching
 * the bundle.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';

export const DEFAULT_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../knowledge');
const RESERVED = new Set(['index.md', 'log.md']); // OKF §3.1

// ---- parsing ----

/** Split a markdown file into frontmatter + body (OKF §4). Throws on a non-conformant file. */
export function parseConcept(text, id = '?') {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text.replace(/^﻿/, ''));
  if (!m) throw new Error(`${id}: no YAML frontmatter block`);
  const meta = parseYaml(m[1]) ?? {};
  if (typeof meta !== 'object' || Array.isArray(meta)) throw new Error(`${id}: frontmatter is not a mapping`);
  if (typeof meta.type !== 'string' || !meta.type.trim()) throw new Error(`${id}: missing required \`type\``);
  return { meta, body: m[2] };
}

/** Body → sections split on headings, so a hit points at the paragraph that answers. */
export function sections(body) {
  const out = [];
  let cur = { heading: '', lines: [] };
  for (const line of body.split(/\r?\n/)) {
    const h = /^#{1,3}\s+(.*)$/.exec(line);
    if (h) {
      if (cur.lines.join('').trim()) out.push(cur);
      cur = { heading: h[1].trim(), lines: [] };
    } else cur.lines.push(line);
  }
  if (cur.lines.join('').trim()) out.push(cur);
  return out.map((s) => ({ heading: s.heading, text: s.lines.join('\n').trim() }));
}

/** Markdown → readable plain text (links keep their label, tables become lines). */
export function plain(md) {
  return md
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/^\|?\s*-{3,}.*$/gm, '')
    .replace(/^\|\s*(.*?)\s*\|?$/gm, (_, row) => row.split(/\s*\|\s*/).join(' — '))
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return name.endsWith('.md') ? [p] : [];
  });
}

/** Read every concept in a bundle directory (index.md / log.md skipped). */
export function loadBundle(dir = DEFAULT_DIR) {
  const concepts = [];
  for (const file of walk(dir)) {
    const name = file.split(sep).pop();
    if (RESERVED.has(name)) continue;
    const id = relative(dir, file).split(sep).join('/').replace(/\.md$/, ''); // OKF concept ID
    const { meta, body } = parseConcept(readFileSync(file, 'utf8'), id);
    concepts.push({
      id,
      type: meta.type,
      title: meta.title || id.split('/').pop().replace(/-/g, ' '),
      description: meta.description || '',
      tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
      lang: meta.lang || id.split('/')[0],
      audience: Array.isArray(meta.audience) ? meta.audience : [],
      status: meta.status || 'stable', // OKF §5.4: absent ⇒ stable
      staleAfter: meta.stale_after ? new Date(meta.stale_after) : null,
      translation: meta.translation || null,
      sources: Array.isArray(meta.sources) ? meta.sources : [],
      sections: sections(body),
    });
  }
  return concepts;
}

// ---- search ----

const STOP = new Set(('a an and are as at be but by can do does for from how i if in is it its me my of on or '
  + 'so that the their there this to was what when where which who why will with you your am have has had '
  + 'get got not no yes please tell about').split(' '));

// Common Bangla inflections, longest first: সাক্ষাৎকারের → সাক্ষাৎকার, মিলছে / মিললে → মিল.
const BN_SUFFIX = /(গুলোর|গুলো|দের|েরা|ের|ছে|লে|তে|কে|টি|টা|ে)$/u;
const stem = (w) => {
  // change / changes / changed / changing → chang
  if (/^[a-z]+$/.test(w)) return w.length > 4 ? w.replace(/(ies|ing|ed|es|s)$/, (s) => (s === 'ies' ? 'y' : '')).replace(/(?<=\w{4})e$/, '') : w;
  if (/^[\u0980-\u09FF]+$/.test(w)) {
    const cut = w.replace(BN_SUFFIX, '');
    return cut.length >= 2 ? cut : w;
  }
  return w;
};

/** Words with Bangla vowel signs kept (\p{M}), light English and Bangla stemming. */
export function tokens(text) {
  return (text.toLowerCase().normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}

// Everyday words → the words the articles use.
const SYNONYM_WORDS = {
  money: 'payment', stipend: 'payment', paid: 'payment', pay: 'payment', taka: 'payment', instalment: 'installment',
  bkash: 'payment', nagad: 'payment', late: 'payment', cv: 'document', certificate: 'document', paper: 'document',
  file: 'document', photo: 'document', scan: 'document', gpa: 'cgpa', result: 'cgpa', grade: 'cgpa',
  cancel: 'withdraw', delete: 'withdraw', change: 'edit', modify: 'edit', update: 'edit', qualify: 'eligibility',
  eligible: 'eligibility', criteria: 'eligibility', apply: 'application', viva: 'interview', meet: 'interview',
  donate: 'donation', donor: 'donation', ticket: 'help', support: 'help', complain: 'help', wrong: 'mismatch',
  টাকা: 'payment', কিস্তি: 'installment', বৃত্তির: 'বৃত্তি',
};
// Stemmed the same way as the text, so "change" and "changing" both find "edit".
const SYNONYMS = Object.fromEntries(Object.entries(SYNONYM_WORDS).map(([k, v]) => [stem(k), stem(v)]));
const expand = (ts) => ts.flatMap((t) => (SYNONYMS[t] ? [t, SYNONYMS[t]] : [t]));

/**
 * One indexed document per section. Title, description and tags are added to
 * every section of their article (weighted ×3) so "payment" finds the payments
 * article even in a paragraph that never says the word.
 */
export function buildIndex(concepts) {
  const docs = [];
  for (const c of concepts) {
    if (c.status === 'deprecated') continue;
    const head = `${c.title} ${c.description} ${c.tags.join(' ')}`;
    // What the article is about (head) and every word it contains, for the relevance check in search().
    c.headTerms = new Set(expand(tokens(head)));
    c.allTerms = new Set([...c.headTerms, ...c.sections.flatMap((x) => expand(tokens(`${x.heading} ${x.text}`)))]);
    c.sections.forEach((s, i) => {
      const h = tokens(head);
      const terms = expand([...h, ...h, ...h, ...tokens(s.heading), ...tokens(s.text)]);
      const tf = new Map();
      for (const t of terms) tf.set(t, (tf.get(t) || 0) + 1);
      docs.push({ concept: c, section: i, tf, len: terms.length });
    });
  }
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const avgLen = docs.reduce((n, d) => n + d.len, 0) / (docs.length || 1);
  return { docs, df, avgLen, concepts };
}

function bm25(index, terms, { k1 = 1.2, b = 0.75 } = {}) {
  const N = index.docs.length;
  return index.docs.map((d) => {
    let score = 0;
    for (const t of new Set(terms)) {
      const f = d.tf.get(t);
      if (!f) continue;
      const n = index.df.get(t);
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / index.avgLen)));
    }
    return { d, score };
  });
}

// Audience is a soft signal: a student asking how to donate still gets the donor article.
const forRole = (c, role) => !role || role === 'admin' || !c.audience.length || c.audience.includes(role);

/**
 * Best articles for a question. One hit per article (its best section), in the
 * user's language; if nothing matches there (e.g. an English question with the
 * Bangla UI) the other language is tried and the hit is swapped for its
 * translation so the reply language stays consistent.
 */
export function search(index, question, { lang = 'en', role, k = 3, minScore = 1.5, now = new Date() } = {}) {
  const words = [...new Set(tokens(question))];
  const terms = expand(words);
  if (!terms.length) return [];
  const has = (set, w) => set.has(w) || (SYNONYMS[w] && set.has(SYNONYMS[w]));
  // Keyword scores alone can't tell "cricket score today" from "how is the score calculated":
  // the article must be about a word in the question, and contain at least half of its words.
  const relevant = (c) => words.some((w) => has(c.headTerms, w))
    && words.filter((w) => has(c.allTerms, w)).length >= Math.ceil(words.length / 2);
  const asked = new Set(terms);
  const scored = bm25(index, terms)
    .map((s) => {
      let score = s.score;
      // A question word in the article title is the strongest "this is about that" signal.
      if (expand(tokens(s.d.concept.title)).some((t) => asked.has(t))) score *= 1.3;
      if (!forRole(s.d.concept, role)) score *= 0.75;
      return { ...s, score };
    })
    .filter((s) => s.score >= minScore && relevant(s.d.concept));
  const rank = (want) => {
    const per = new Map(); // concept id → its sections, best first
    for (const s of scored) {
      if (s.d.concept.lang !== want) continue;
      per.set(s.d.concept.id, [...(per.get(s.d.concept.id) || []), s]);
    }
    return [...per.values()].map((list) => {
      list.sort((a, b) => b.score - a.score);
      // The summary often wins on title words; then also show the detail section that matched.
      const extra = list[0].d.section === 0 ? list.find((x) => x.d.section !== 0) : null;
      return { ...list[0], extra: extra?.d.section };
    }).sort((a, b) => b.score - a.score).slice(0, k);
  };
  let hits = rank(lang);
  if (!hits.length) {
    const byId = new Map(index.concepts.map((c) => [c.id, c]));
    hits = rank(lang === 'bn' ? 'en' : 'bn').map((s) => {
      const t = s.d.concept.translation && byId.get(s.d.concept.translation.replace(/^\/|\.md$/g, ''));
      const at = (i) => (i == null ? i : Math.min(i, t.sections.length - 1));
      return t ? { d: { concept: t, section: at(s.d.section) }, score: s.score, extra: at(s.extra) } : s;
    });
  }
  return hits.map(({ d, score, extra }) => {
    const c = d.concept;
    const summary = c.sections[0];
    const shown = extra != null ? extra : d.section;
    const sec = c.sections[shown];
    return {
      id: c.id,
      title: c.title,
      description: c.description,
      lang: c.lang,
      section: sec.heading,
      // The article's summary plus the section that matched, as plain text.
      text: plain(shown === 0 ? sec.text : `${summary.text}\n\n${sec.heading}:\n${sec.text}`),
      score: Math.round(score * 100) / 100,
      stale: Boolean(c.staleAfter && now >= c.staleAfter), // OKF §5.5
    };
  });
}

// ---- default bundle, loaded once ----

let cached;
/** The app's bundle, parsed and indexed on first use. */
export function knowledge() {
  if (!cached) cached = buildIndex(loadBundle(DEFAULT_DIR));
  return cached;
}
