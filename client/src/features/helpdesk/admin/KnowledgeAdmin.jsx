/**
 * FEATURE: ⑥ AI Assistant & Help Desk — admin help articles
 * ROUTE: /admin/knowledge
 * API:   GET/POST /api/admin/knowledge, PUT/DELETE /api/admin/knowledge/:id
 * PURPOSE: Admins write the assistant's help articles here instead of adding
 *          markdown files to server/knowledge. Published articles are searched
 *          by the assistant alongside the built-in ones within a minute.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../common/api/client.js';
import { useApi } from '../../../common/api/useApi.js';
import Dialog from '../../../common/components/Dialog.jsx';
import HoldButton from '../../../common/components/HoldButton.jsx';
import { EmptyState, ErrorState, SkeletonRows, useToast } from '../../../common/components/Feedback.jsx';
import { Button, Card, Chip, Field, Input, PageHeader, Pill, Select, Textarea } from '../../../common/components/ui.jsx';
import { formatDateTime } from '../../../common/lib/format.js';

const LANGS = ['en', 'bn'];
const AUDIENCES = ['student', 'provider', 'donor'];
const EMPTY = { lang: 'en', title: '', description: '', tags: '', audience: [], body: '', published: true };

export default function KnowledgeAdmin() {
  const { t } = useTranslation();
  const toast = useToast();
  const [lang, setLang] = useState('');
  const { data, error, loading, reload } = useApi('/admin/knowledge', { lang });
  const [form, setForm] = useState(null); // { id?, ...fields } while the editor is open
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const items = data?.items || [];

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const toggleAudience = (a) => setForm((f) => ({ ...f, audience: f.audience.includes(a) ? f.audience.filter((x) => x !== a) : [...f.audience, a] }));
  const valid = form && form.title.trim().length >= 3 && form.body.trim().length >= 20;

  const save = async () => {
    setBusy(true);
    try {
      const body = {
        lang: form.lang,
        title: form.title.trim(),
        description: form.description.trim(),
        tags: form.tags.split(',').map((x) => x.trim()).filter(Boolean),
        audience: form.audience,
        body: form.body,
        published: form.published,
      };
      await api(form.id ? `/admin/knowledge/${form.id}` : '/admin/knowledge', { method: form.id ? 'PUT' : 'POST', body });
      toast(t('helpdesk:kb.saved'));
      setForm(null);
      reload();
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api(`/admin/knowledge/${deleting.id}`, { method: 'DELETE' });
      toast(t('helpdesk:kb.deleted'));
      setDeleting(null);
      reload();
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title={t('helpdesk:kb.title')} subtitle={t('helpdesk:kb.subtitle')}
        actions={<Button onClick={() => setForm(EMPTY)}>{t('helpdesk:kb.new')}</Button>} />

      <div className="mb-4 flex flex-wrap gap-2">
        <Chip active={!lang} onClick={() => setLang('')}>{t('helpdesk:tickets.all')}</Chip>
        {LANGS.map((l) => <Chip key={l} active={lang === l} onClick={() => setLang(l)}>{t(`helpdesk:kb.lang.${l}`)}</Chip>)}
      </div>

      {error && <ErrorState error={error} onRetry={reload} />}
      {!error && loading && <SkeletonRows rows={4} />}
      {!error && !loading && items.length === 0 && (
        <EmptyState icon="book" title={t('helpdesk:kb.emptyTitle')} body={t('helpdesk:kb.emptyBody')}
          action={<Button onClick={() => setForm(EMPTY)}>{t('helpdesk:kb.new')}</Button>} />
      )}

      {!error && !loading && items.length > 0 && (
        <Card as="ul" className="divide-y divide-line">
          {items.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
              <div className="min-w-0 flex-1 basis-64">
                <p className="font-semibold [overflow-wrap:anywhere]">{a.title}</p>
                {a.description && <p className="mt-0.5 text-sm text-muted [overflow-wrap:anywhere]">{a.description}</p>}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  <Pill>{t(`helpdesk:kb.lang.${a.lang}`)}</Pill>
                  {a.published ? <Pill tone="good">{t('helpdesk:kb.published')}</Pill> : <Pill tone="warn">{t('helpdesk:kb.hidden')}</Pill>}
                  <span>{a.audience.length ? a.audience.map((x) => t(`helpdesk:kb.audience.${x}`)).join(', ') : t('helpdesk:kb.everyone')}</span>
                  <span>· {t('helpdesk:kb.updated', { date: formatDateTime(a.updated_at) })}</span>
                </div>
              </div>
              <div className="flex gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setForm({ ...a, tags: a.tags.join(', ') })}>{t('helpdesk:kb.edit')}</Button>
                <Button size="sm" variant="danger-outline" onClick={() => setDeleting(a)}>{t('helpdesk:kb.delete')}</Button>
              </div>
            </li>
          ))}
        </Card>
      )}

      <Dialog open={Boolean(form)} onClose={() => setForm(null)} size="lg" icon="book"
        title={form?.id ? t('helpdesk:kb.editTitle') : t('helpdesk:kb.new')}
        footer={<>
          <Button variant="outline" onClick={() => setForm(null)}>{t('actions.cancel')}</Button>
          <Button onClick={save} loading={busy} disabled={!valid}>{t('helpdesk:kb.save')}</Button>
        </>}>
        {form && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('helpdesk:kb.f.lang')} htmlFor="kb-lang">
                <Select id="kb-lang" value={form.lang} onChange={set('lang')}>
                  {LANGS.map((l) => <option key={l} value={l}>{t(`helpdesk:kb.lang.${l}`)}</option>)}
                </Select>
              </Field>
              <Field label={t('helpdesk:kb.f.audience')} hint={t('helpdesk:kb.f.audienceHint')}>
                <div className="flex flex-wrap gap-2">
                  {AUDIENCES.map((a) => <Chip key={a} active={form.audience.includes(a)} onClick={() => toggleAudience(a)}>{t(`helpdesk:kb.audience.${a}`)}</Chip>)}
                </div>
              </Field>
            </div>
            <Field label={t('helpdesk:kb.f.title')} htmlFor="kb-title">
              <Input id="kb-title" value={form.title} onChange={set('title')} maxLength={200} />
            </Field>
            <Field label={t('helpdesk:kb.f.description')} hint={t('helpdesk:kb.f.descriptionHint')} htmlFor="kb-desc">
              <Input id="kb-desc" value={form.description} onChange={set('description')} maxLength={300} />
            </Field>
            <Field label={t('helpdesk:kb.f.tags')} hint={t('helpdesk:kb.f.tagsHint')} htmlFor="kb-tags">
              <Input id="kb-tags" value={form.tags} onChange={set('tags')} />
            </Field>
            <Field label={t('helpdesk:kb.f.body')} hint={t('helpdesk:kb.f.bodyHint')} htmlFor="kb-body">
              <Textarea id="kb-body" value={form.body} onChange={set('body')} maxLength={20000} className="min-h-[220px] font-mono text-xs" />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.published} onChange={set('published')} className="h-4 w-4 accent-forest" />
              {t('helpdesk:kb.f.published')}
            </label>
          </div>
        )}
      </Dialog>

      <Dialog open={Boolean(deleting)} onClose={() => setDeleting(null)} icon="alert" tone="bad" size="sm"
        title={t('helpdesk:kb.deleteTitle')}
        footer={<>
          <Button variant="outline" onClick={() => setDeleting(null)}>{t('actions.cancel')}</Button>
          <HoldButton onConfirm={remove} loading={busy} label={t('helpdesk:kb.delete')} />
        </>}>
        <p>{t('helpdesk:kb.deleteBody', { title: deleting?.title })}</p>
      </Dialog>
    </>
  );
}
