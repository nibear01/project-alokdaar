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
  // rejection / rejected → reject
  if (/^[a-z]+$/.test(w)) return w.length > 4 ? w.replace(/(?<=ct)ion$/, '').replace(/(ies|ing|ed|es|s)$/, (s) => (s === 'ies' ? 'y' : '')).replace(/(?<=\w{4})e$/, '') : w;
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
  bkash: 'payment', nagad: 'payment', late: ['payment', 'arrive'], delay: ['payment', 'arrive'], cv: 'document', certificate: 'document', paper: 'document',
  file: 'document', photo: 'document', scan: 'document', gpa: 'cgpa', result: 'cgpa', grade: 'cgpa',
  cancel: 'withdraw', delete: 'withdraw', change: 'edit', modify: 'edit', update: 'edit', qualify: 'eligibility',
  eligible: 'eligibility', criteria: 'eligibility', apply: 'application', viva: 'interview', meet: 'interview',
  donate: 'donation', donor: 'donation', ticket: 'help', support: 'help', complain: 'help', wrong: 'mismatch',
  টাকা: 'payment', কিস্তি: 'installment', বৃত্তির: 'বৃত্তি', শর্ত: 'যোগ্যতা', দেরি: 'টাকা', আসেনি: 'টাকা', পাইনি: 'টাকা',
};
// Stemmed the same way as the text, so "change" and "changing" both find "edit". A word may map to several.
const SYNONYMS = Object.fromEntries(Object.entries(SYNONYM_WORDS).map(([k, v]) => [stem(k), [v].flat().map(stem)]));
const expand = (ts) => ts.flatMap((t) => (SYNONYMS[t] ? [t, ...SYNONYMS[t]] : [t]));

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
  const has = (set, w) => set.has(w) || (SYNONYMS[w] || []).some((x) => set.has(x));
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
      // The whole article, for "read the full article" in the chat.
      full: plain(c.sections.map((x, i) => (i === 0 ? x.text : `${x.heading}:\n${x.text}`)).join('\n\n')),
      score: Math.round(score * 100) / 100,
      stale: Boolean(c.staleAfter && now >= c.staleAfter), // OKF §5.5
    };
  });
}

// ---- extractive answers (no AI model) ----

/** A section → answer units: each bullet, and each sentence of a paragraph. */
function units(section) {
  const out = [];
  for (const block of plain(section.text).split(/\n{2,}/)) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const table = lines.length > 1 && lines.every((l) => / — /.test(l)); // plain() turns table rows into "a — b"
    if (table || lines.every((l) => /^([-•]|\d+\.)\s/.test(l))) {
      // Bullets lose their marker; numbered steps keep their number ("4. Verified or Rejected").
      for (const l of lines) out.push({ text: l.replace(/^[-•]\s+/, ''), bullet: !/^\d+\./.test(l), step: /^\d+\./.test(l) });
    } else {
      for (const sentence of lines.join(' ').split(/(?<=[.!?।])\s+(?=\S)/u)) {
        if (sentence.trim()) out.push({ text: sentence.trim(), bullet: false });
      }
    }
  }
  return out;
}

/**
 * Builds an answer from an article by picking its passages instead of writing
 * new text, so it can never state a rule the article doesn't contain.
 *  - Every bullet and sentence is scored by the question words it contains,
 *    weighted by how rare each word is in the bundle (IDF); a section whose
 *    heading matches the question lifts all its lines.
 *  - The answer leads with the summary's best sentences (the direct answer),
 *    or with a single passage when it clearly answers better than the summary,
 *    then adds the best-matching other section as a short labelled list.
 * Returns { text, sections } — the section headings it drew from — or null.
 */
export function extractAnswer(index, question, articleId, { maxSummary = 2, maxSupport = 5 } = {}) {
  const c = index.concepts.find((x) => x.id === articleId);
  if (!c) return null;
  const asked = new Set(expand(tokens(question)));
  const N = index.docs.length;
  const idf = (t) => Math.log(1 + (N - (index.df.get(t) || 0) + 0.5) / ((index.df.get(t) || 0) + 0.5));
  const scoreText = (text) => [...new Set(expand(tokens(text)))].reduce((n, t) => n + (asked.has(t) ? idf(t) : 0), 0);

  const scored = c.sections.map((sec, si) => {
    const headBonus = si > 0 ? scoreText(sec.heading) : 0;
    const list = units(sec).map((u, ui) => ({ ...u, si, ui, score: scoreText(u.text) + headBonus }));
    return { heading: sec.heading, list, total: list.reduce((n, u) => n + u.score, 0), headBonus };
  });

  // 1. The summary: its best sentences, kept in reading order.
  const summary = scored[0]?.list ?? [];
  const lead = [...summary].sort((a, b) => b.score - a.score || a.ui - b.ui).slice(0, maxSummary).sort((a, b) => a.ui - b.ui);

  // 2. The best other section, counting only lines that match about as well as the best line does,
  //    so a passing mention ("every payment is written to a ledger") isn't tacked on.
  const top = Math.max(0, ...scored.flatMap((x) => x.list.map((u) => u.score)));
  const strong = (u) => u.score > 0 && u.score >= 0.5 * top;
  const support = scored.slice(1)
    .map((x) => ({ ...x, best: Math.max(0, ...x.list.filter(strong).map((u) => u.score)), strongTotal: x.list.filter(strong).reduce((n, u) => n + u.score, 0) }))
    .filter((x) => x.best > 0)
    // The section with the single best-matching line wins; a long list of weak matches doesn't.
    .sort((a, b) => b.best - a.best || b.strongTotal - a.strongTotal)[0];
  let picked = [];
  if (support) {
    const hits = support.list.filter(strong);
    // A matching heading over a list ("The criteria a programme can set") means the list is the answer.
    picked = (support.headBonus > 0 && support.list.every((u) => u.bullet || u.step) ? support.list : hits.length ? hits : support.list)
      .slice(0, maxSupport);
  }

  // One passage that answers far better than anything in the summary goes first, alone.
  const best = scored.slice(1).flatMap((x) => x.list).sort((a, b) => b.score - a.score)[0];
  const leadBest = Math.max(0, ...lead.map((u) => u.score));
  if (best && best.score >= 2 * Math.max(leadBest, 0.5) && !support?.headBonus) {
    return { text: best.text, sections: [c.sections[best.si].heading] };
  }

  const parts = [];
  if (lead.length) parts.push(lead.map((u) => u.text).join(' '));
  if (picked.length) {
    const body = picked.map((u) => (u.bullet ? `• ${u.text}` : u.text)).join(picked.every((u) => u.bullet || u.step) ? '\n' : ' ');
    parts.push(`${support.heading}:\n${body}`);
  }
  if (!parts.length) return null;
  return { text: parts.join('\n\n'), sections: [c.sections[0].heading, ...(picked.length ? [support.heading] : [])] };
}

/**
 * The whole no-AI answer for a question: search the bundle, extract an answer
 * from each of the top articles, and keep the one whose answer covers the most
 * question words (search order breaks ties). "Can I change my interview time"
 * matches the profile-changes article on "change", but the interviews answer
 * covers "interview" and "time" too, so it wins.
 * Returns { article, answer, related } or null.
 */
export function answerQuestion(index, question, { lang = 'en', role, k = 3 } = {}) {
  const hits = search(index, question, { lang, role, k });
  if (!hits.length) return null;
  const asked = [...new Set(expand(tokens(question)))];
  // Covered question words, each weighted by how rare it is in the bundle ("interview" outweighs "change").
  const N = index.docs.length;
  const idf = (t) => Math.log(1 + (N - (index.df.get(t) || 0) + 0.5) / ((index.df.get(t) || 0) + 0.5));
  const coverage = (text) => {
    const have = new Set(expand(tokens(text)));
    return [...new Set(tokens(question))]
      .filter((w) => have.has(w) || (SYNONYMS[w] || []).some((x) => have.has(x)))
      .reduce((n, w) => n + idf(w), 0);
  };
  const tried = hits
    .map((hit, rank) => ({ hit, rank, answer: extractAnswer(index, question, hit.id) }))
    .filter((x) => x.answer)
    .map((x) => ({ ...x, covers: coverage(x.answer.text) }));
  if (!tried.length || !asked.length) return null;
  tried.sort((a, b) => b.covers - a.covers || a.rank - b.rank);
  const best = tried[0];
  return { article: best.hit, answer: best.answer, related: hits.filter((h) => h.id !== best.hit.id) };
}

// ---- default bundle, loaded once ----

let cached;
/** The app's bundle, parsed and indexed on first use. */
export function knowledge() {
  if (!cached) cached = buildIndex(loadBundle(DEFAULT_DIR));
  return cached;
}
