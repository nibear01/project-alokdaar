import { query } from '../../config/db.js';
import * as gemini from '../../services/gemini.js';
import { knowledge, search as searchKnowledge } from '../../services/knowledge.js';

function err(message, code, status = 400) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  return e;
}

/** Live retrieval (FR-AI-01): open programmes + the student's own documents, applications and payments. */
async function retrieve(user, question) {
  const terms = question.toLowerCase().match(/[a-zঀ-৿]{4,}/g)?.slice(0, 6) ?? [];
  const { rows: matched } = await query(
    `SELECT id, title, amount_per_student, deadline, location_district, seats_available
     FROM programs
     WHERE status = 'open' AND (deadline IS NULL OR deadline > now())
       AND (title ~* $1 OR description ~* $1)
     ORDER BY deadline ASC NULLS LAST
     LIMIT 3`,
    [terms.join('|') || '^$'],
  );
  const { rows: openPrograms } = matched.length ? { rows: matched } : await query(
    `SELECT id, title, amount_per_student, deadline, location_district, seats_available
     FROM programs WHERE status = 'open' AND (deadline IS NULL OR deadline > now())
     ORDER BY deadline ASC NULLS LAST LIMIT 3`,
  );

  const ctx = { programs: openPrograms, programsMatched: matched.length > 0, documents: [], applications: [], payments: [] };
  if (user.role !== 'student') return ctx;

  const [docs, apps, pays] = await Promise.all([
    query(`SELECT kind, status, reject_reason FROM documents
           WHERE student_id = $1 AND superseded_at IS NULL AND deleted_at IS NULL`, [user.id]),
    query(`SELECT a.id, a.status, p.title FROM applications a JOIN programs p ON p.id = a.program_id
           WHERE a.student_id = $1 AND a.status <> 'withdrawn' ORDER BY a.id DESC LIMIT 6`, [user.id]),
    query(`SELECT i.seq, i.amount, i.due_date, i.status, p.title, d.paid_at, d.method
           FROM installments i
           JOIN applications a ON a.id = i.application_id
           JOIN programs p ON p.id = a.program_id
           LEFT JOIN disbursements d ON d.installment_id = i.id AND NOT d.voided
           WHERE a.student_id = $1 ORDER BY i.due_date`, [user.id]),
  ]);
  ctx.documents = docs.rows;
  ctx.applications = apps.rows;
  ctx.payments = pays.rows;
  return ctx;
}

const taka = (n) => `৳${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;
const day = (d, bn) => new Date(d).toLocaleDateString(bn ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const KIND = {
  en: { birth_certificate: 'birth certificate', transcript: 'transcript', income_certificate: 'income certificate', institution_id: 'institution ID' },
  bn: { birth_certificate: 'জন্মনিবন্ধন সনদ', transcript: 'ট্রান্সক্রিপ্ট', income_certificate: 'আয়ের সনদ', institution_id: 'প্রতিষ্ঠানের আইডি' },
};

/**
 * Deterministic answer used when Gemini is not configured (or fails): intent by
 * keyword, facts only from the retrieval above. `suggest` marks questions a
 * person should handle.
 */
function devAnswer(question, ctx, locale, articles = []) {
  const bn = locale === 'bn';
  const q = question.toLowerCase();
  const has = (re) => re.test(q);
  const out = [];
  let suggest = false;

  if (has(/stipend|payment|paid|installment|instalment|money|bkash|nagad|disburse|টাকা|বৃত্তির|কিস্তি/)) {
    const next = ctx.payments.find((p) => p.status === 'scheduled');
    const last = [...ctx.payments].reverse().find((p) => p.status === 'paid');
    if (!ctx.payments.length) {
      out.push(bn
        ? 'আপনার কোনো বৃত্তির কিস্তির সূচি এখনও তৈরি হয়নি। আবেদন অনুমোদিত হলে প্রদানকারী সূচি দেবেন, তখন এখানে তারিখ দেখাবে।'
        : 'You have no payment schedule yet. Once an application is approved, the provider sets up your installments and the dates will show here and in My applications.');
    } else {
      if (last) out.push(bn
        ? `শেষ পেমেন্ট: ${taka(last.amount)} (${last.title}), ${day(last.paid_at, true)}${last.method ? ` — ${last.method}` : ''}।`
        : `Last payment: ${taka(last.amount)} for ${last.title} on ${day(last.paid_at)}${last.method ? ` via ${last.method}` : ''}.`);
      if (next) out.push(bn
        ? `পরের কিস্তি: ${taka(next.amount)} (কিস্তি ${next.seq}), নির্ধারিত তারিখ ${day(next.due_date, true)}।`
        : `Next installment: ${taka(next.amount)} (installment ${next.seq} of ${next.title}), due ${day(next.due_date)}.`);
      else out.push(bn ? 'সব কিস্তি পরিশোধ হয়ে গেছে।' : 'All scheduled installments have been paid.');
      out.push(bn
        ? 'নির্ধারিত তারিখের ৩ দিন পরেও টাকা না এলে টিকেট খুলুন।'
        : 'If money has not arrived 3 days after the due date, create a ticket and the help desk will trace it.');
    }
    suggest = !ctx.payments.length;
  }

  if (has(/document|reject|upload|vault|certificate|transcript|ডকুমেন্ট|সনদ|বাতিল/)) {
    const rejected = ctx.documents.filter((d) => d.status === 'rejected');
    const pending = ctx.documents.filter((d) => ['pending', 'processing', 'action_required'].includes(d.status));
    const verified = ctx.documents.filter((d) => d.status === 'verified').length;
    const K = KIND[bn ? 'bn' : 'en'];
    if (rejected.length) {
      rejected.forEach((d) => out.push(bn
        ? `আপনার ${K[d.kind]} বাতিল হয়েছে: “${d.reject_reason}” — ডকুমেন্ট ভল্ট থেকে আবার আপলোড করুন (দিনের আলো, পুরো পৃষ্ঠা ফ্রেমে)।`
        : `Your ${K[d.kind]} was rejected: “${d.reject_reason}” Re-upload it from your Document Vault — daylight, no flash, whole page in frame.`));
    } else {
      out.push(bn
        ? `আপনার ভল্টে ${verified}টি ডকুমেন্ট যাচাইকৃত${pending.length ? `, ${pending.length}টি পর্যালোচনায়` : ''}। কোনোটি বাতিল হয়নি।`
        : `You have ${verified} verified document(s)${pending.length ? ` and ${pending.length} in review` : ''} — none are rejected right now.`);
    }
  }

  if (has(/status|application|applied|shortlist|interview|অবস্থা|আবেদন/)) {
    if (!ctx.applications.length) {
      out.push(bn ? 'আপনার কোনো আবেদন নেই। বৃত্তি খুঁজুন পাতা থেকে শুরু করুন।' : 'You have no applications yet — start from Find scholarships.');
    } else {
      out.push((bn ? 'আপনার আবেদন: ' : 'Your applications: ')
        + ctx.applications.map((a) => `${a.title} — ${a.status.replace('_', ' ')} (#${a.id})`).join('; ') + '.');
      out.push(bn
        ? 'নিবন্ধিত ফোন থেকে STATUS <আবেদন নম্বর> লিখে এসএমএস করেও অবস্থা জানতে পারবেন।'
        : 'You can also text STATUS <application number> from your registered phone.');
    }
  }

  if (has(/need score|rank|score|weight|স্কোর|র‍্যাঙ্ক/)) {
    out.push(bn
      ? 'প্রতিটি প্রোগ্রাম তিনটি অংশে স্কোর করে: মেধা (সিজিপিএ), প্রয়োজন (পরিবারের মাথাপিছু আয় ও উপার্জনকারী) এবং উপস্থিতি। প্রদানকারী তিনটির ওজন ঠিক করেন, যোগফল ১০০%। আপনার আয় যত কম ও পরিবার যত বড়, প্রয়োজন স্কোর তত বেশি।'
      : 'Each programme scores applicants on three parts: merit (CGPA), need (household income per member and number of earners) and attendance. The provider sets the weights, which always add up to 100%. Lower income per family member means a higher need score; every rank comes with its breakdown.');
  }

  // How-to questions: answer from the best help article (OKF bundle).
  let usedArticle = null;
  if (articles.length && (!out.length || articles[0].score >= 8)) {
    usedArticle = articles[0];
    const text = usedArticle.text.length > 900 ? `${usedArticle.text.slice(0, 900).replace(/\s+\S*$/, '')}…` : usedArticle.text;
    out.push(out.length ? `${bn ? 'সাহায্য-নিবন্ধ থেকে' : 'From the help article'} “${usedArticle.title}”:\n${text}` : text);
  }

  const asksForPrograms = /scholarship|programme|program|open|apply|বৃত্তি|প্রোগ্রাম/.test(q);
  if (!out.length && ctx.programs.length && asksForPrograms) {
    out.push((bn ? 'এখনও খোলা আছে: ' : 'Programmes still open for you: ')
      + ctx.programs.map((p) => `${p.title} (${taka(p.amount_per_student)}${p.deadline ? `, ${bn ? 'শেষ' : 'closes'} ${day(p.deadline, bn)}` : ''})`).join('; ') + '.');
  }
  // Greetings and small talk: introduce what the assistant can do instead of offering a ticket.
  if (!out.length && isSmallTalk(q)) {
    const thanks = /thank|thanks|ধন্যবাদ/.test(q);
    out.push(bn
      ? `${thanks ? 'আপনাকেও ধন্যবাদ!' : 'হ্যালো! আমি আলোকদারের সহকারী।'} আমি এসব নিয়ে সাহায্য করতে পারি:\n`
        + '• আপনার আবেদনের অবস্থা ও সাক্ষাৎকার\n• বৃত্তির টাকা ও কিস্তির তারিখ\n• ডকুমেন্ট আপলোড, বাতিল ও অমিল ঠিক করা\n'
        + '• যোগ্যতা, র‍্যাঙ্কিং ও নবায়নের নিয়ম\n\nনিচের কোনো প্রশ্ন বেছে নিন, অথবা নিজের ভাষায় জিজ্ঞেস করুন।'
      : `${thanks ? "You're welcome!" : "Hi! I'm Alokdaar's assistant."} I can help with:\n`
        + '• the status of your applications and interviews\n• stipend payments and installment dates\n'
        + '• uploading documents, rejections and fixing mismatches\n• eligibility, ranking and renewal rules\n\n'
        + 'Pick a question below or ask in your own words.');
  }

  if (!out.length) {
    suggest = true;
    out.push(bn
      ? 'এটা আমি আপনার অ্যাকাউন্ট বা কোনো খোলা প্রোগ্রামের সাথে মেলাতে পারিনি। অন্যভাবে জিজ্ঞেস করুন, অথবা টিকেট খুলুন — হেল্প ডেস্কের একজন দায়িত্ব নেবেন।'
      : 'I could not match that to your account or an open programme. Try rephrasing, or create a ticket and a person from the help desk will take over.');
  }
  return { reply: out.join('\n\n'), suggest, usedArticle, listedPrograms: out.length > 0 && !usedArticle && asksForPrograms };
}

const SMALL_TALK = /^(hi+|hello+|hey+|hiya|yo|salam|assalamu ?alaikum|as-?salamu alaikum|good (morning|afternoon|evening|night)|thanks?|thank you|thx|ok(ay)?|help|who are you|what can you do|how are you|হ্যালো|হাই|সালাম|আসসালামু আলাইকুম|ধন্যবাদ|শুভ সকাল|কেমন আছেন|সাহায্য|তুমি কে|আপনি কে)(?![\p{L}\p{M}\p{N}])/u; // \b is ASCII-only, so it fails on Bangla
/** A greeting, thanks or "what can you do" with no real question after it. */
export function isSmallTalk(q) {
  const t = q.trim().replace(/[!.?,।\s]+$/u, '');
  return SMALL_TALK.test(t) && t.split(/\s+/).length <= 5;
}

/** Help articles for a question; never lets a broken bundle break the chat. */
function findArticles(message, locale, role) {
  try {
    return searchKnowledge(knowledge(), message, { lang: locale, role, k: 3 });
  } catch (e) {
    console.error('[assistant] knowledge bundle unavailable:', e.message);
    return [];
  }
}

const sourceOf = (a) => ({ id: a.id, title: a.title, description: a.description, excerpt: a.text, stale: a.stale });

/**
 * Assistant chat (FR-AI-01), retrieval-augmented from two places:
 *  - the user's live records (programmes, documents, applications, payments);
 *  - the help knowledge bundle (OKF v0.2 markdown in server/knowledge, BM25).
 * Gemini writes the answer from those facts when configured; otherwise the
 * deterministic dev answer is used. Returns the cited help articles as
 * `sources`, programme cards only when relevant, and a suggest_ticket flag
 * ("answer before ticket creation", ARCHITECTURE §5.8).
 */
export async function chat(user, { message, history = [], locale = 'en' }) {
  const [ctx, articles] = await Promise.all([
    retrieve(user, message),
    Promise.resolve(findArticles(message, locale, user.role)),
  ]);
  const fallback = devAnswer(message, ctx, locale, articles);
  let reply = fallback.reply;
  let suggest = fallback.suggest;
  let provider = 'dev';
  let sources = fallback.usedArticle ? [sourceOf(fallback.usedArticle)] : [];
  let showPrograms = ctx.programsMatched || fallback.listedPrograms;

  if (gemini.isConfigured()) {
    try {
      const help = articles.length
        ? articles.map((a, i) => `[${i + 1}] ${a.title}\n${a.text}`).join('\n\n')
        : '(none matched)';
      const sys =
        `You are the Alokdaar scholarship platform assistant for Bangladesh students. ` +
        `Answer in ${locale === 'bn' ? 'Bangla' : 'English'}, briefly and concretely, amounts in ৳. ` +
        `Use ONLY the facts below. For questions about the user's own account use their records; ` +
        `for how-to and rules questions use the help articles and cite them like [1]. ` +
        `Never invent rules, dates or amounts that are not below. ` +
        `If the user only greets or thanks you, reply warmly in one or two lines and say what you can help with. ` +
        `If the facts do not answer the question, say so and suggest creating a ticket.\n\n` +
        `HELP ARTICLES:\n${help}\n\n` +
        `OPEN PROGRAMMES: ${JSON.stringify(ctx.programs)}\n` +
        `USER'S DOCUMENTS: ${JSON.stringify(ctx.documents)}\nAPPLICATIONS: ${JSON.stringify(ctx.applications)}\n` +
        `PAYMENT SCHEDULE: ${JSON.stringify(ctx.payments)}`;
      const convo = history.slice(-6).map((m) => `${m.role}: ${m.content}`).join('\n');
      reply = await gemini.generate(`${convo}\nuser: ${message}`, { system: sys });
      suggest = /ticket|টিকেট/i.test(reply);
      provider = 'gemini';
      // Keep only the articles the answer actually cites; programme cards only when it names one.
      const cited = new Set([...reply.matchAll(/\[(\d)\]/g)].map((m) => Number(m[1]) - 1));
      sources = articles.filter((_, i) => cited.has(i)).map(sourceOf);
      showPrograms = ctx.programs.some((p) => reply.includes(p.title));
    } catch {
      /* keep the deterministic answer */
    }
  }
  return {
    reply,
    provider,
    programs: showPrograms ? ctx.programs : [],
    sources,
    suggest_ticket: suggest,
  };
}

// ---- reviewer summary + originality flag (FR-AI-04, H2-7 → N1-3) ----

const TEMPLATE_PHRASES = [
  'since my childhood i have always dreamt',
  'i come from a humble family background',
  'education is the backbone of a nation',
  'i promise to serve my country',
  'poverty is the main obstacle in my life',
];

function devSummary(statement) {
  const sentences = statement.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter((s) => s.length > 15);
  const summary = sentences.slice(0, 3).map((s) => `• ${s.trim()}`);
  const text = statement.toLowerCase();
  const hits = TEMPLATE_PHRASES.filter((p) => text.includes(p));
  const words = statement.split(/\s+/).length;
  const uniq = new Set(statement.toLowerCase().split(/\s+/)).size;
  const repetition = words > 40 ? 1 - uniq / words : 0;
  const score = Math.min(95, hits.length * 35 + Math.round(repetition * 60));
  return {
    summary,
    originality: {
      flagged: score >= 35,
      confidence: score,
      note: hits.length
        ? `Matches ${hits.length} phrase(s) common in coaching-centre templates.`
        : 'No template phrases matched.',
      advisory: 'Advisory only — never reject on this signal alone (RULES).',
    },
  };
}

/**
 * Background pre-generation on submit, so the provider's applicant detail
 * (N1-3) shows the panel without anyone clicking. Never throws.
 */
export function generateSummaryInBackground(applicationId) {
  reviewerSummary({ role: 'system' }, applicationId).catch((e) => {
    if (e.code !== 'NO_STATEMENT') console.error(`[assistant] summary for #${applicationId} failed:`, e.message);
  });
}

/** Summarise a personal statement ≤3 lines + originality flag; cached on the row. */
export async function reviewerSummary(actor, applicationId, { refresh = false } = {}) {
  const { rows } = await query(
    `SELECT a.id, a.statement, a.ai_summary, p.provider_id
     FROM applications a JOIN programs p ON p.id = a.program_id
     WHERE a.id = $1`,
    [applicationId],
  );
  const app = rows[0];
  if (!app) throw err('Application not found', 'NOT_FOUND', 404);
  if (actor.role === 'provider' && Number(app.provider_id) !== actor.id) {
    throw err('Not your programme', 'FORBIDDEN', 403);
  }
  if (!app.statement || app.statement.trim().length < 30) {
    throw err('No personal statement to summarise', 'NO_STATEMENT', 409);
  }
  if (app.ai_summary && !refresh) return { ...app.ai_summary, cached: true };

  let result;
  let provider = 'dev';
  if (gemini.isConfigured()) {
    try {
      const text = await gemini.generate(
        `Summarise this scholarship personal statement in at most 3 bullet lines, then on a new line rate ` +
        `TEMPLATE_LIKELIHOOD 0-100 (how likely it is copied from a generic template) with one short reason.\n\n${app.statement}`,
      );
      const conf = Number(text.match(/TEMPLATE_LIKELIHOOD\s*:?\s*(\d{1,3})/i)?.[1] ?? 0);
      result = {
        summary: text.split('\n').filter((l) => l.trim().startsWith('•') || l.trim().startsWith('-')).slice(0, 3),
        originality: {
          flagged: conf >= 50,
          confidence: conf,
          note: text.split(/TEMPLATE_LIKELIHOOD[^\n]*/i)[1]?.trim() || '',
          advisory: 'Advisory only — never reject on this signal alone (RULES).',
        },
      };
      provider = 'gemini';
    } catch {
      result = devSummary(app.statement);
    }
  } else {
    result = devSummary(app.statement);
  }

  const payload = { ...result, provider, generated_at: new Date().toISOString() };
  await query(`UPDATE applications SET ai_summary = $2 WHERE id = $1`, [applicationId, JSON.stringify(payload)]);
  return { ...payload, cached: false };
}
