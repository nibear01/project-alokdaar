/**
 * FEATURE: ⑥ AI Assistant & Help Desk — admin help articles
 * ROUTE: /admin/knowledge
 * API:   GET/POST /api/admin/knowledge, GET /api/admin/knowledge/test,
 *        PUT/DELETE /api/admin/knowledge/:id
 * PURPOSE: Rich admin editor for the assistant's help articles: search & filter,
 *          summary stats, quick publish/hide switch, duplicate-to-translate,
 *          tag chips, markdown toolbar, starter templates, safe live preview,
 *          validation checklist, and an inline assistant-match tester.
 */
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../common/api/client.js';
import { useApi } from '../../../common/api/useApi.js';
import Dialog from '../../../common/components/Dialog.jsx';
import HoldButton from '../../../common/components/HoldButton.jsx';
import Icon from '../../../common/components/Icon.jsx';
import SegmentedControl from '../../../common/components/SegmentedControl.jsx';
import Switch from '../../../common/components/Switch.jsx';
import { Banner, EmptyState, ErrorState, SkeletonRows, errorText, useToast } from '../../../common/components/Feedback.jsx';
import { Button, Card, Chip, Field, Input, PageHeader, Pill, SearchInput, Select, StatCard, Textarea, cx } from '../../../common/components/ui.jsx';
import { formatDateTime, formatNumber } from '../../../common/lib/format.js';






// ============================================================================
// SETTINGS AND TEMPLATES
// ============================================================================
const LANGS = ['en', 'bn'];
const AUDIENCES = ['student', 'provider', 'donor'];
const MAX_TAGS = 20;
const EMPTY = { lang: 'en', title: '', description: '', tags: [], audience: [], body: '', published: true };




const TEMPLATES = {
  faq: {
    en: 'Give a clear 1–2 sentence direct answer here so the assistant can quote it immediately.\n\n## Details\nAdd extra context, deadlines, or amounts here.\n\n## Common questions\n- Question one? Short answer.\n- Question two? Short answer.\n',
    bn: 'এখানে ১–২ লাইনে সরাসরি উত্তর লিখুন যাতে সহকারী সঙ্গে সঙ্গে তা দেখাতে পারে।\n\n## বিস্তারিত\nসময়সীমা, পরিমাণ বা অতিরিক্ত তথ্য এখানে লিখুন।\n\n## সাধারণ প্রশ্ন\n- প্রথম প্রশ্ন? সংক্ষিপ্ত উত্তর।\n- দ্বিতীয় প্রশ্ন? সংক্ষিপ্ত উত্তর।\n',
  },
  guide: {
    en: 'Short summary explaining what this process accomplishes and who should follow it.\n\n## Steps\n1. Open the relevant page from your sidebar.\n2. Fill in the required fields and upload proof if asked.\n3. Confirm and submit — you will receive a notification.\n\n## Need help?\nIf something goes wrong, open a help desk ticket with a screenshot.\n',
    bn: 'এই প্রক্রিয়ায় কী হয় এবং কাদের জন্য এটি প্রযোজ্য তার সংক্ষিপ্ত বিবরণ।\n\n## ধাপসমূহ\n1. সাইডবার থেকে সংশ্লিষ্ট পেজটি খুলুন।\n2. প্রয়োজনীয় তথ্য পূরণ করুন এবং চাইলে প্রমাণ আপলোড করুন।\n3. নিশ্চিত করে জমা দিন — আপনি একটি বিজ্ঞপ্তি পাবেন।\n\n## সাহায্য লাগলে\nকোনো সমস্যা হলে স্ক্রিনশটসহ হেল্প ডেস্কে টিকেট খুলুন।\n',
  },
  policy: {
    en: 'State the core rule clearly in one or two sentences.\n\n## Who qualifies\n- Criterion one\n- Criterion two\n\n## Exceptions\nNote any special cases, review steps, or contact details.\n',
    bn: 'মূল নিয়মটি এক বা দুই লাইনে স্পষ্টভাবে লিখুন।\n\n## কারা যোগ্য\n- প্রথম শর্ত\n- দ্বিতীয় শর্ত\n\n## ব্যতিক্রম\nবিশেষ কোনো শর্ত, যাচাই প্রক্রিয়া বা যোগাযোগের তথ্য লিখুন।\n',
  },
};






// ============================================================================
// HELPERS FOR THE FORM
// ============================================================================
// Turns the form into text, so "did anything change?" is a simple comparison.
// Turns the form into one text, so "has anything changed?" is a simple comparison.
function serializeForm(f) {
  if (!f) return '';

  return JSON.stringify({
    lang: f.lang,
    title: f.title,
    description: f.description,
    tags: f.tags,
    audience: [...f.audience].sort(),
    body: f.body,
    published: f.published,
  });
}




// Counts headings and words, for the quality hints next to the editor.
function analyzeBody(body) {
  const text = String(body || '');
  const lines = text.split(/\r?\n/);
  const headingCount = lines.filter((l) => /^#{1,3}\s+\S/.test(l.trim())).length;

  const nonHeadingText = lines
    .filter((l) => !/^#{1,3}\s+/.test(l.trim()))
    .join(' ')
    .trim();

  const words = nonHeadingText ? nonHeadingText.split(/\s+/).filter(Boolean).length : 0;
  return { headingCount, hasBodyText: nonHeadingText.length > 0, words };
}






// ============================================================================
// PREVIEW OF THE ARTICLE
// ============================================================================
/** Safe inline markdown renderer (no dangerouslySetInnerHTML). */
// Shows **bold**, `code` and [links](https://…) inside one line of text.
function renderInline(line, keyPrefix) {
  const parts = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let last = 0;
  let m;
  let idx = 0;

  while ((m = re.exec(line)) !== null) {
    if (m.index > last) parts.push(line.slice(last, m.index));
    const tok = m[0];

    if (tok.startsWith('**')) {
      parts.push(<strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-forest">{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith('`')) {
      parts.push(<code key={`${keyPrefix}-c-${idx}`} className="rounded bg-cream px-1.5 py-0.5 font-mono text-xs">{tok.slice(1, -1)}</code>);
    } else {
      const lm = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(tok);

      if (lm) {
        parts.push(
          <a key={`${keyPrefix}-a-${idx}`} href={lm[2]} target="_blank" rel="noreferrer" className="text-leaf underline hover:text-forest">
            {lm[1]}
          </a>,
        );
      } else {
        parts.push(tok);
      }
    }

    last = m.index + tok.length;
    idx += 1;
  }

  if (last < line.length) parts.push(line.slice(last));
  return parts;
}




function SafeMarkdownPreview({ body, t }) {
  const trimmed = String(body || '').trim();
  if (!trimmed) {
    return <p className="py-10 text-center text-sm text-muted">{t('helpdesk:kb.editor.previewEmpty')}</p>;
  }
  const lines = trimmed.split(/\r?\n/);
  const blocks = [];
  let listBuf = null;
  let firstParagraphSeen = false;


  // A list has ended: turn the collected lines into one <ul> or <ol>.
  const flushList = (key) => {
    if (!listBuf) return;
    const Tag = listBuf.ordered ? 'ol' : 'ul';

    blocks.push(
      <Tag key={key} className={cx('space-y-1 pl-5 text-sm leading-relaxed text-forest/90', listBuf.ordered ? 'list-decimal' : 'list-disc')}>
        {/* One list item for every item in `listBuf.items`. */}
        {listBuf.items.map((it, i) => <li key={i}>{renderInline(it, `${key}-${i}`)}</li>)}
      </Tag>,
    );

    listBuf = null;
  };


  // Go through the text line by line: empty line, heading, bullet, numbered item, or paragraph.
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) { flushList(`l-${i}`); return; }

    if (/^#{1,3}\s+/.test(line)) {
      flushList(`l-${i}`);
      const level = line.match(/^#+/)[0].length;
      const content = line.replace(/^#+\s+/, '');

      blocks.push(
        <h3 key={`h-${i}`} className={cx('font-semibold text-forest', level === 1 ? 'mt-4 text-lg' : 'mt-3 text-base')}>
          {renderInline(content, `h-${i}`)}
        </h3>,
      );

      return;
    }

    const ul = /^[-*•]\s+(.*)$/.exec(line);

    if (ul) {
      if (!listBuf || listBuf.ordered) { flushList(`l-${i}`); listBuf = { ordered: false, items: [] }; }
      listBuf.items.push(ul[1]);
      return;
    }

    const ol = /^\d+[.)]\s+(.*)$/.exec(line);

    if (ol) {
      if (!listBuf || !listBuf.ordered) { flushList(`l-${i}`); listBuf = { ordered: true, items: [] }; }
      listBuf.items.push(ol[1]);
      return;
    }

    flushList(`l-${i}`);
    const isLead = !firstParagraphSeen;
    firstParagraphSeen = true;

    blocks.push(
      <div key={`p-${i}`} className={cx(isLead && 'rounded-xl border border-leaf/25 bg-sage-soft/45 p-3')}>
        {isLead && <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-leaf">{t('helpdesk:kb.editor.previewFirstPara')}</p>}
        <p className="text-sm leading-relaxed text-forest/90">{renderInline(line, `p-${i}`)}</p>
      </div>,
    );
  });

  flushList('l-end');

  return <div className="space-y-2.5">{blocks}</div>;
}






// ============================================================================
// TEST A QUESTION
// ============================================================================
function MatchTester({ t, onEditArticle }) {
  // Remembered while the page is open (changing one redraws it): open, q, lang, role, busy, err, res.
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [lang, setLang] = useState('en');
  const [role, setRole] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [res, setRes] = useState(null);


  // Sends GET /api/admin/knowledge/test to the server.
  const runTest = async (e) => {
    e.preventDefault();
    const cleaned = q.trim();
    if (cleaned.length < 2) return;
    setBusy(true);
    setErr(null);

    try {
      const data = await api('/admin/knowledge/test', {
        query: { q: cleaned, lang, role: role || undefined },
      });
      setRes(data);
    } catch (error) {
      setErr(error);
    } finally {
      setBusy(false);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Card className="mb-5 overflow-hidden">
      {/* Button "Test assistant matching". */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-cream/60"
      >
        {/* The part that shows "Test assistant matching". */}
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-soft text-amber-ink">
            <Icon name="sparkles" className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-forest">{t('helpdesk:kb.tester.title')}</p>
            <p className="text-xs text-muted">{t('helpdesk:kb.tester.subtitle')}</p>
          </div>
        </div>
        <Icon name="chevronDown" className={cx('h-4 w-4 text-muted transition-transform', open && 'rotate-180')} />
      </button>

      {/* The part that shows "All audiences". Only if `open`. */}
      {open && (
        <div className="border-t border-line bg-cream/30 px-5 py-4">



          {/* CODE SEGMENT 257 - (form) Form. Sending it runs runTest(). */}
          {/* Also copy from this page: runTest, q, setQ, lang, setLang, role, setRole, busy. */}
          <form onSubmit={runTest} className="flex flex-wrap items-center gap-2">
            <Input
              className="min-w-[220px] flex-1"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('helpdesk:kb.tester.placeholder')}
              aria-label={t('helpdesk:kb.tester.placeholder')}
            />

            {/* Dropdown "Language": its value is kept in `lang`. */}
            <Select className="w-auto" value={lang} onChange={(e) => setLang(e.target.value)} aria-label={t('helpdesk:kb.f.lang')}>
              {LANGS.map((l) => <option key={l} value={l}>{t(`helpdesk:kb.lang.${l}`)}</option>)}
            </Select>
            <Select className="w-auto" value={role} onChange={(e) => setRole(e.target.value)} aria-label={t('helpdesk:kb.f.audience')}>
              <option value="">{t('helpdesk:kb.allAudiences')}</option>

              {/* One option for every item in `AUDIENCES`. */}
              {AUDIENCES.map((a) => <option key={a} value={a}>{t(`helpdesk:kb.audience.${a}`)}</option>)}
            </Select>
            <Button type="submit" loading={busy} disabled={q.trim().length < 2}>
              <Icon name="search" className="h-4 w-4" /> {t('helpdesk:kb.tester.run')}
            </Button>
          </form>
          {/* END OF COPY (form) */}

          {/* Message box. Only if `err`. */}
          {err && <Banner className="mt-3">{errorText(err, t)}</Banner>}

          {res && (
            <div className="mt-4">
              {/* Two versions: the first if `res.results.length === 0`, otherwise the second. */}
              {res.results.length === 0 ? (
                <p className="rounded-xl border border-dashed border-control/50 bg-surface px-4 py-4 text-center text-sm text-muted">
                  {t('helpdesk:kb.tester.empty')}
                </p>
              ) : (
                <ul className="space-y-2">
                  {/* One list item for every item in `res.results`. */}
                  {res.results.map((hit) => (
                    <li key={hit.id} className="rounded-xl border border-line bg-surface p-3.5">
                      {/* The part that shows "Admin article" / "Built-in". */}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Pill tone={hit.source === 'admin' ? 'good' : 'neutral'}>
                              {hit.source === 'admin' ? t('helpdesk:kb.tester.sourceAdmin') : t('helpdesk:kb.tester.sourceBuiltin')}
                            </Pill>
                            <Pill>{t('helpdesk:kb.tester.score', { score: formatNumber(hit.score, 2) })}</Pill>
                          </div>
                          <p className="mt-1.5 text-sm font-semibold text-forest">{hit.title}</p>
                        </div>

                        {/* Button "Edit article": runs onEditArticle(). Only if `hit.source === 'admin' &&
                            hit.article_id`. */}
                        {hit.source === 'admin' && hit.article_id && (
                          <Button size="sm" variant="outline" onClick={() => onEditArticle(hit.article_id)}>
                            {t('helpdesk:kb.tester.openMatch')}
                          </Button>
                        )}
                      </div>
                      {hit.excerpt && <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">{hit.excerpt}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}






// ============================================================================
// THE PAGE: LIST AND FILTERS
// ============================================================================
export default function KnowledgeAdmin() {
  const { t } = useTranslation();
  const toast = useToast();
  // Remembered while the page is open (changing one redraws it): lang, statusFilter, audienceFilter, search.
  const [lang, setLang] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all | published | hidden
  const [audienceFilter, setAudienceFilter] = useState('');
  const [search, setSearch] = useState('');

  // Load the data from the server: GET /api/admin/knowledge
  const { data, error, loading, reload, setData } = useApi('/admin/knowledge');
  // Remembered while the page is open (changing one redraws it): form, initialSnap, editorTab, tagInput, saveErr,
  // togglingId, deleting, busy.
  const [form, setForm] = useState(null);
  const [initialSnap, setInitialSnap] = useState('');
  const [editorTab, setEditorTab] = useState('write');
  const [tagInput, setTagInput] = useState('');
  const [saveErr, setSaveErr] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef(null);

  const allItems = data?.items || [];

  // Calculated again only when allItems changes.
  const stats = useMemo(() => {
    const published = allItems.filter((a) => a.published).length;
    const enCount = allItems.filter((a) => a.lang === 'en').length;
    const bnCount = allItems.filter((a) => a.lang === 'bn').length;
    return { total: allItems.length, published, hidden: allItems.length - published, enCount, bnCount };
  }, [allItems]);

  // Calculated again only when allItems, lang, statusFilter, audienceFilter, search changes.
  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();

    return allItems.filter((a) => {
      if (lang && a.lang !== lang) return false;
      if (statusFilter === 'published' && !a.published) return false;
      if (statusFilter === 'hidden' && a.published) return false;
      if (audienceFilter && !a.audience?.includes(audienceFilter)) return false;
      if (!needle) return true;
      return [a.title, a.description, (a.tags || []).join(' '), a.body]
        .some((field) => String(field || '').toLowerCase().includes(needle));
    });
  }, [allItems, lang, statusFilter, audienceFilter, search]);



  // ==========================================================================
  // OPEN THE EDITOR
  // ==========================================================================
  // Opens the editor with an article (or an empty one) and remembers how it looked at the start.
  const openEditor = (nextForm) => {
    const normalized = {
      ...EMPTY,
      ...nextForm,
      tags: Array.isArray(nextForm.tags) ? [...nextForm.tags] : [],
      audience: Array.isArray(nextForm.audience) ? [...nextForm.audience] : [],
    };

    setForm(normalized);
    setInitialSnap(serializeForm(normalized));
    setEditorTab('write');
    setTagInput('');
    setSaveErr(null);
  };


  // Copies an article into the other language, as an unpublished draft.
  const openDuplicate = (article) => {
    const oppositeLang = article.lang === 'en' ? 'bn' : 'en';

    openEditor({
      lang: oppositeLang,
      title: `${article.title} (${t('helpdesk:kb.duplicateSuffix')})`,
      description: article.description || '',
      tags: [...(article.tags || [])],
      audience: [...(article.audience || [])],
      body: article.body || '',
      published: false,
    });
  };



  // ==========================================================================
  // CHANGE THE FORM
  // ==========================================================================
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const toggleAudience = (a) => setForm((f) => ({ ...f, audience: f.audience.includes(a) ? f.audience.filter((x) => x !== a) : [...f.audience, a] }));



  // CODE SEGMENT 258 - an input that makes tags from words separated by commas.
  const addTags = (raw) => {
    const incoming = String(raw || '')
      .split(',')
      .map((s) => s.trim().slice(0, 40))
      .filter(Boolean);

    if (!incoming.length) return;

    setForm((f) => {
      const seen = new Set(f.tags.map((x) => x.toLowerCase()));
      const next = [...f.tags];

      // Do this for every tg in `incoming`.
      for (const tg of incoming) {
        if (next.length >= MAX_TAGS) break;

        if (!seen.has(tg.toLowerCase())) {
          seen.add(tg.toLowerCase());
          next.push(tg);
        }
      }

      return { ...f, tags: next };
    });

    setTagInput('');
  };


  const removeTag = (tg) => setForm((f) => ({ ...f, tags: f.tags.filter((x) => x !== tg) }));


  const insertAtCursor = (snippet) => {
    // Puts the text where the cursor is, then moves the cursor behind it.
    const el = bodyRef.current;

    if (!el) {
      setForm((f) => ({ ...f, body: `${f.body}${f.body ? '\n' : ''}${snippet}` }));
      return;
    }

    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    const before = form.body.slice(0, start);
    const after = form.body.slice(end);
    const next = `${before}${snippet}${after}`;
    setForm((f) => ({ ...f, body: next }));

    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };



  // ==========================================================================
  // CHECK THE FORM BEFORE SAVING
  // ==========================================================================
  const bodyMeta = useMemo(() => analyzeBody(form?.body), [form?.body]);
  const titleOk = Boolean(form && form.title.trim().length >= 3);
  const bodyLenOk = Boolean(form && form.body.trim().length >= 20);
  const bodyTextOk = bodyMeta.hasBodyText;
  const valid = titleOk && bodyLenOk && bodyTextOk;
  const isDirty = Boolean(form && serializeForm(form) !== initialSnap);



  // ==========================================================================
  // SAVE, PUBLISH, DELETE
  // CODE SEGMENT 259 - one function for add and edit: POST when there is no id, PUT when there is one.
  // ==========================================================================
  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setSaveErr(null);

    try {
      // Only these fields are sent. An article with an id is changed; without an id it is new.
      const payload = {
        lang: form.lang,
        title: form.title.trim(),
        description: form.description.trim(),
        tags: form.tags,
        audience: form.audience,
        body: form.body,
        published: form.published,
      };

      await api(form.id ? `/admin/knowledge/${form.id}` : '/admin/knowledge', { method: form.id ? 'PUT' : 'POST', body: payload });
      toast(t('helpdesk:kb.saved'));
      setForm(null);
      reload();
    } catch (e) {
      setSaveErr(e);
    } finally {
      setBusy(false);
    }
  };



  // CODE SEGMENT 260 - a show / hide switch in a list.
  const togglePublished = async (article, nextVal) => {
    setTogglingId(article.id);
    const prevItems = allItems;
    setData((d) => d && ({ ...d, items: d.items.map((x) => (x.id === article.id ? { ...x, published: nextVal } : x)) }));

    // Try it; if the server refuses, show the message.
    try {
      await api(`/admin/knowledge/${article.id}`, {
        method: 'PUT',
        body: {
          lang: article.lang,
          title: article.title,
          description: article.description || '',
          tags: article.tags || [],
          audience: article.audience || [],
          body: article.body,
          published: nextVal,
        },
      });

      toast(t('helpdesk:kb.saved'));
    } catch (e) {
      setData((d) => d && ({ ...d, items: prevItems }));
      toast(errorText(e, t), 'bad');
    } finally {
      setTogglingId(null);
    }
  };


  // Sends DELETE /api/admin/knowledge/{id} to the server, then loads the list again.
  const remove = async () => {
    setBusy(true);

    try {
      await api(`/admin/knowledge/${deleting.id}`, { method: 'DELETE' });
      toast(t('helpdesk:kb.deleted'));
      setDeleting(null);
      reload();
    } catch (e) {
      toast(errorText(e, t), 'bad');
    } finally {
      setBusy(false);
    }
  };


  const hasFilters = Boolean(lang || statusFilter !== 'all' || audienceFilter || search.trim());
  const clearFilters = () => { setLang(''); setStatusFilter('all'); setAudienceFilter(''); setSearch(''); };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "Help articles", with the button "New article" beside it. */}
      <PageHeader
        title={t('helpdesk:kb.title')}
        subtitle={t('helpdesk:kb.subtitle')}
        actions={
          <Button onClick={() => openEditor(EMPTY)}>
            <Icon name="plus" className="h-4 w-4" /> {t('helpdesk:kb.new')}
          </Button>
        }
      />

      {/* Quick stats */}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Number card "Total articles". */}
        <StatCard
          label={t('helpdesk:kb.stats.total')}
          value={loading ? '—' : formatNumber(stats.total)}
          hint={loading ? '' : t('helpdesk:kb.stats.byLang', { en: formatNumber(stats.enCount), bn: formatNumber(stats.bnCount) })}
          icon="book"
        />

        {/* Number card "Published". */}
        <StatCard
          label={t('helpdesk:kb.stats.published')}
          value={loading ? '—' : formatNumber(stats.published)}
          icon="checkCheck"
          iconTone="good"
        />

        {/* Number card "Hidden drafts". */}
        <StatCard
          label={t('helpdesk:kb.stats.hidden')}
          value={loading ? '—' : formatNumber(stats.hidden)}
          icon="eyeOff"
          iconTone={stats.hidden > 0 ? 'warn' : 'info'}
        />

        {/* Number card "বাংলা". */}
        <StatCard
          label={t('helpdesk:kb.lang.bn')}
          value={loading ? '—' : formatNumber(stats.bnCount)}
          hint={loading ? '' : `${formatNumber(stats.enCount)} ${t('helpdesk:kb.lang.en')}`}
          icon="sparkles"
          iconTone="info"
        />
      </div>

      {/* Inline assistant search tester */}
      <MatchTester
        t={t}
        onEditArticle={(articleId) => {
          const found = allItems.find((x) => Number(x.id) === Number(articleId));
          if (found) openEditor(found);
        }}
      />

      {/* Search & filter bar */}
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <div className="w-full sm:max-w-xs">
          {/* Search box. */}
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('helpdesk:kb.searchPlaceholder')}
            aria-label={t('helpdesk:kb.searchPlaceholder')}
          />
        </div>

        {/* Tabs. */}
        <SegmentedControl
          mode="radio"
          value={lang || 'all'}
          onChange={(v) => setLang(v === 'all' ? '' : v)}
          ariaLabel={t('helpdesk:kb.f.lang')}
          options={[
            { value: 'all', label: t('helpdesk:tickets.all') },
            ...LANGS.map((l) => ({ value: l, label: t(`helpdesk:kb.lang.${l}`) })),
          ]}
        />

        {/* Dropdown "All statuses": its value is kept in `statusFilter`. */}
        <Select
          className="w-auto min-h-[36px] rounded-full py-1.5 text-xs"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label={t('helpdesk:kb.statusAll')}
        >
          <option value="all">{t('helpdesk:kb.statusAll')}</option>
          <option value="published">{t('helpdesk:kb.published')}</option>
          <option value="hidden">{t('helpdesk:kb.hidden')}</option>
        </Select>

        {/* Dropdown "All audiences": its value is kept in `audienceFilter`. */}
        <Select
          className="w-auto min-h-[36px] rounded-full py-1.5 text-xs"
          value={audienceFilter}
          onChange={(e) => setAudienceFilter(e.target.value)}
          aria-label={t('helpdesk:kb.allAudiences')}
        >
          <option value="">{t('helpdesk:kb.allAudiences')}</option>

          {/* One option for every item in `AUDIENCES`. */}
          {AUDIENCES.map((a) => <option key={a} value={a}>{t(`helpdesk:kb.audience.${a}`)}</option>)}
        </Select>
        {hasFilters && (
          <Chip onClick={clearFilters}>{t('actions.clearAll')} <Icon name="x" className="h-3 w-3" /></Chip>
        )}
      </div>

      {/* Loading failed: show the error and a "try again" button. */}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={4} />}

      {/* Nothing to show: "No articles yet". */}
      {!error && !loading && allItems.length === 0 && (
        <EmptyState
          icon="book"
          title={t('helpdesk:kb.emptyTitle')}
          body={t('helpdesk:kb.emptyBody')}
          action={<Button onClick={() => openEditor(EMPTY)}>{t('helpdesk:kb.new')}</Button>}
        />
      )}

      {/* Nothing to show: "No articles match these filters". */}
      {!error && !loading && allItems.length > 0 && filtered.length === 0 && (
        <EmptyState
          icon="search"
          title={t('helpdesk:kb.emptyFilterTitle')}
          body={t('helpdesk:kb.emptyFilterBody')}
          action={<Button variant="outline" onClick={clearFilters}>{t('actions.clearAll')}</Button>}
        />
      )}

      {/* One list item for every item in `filtered`. */}
      {!error && !loading && filtered.length > 0 && (
        <Card as="ul" className="divide-y divide-line">
          {filtered.map((a) => {
            const meta = analyzeBody(a.body);
            const shownTags = (a.tags || []).slice(0, 4);
            const extraTags = Math.max(0, (a.tags || []).length - shownTags.length);


            // What is shown on the screen.
            return (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-cream/40">
                {/* The part that shows "Published" / "Hidden". */}
                <div className="min-w-0 flex-1 basis-72">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-forest [overflow-wrap:anywhere]">{a.title}</p>
                    <Pill>{t(`helpdesk:kb.lang.${a.lang}`)}</Pill>
                    <Pill tone={a.published ? 'good' : 'warn'}>
                      {/* Two versions: the first if `a.published`, otherwise the second. */}
                      {a.published ? t('helpdesk:kb.published') : t('helpdesk:kb.hidden')}
                    </Pill>
                  </div>
                  {a.description && <p className="mt-1 text-sm text-muted [overflow-wrap:anywhere]">{a.description}</p>}

                  {/* The part that shows "Everyone". */}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                    <span>{a.audience?.length ? a.audience.map((x) => t(`helpdesk:kb.audience.${x}`)).join(', ') : t('helpdesk:kb.everyone')}</span>
                    <span aria-hidden>·</span>
                    <span>{t('helpdesk:kb.sections', { count: meta.headingCount, n: formatNumber(meta.headingCount) })}</span>
                    <span aria-hidden>·</span>
                    <span>{t('helpdesk:kb.words', { count: meta.words, n: formatNumber(meta.words) })}</span>
                    <span aria-hidden>·</span>
                    <span>{t('helpdesk:kb.updated', { date: formatDateTime(a.updated_at) })}</span>
                  </div>

                  {/* One block for every item in `shownTags`. Only if `shownTags.length > 0`. */}
                  {shownTags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {shownTags.map((tg) => (
                        <span key={tg} className="rounded-full border border-line bg-cream px-2 py-0.5 text-xs text-muted">
                          #{tg}
                        </span>
                      ))}
                      {extraTags > 0 && (
                        <span className="rounded-full px-1.5 py-0.5 text-xs text-muted">
                          {t('helpdesk:kb.moreTags', { n: formatNumber(extraTags) })}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Buttons: "Duplicate", "Edit", "Delete". */}
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <div className="mr-1 flex items-center gap-2">
                    {/* Switch (its own component). */}
                    <Switch
                      checked={Boolean(a.published)}
                      disabled={togglingId === a.id}
                      onChange={(next) => togglePublished(a, next)}
                      label={a.published ? t('helpdesk:kb.published') : t('helpdesk:kb.hidden')}
                    />
                  </div>

                  {/* Button "Duplicate": runs openDuplicate(). */}
                  <Button size="sm" variant="outline" onClick={() => openDuplicate(a)} title={t('helpdesk:kb.duplicate')}>
                    <Icon name="copy" className="h-3.5 w-3.5" /> {t('helpdesk:kb.duplicate')}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => openEditor(a)}>{t('helpdesk:kb.edit')}</Button>
                  <Button size="sm" variant="danger-outline" onClick={() => setDeleting(a)}>{t('helpdesk:kb.delete')}</Button>
                </div>
              </li>
            );
          })}
        </Card>
      )}

      {/* Spacious Write / Preview Editor */}
      <Dialog
        open={Boolean(form)}
        onClose={() => setForm(null)}
        dirty={isDirty}
        dismissible={!isDirty}
        size="xl"
        icon="book"
        title={form?.id ? t('helpdesk:kb.editTitle') : t('helpdesk:kb.new')}
        footer={
          <>
            <Button variant="outline" onClick={() => setForm(null)}>{t('actions.cancel')}</Button>
            <Button onClick={save} loading={busy} disabled={!valid}>{t('helpdesk:kb.save')}</Button>
          </>
        }
      >
        {/* Fields: "Language", "Who it's for", "Title", "One-line summary", "Keywords". Only if `form`. */}
        {form && (
          <div className="space-y-4">
            {saveErr && <Banner title={errorText(saveErr, t)} />}

            {/* Fields: "Language", "Who it's for". */}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('helpdesk:kb.f.lang')} htmlFor="kb-lang">
                <Select id="kb-lang" value={form.lang} onChange={set('lang')}>
                  {LANGS.map((l) => <option key={l} value={l}>{t(`helpdesk:kb.lang.${l}`)}</option>)}
                </Select>
              </Field>

              {/* Field "Who it's for". */}
              <Field label={t('helpdesk:kb.f.audience')} hint={t('helpdesk:kb.f.audienceHint')}>
                <div className="flex flex-wrap gap-2">
                  {AUDIENCES.map((a) => (
                    <Chip key={a} active={form.audience.includes(a)} onClick={() => toggleAudience(a)}>
                      {t(`helpdesk:kb.audience.${a}`)}
                    </Chip>
                  ))}
                </div>
              </Field>
            </div>

            {/* Field "Title". */}
            <Field label={t('helpdesk:kb.f.title')} htmlFor="kb-title">
              <Input id="kb-title" value={form.title} onChange={set('title')} maxLength={200} />
            </Field>

            <Field label={t('helpdesk:kb.f.description')} hint={t('helpdesk:kb.f.descriptionHint')} htmlFor="kb-desc">
              <Input id="kb-desc" value={form.description} onChange={set('description')} maxLength={300} />
            </Field>

            {/* Tag chips input */}
            <Field
              label={t('helpdesk:kb.f.tags')}
              hint={`${t('helpdesk:kb.f.tagsHint')} · ${t('helpdesk:kb.editor.tagCount', { n: formatNumber(form.tags.length), max: formatNumber(MAX_TAGS) })}`}
              htmlFor="kb-tag-input"
            >
              <div className="rounded-xl border border-control bg-surface p-2 focus-within:border-leaf focus-within:ring-2 focus-within:ring-leaf/25">
                {/* One block for every item in `form.tags`. Only if `form.tags.length > 0`. */}
                {form.tags.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {/* One block for every item in `form.tags`. */}
                    {form.tags.map((tg) => (
                      <span key={tg} className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-2.5 py-0.5 text-xs font-medium text-forest">
                        #{tg}

                        <button
                          type="button"
                          onClick={() => removeTag(tg)}
                          aria-label={`${t('actions.close')} ${tg}`}
                          className="rounded-full p-0.5 text-muted hover:text-danger"
                        >
                          <Icon name="x" className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    id="kb-tag-input"
                    type="text"
                    value={tagInput}
                    disabled={form.tags.length >= MAX_TAGS}
                    placeholder={t('helpdesk:kb.editor.tagPlaceholder')}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        addTags(tagInput);
                      } else if (e.key === 'Backspace' && !tagInput && form.tags.length > 0) {
                        removeTag(form.tags[form.tags.length - 1]);
                      }
                    }}
                    className="min-w-0 flex-1 bg-transparent px-1 py-1 text-base placeholder:text-muted focus:outline-none sm:text-sm"
                  />

                  {/* Button "Add": runs addTags(). */}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!tagInput.trim() || form.tags.length >= MAX_TAGS}
                    onClick={() => addTags(tagInput)}
                  >
                    {t('helpdesk:kb.editor.tagAdd')}
                  </Button>
                </div>
              </div>
            </Field>

            {/* Starter templates on new empty article */}
            {!form.id && !form.body.trim() && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-control/50 bg-cream/40 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-muted">{t('helpdesk:kb.editor.templates')}:</span>
                <Button size="sm" variant="outline" onClick={() => setForm((f) => ({ ...f, body: TEMPLATES.faq[f.lang] }))}>
                  {t('helpdesk:kb.editor.tplFaq')}
                </Button>

                {/* Button "Step-by-step guide". */}
                <Button size="sm" variant="outline" onClick={() => setForm((f) => ({ ...f, body: TEMPLATES.guide[f.lang] }))}>
                  {t('helpdesk:kb.editor.tplGuide')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setForm((f) => ({ ...f, body: TEMPLATES.policy[f.lang] }))}>
                  {t('helpdesk:kb.editor.tplPolicy')}
                </Button>
              </div>
            )}

            {/* Write / Preview + Toolbar */}
            <div>
              {/* The part that shows "Article". */}
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="kb-body" className="text-sm font-medium text-forest">{t('helpdesk:kb.f.body')}</label>

                {/* Tabs: the chosen one is kept in `editorTab`. */}
                <SegmentedControl
                  mode="tabs"
                  value={editorTab}
                  onChange={setEditorTab}
                  ariaLabel={t('helpdesk:kb.f.body')}
                  options={[
                    { value: 'write', label: t('helpdesk:kb.editor.write') },
                    { value: 'preview', label: t('helpdesk:kb.editor.preview') },
                  ]}
                />
              </div>

              {/* Two versions: the first if `editorTab === 'write'`, otherwise the second. */}
              {editorTab === 'write' ? (
                <>
                  {/* The same button repeated for each item of the list below. */}
                  <div className="flex flex-wrap gap-1 rounded-t-xl border border-b-0 border-control bg-cream/60 px-2 py-1.5">
                    {[
                      [t('helpdesk:kb.editor.toolbarHeading'), '\n## Heading\n'],
                      [t('helpdesk:kb.editor.toolbarBold'), '**text**'],
                      [t('helpdesk:kb.editor.toolbarBullet'), '\n- Item'],
                      [t('helpdesk:kb.editor.toolbarNumber'), '\n1. Step'],
                      [t('helpdesk:kb.editor.toolbarLink'), '[Label](https://example.com)'],
                    ].map(([lbl, snip]) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => insertAtCursor(snip)}
                        className="rounded-lg px-2.5 py-1 text-xs font-medium text-forest hover:bg-surface"
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  {/* Textarea (its own component). */}
                  <Textarea
                    ref={bodyRef}
                    id="kb-body"
                    value={form.body}
                    onChange={set('body')}
                    maxLength={20000}
                    className="min-h-[260px] rounded-t-none font-mono text-sm leading-relaxed"
                  />
                </>
              ) : (
                <div className="min-h-[260px] rounded-xl border border-line bg-surface p-4">
                  <SafeMarkdownPreview body={form.body} t={t} />
                </div>
              )}

              {/* The part that shows "Markdown. The first paragraph is the short…". */}
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>{t('helpdesk:kb.f.bodyHint')}</span>
                <span className="tabular-nums">
                  {t('helpdesk:kb.editor.charCount', { n: formatNumber(form.body.length), max: formatNumber(20000) })}
                </span>
              </div>
            </div>

            {/* Live validation & quality checklist */}
            <div className="flex flex-wrap gap-2 rounded-xl bg-cream/60 p-3 text-xs">
              {/* The same block repeated for each item of this list. */}
              {[
                [titleOk, t('helpdesk:kb.editor.checkTitle')],
                [bodyLenOk, t('helpdesk:kb.editor.checkBody')],
                [bodyTextOk, t('helpdesk:kb.editor.checkText')],
                [form.description.trim().length > 0, t('helpdesk:kb.editor.checkSummary')],
              ].map(([ok, lbl]) => (
                <span key={lbl} className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium', ok ? 'bg-sage-soft text-leaf' : 'bg-surface text-muted')}>
                  <Icon name={ok ? 'check' : 'minus'} className="h-3 w-3" /> {lbl}
                </span>
              ))}
              <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-0.5 font-medium text-forest">
                {t('helpdesk:kb.editor.checkSections', { n: formatNumber(bodyMeta.headingCount) })}
              </span>
            </div>

            {/* Publish toggle */}
            <div className="flex items-start justify-between gap-4 rounded-xl border border-line bg-surface px-4 py-3">
              <div>
                <p className="text-sm font-medium text-forest">{t('helpdesk:kb.f.published')}</p>
                <p className="text-xs text-muted">{t('helpdesk:kb.editor.publishedHint')}</p>
              </div>

              {/* Switch (its own component). */}
              <Switch
                checked={form.published}
                onChange={(next) => setForm((f) => ({ ...f, published: next }))}
                label={t('helpdesk:kb.f.published')}
              />
            </div>
          </div>
        )}
      </Dialog>



      {/* CODE SEGMENT 261 - (pop-up) Pop-up window: "Delete this article?". Open when `Boolean(deleting` is true. Buttons:
          "Cancel". */}
      {/* Also copy from this page: deleting, setDeleting, remove, busy. */}
      <Dialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        icon="alert"
        tone="bad"
        size="sm"
        title={t('helpdesk:kb.deleteTitle')}
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleting(null)}>{t('actions.cancel')}</Button>
            <HoldButton onConfirm={remove} loading={busy} label={t('helpdesk:kb.delete')} />
          </>
        }
      >
        <p>{t('helpdesk:kb.deleteBody', { title: deleting?.title })}</p>
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </>
  );
}
