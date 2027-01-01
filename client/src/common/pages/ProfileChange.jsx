/**
 * OWNER: Common (My profile)
 * API:   GET/POST /api/me/profile/requests, DELETE /api/me/profile/requests/:id
 * PURPOSE: Students edit their details from My profile. Empty fields are filled
 *          at once; anything already on file is sent to an admin for approval
 *          and only changes once approved (server: profiles/changeRequests.js).
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { Button, Field, Input, Select, Textarea } from '../components/ui.jsx';
import { Banner, useToast } from '../components/Feedback.jsx';
import Dialog from '../components/Dialog.jsx';
import { formatDate } from '../lib/format.js';
import { DISTRICTS, EDUCATION_LEVELS, districtLabel } from '../lib/districts.js';






// ============================================================================
// FIELDS THAT CAN BE CHANGED
// ============================================================================
export const FIELDS = [
  'name', 'phone', 'date_of_birth', 'father_name', 'mother_name', 'id_kind', 'id_number',
  'district', 'upazila', 'education_level', 'institution',
];




/** Human-readable value for a profile field. */
// Changes a stored value into the text the user reads (date, district name, level).
export function fieldValue(t, lang, field, value) {
  if (value == null || value === '') return '—';
  if (field === 'district') return districtLabel(value, lang);
  if (field === 'education_level') return t(`discovery:level.${value}`, { defaultValue: value });
  if (field === 'id_kind') return t(`onboarding.details.${value}`, { defaultValue: value });
  if (field === 'date_of_birth') return formatDate(value);
  return value;
}






// ============================================================================
// SHOW OLD AND NEW VALUES
// CODE SEGMENT 203 - a before / after list.
// ============================================================================
/** Old → new list used on the pending card and in the admin queue. */
export function ChangeList({ changes, previous, className }) {
  const { t, i18n } = useTranslation();


  // What is shown on the screen: one block for every item in `Object.keys(changes`.
  return (
    <dl className={className}>
      {/* One block for every item in `Object.keys(changes`. */}
      {Object.keys(changes).map((f) => (
        <div key={f} className="flex flex-wrap items-baseline gap-x-2 py-1 text-sm">
          <dt className="w-28 shrink-0 text-muted">{t(`profile.field.${f}`)}</dt>
          <dd className="min-w-0">
            <span className="text-muted line-through decoration-1">{fieldValue(t, i18n.language, f, previous?.[f])}</span>
            <span className="mx-1.5 text-muted">→</span>
            <span className="font-semibold">{fieldValue(t, i18n.language, f, changes[f])}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}






// ============================================================================
// STATUS OF MY REQUEST
// ============================================================================
/** Status of the latest request: pending card with Cancel, or the last decision. */
export function RequestStatus({ data, onChanged }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pending = data?.pending;
  const last = !pending && data?.requests?.find((r) => r.status === 'approved' || r.status === 'rejected');
  const recent = last && Date.now() - new Date(last.decided_at).getTime() < 14 * 864e5;


  // Sends DELETE /api/me/profile/requests/{id} to the server.
  const cancel = async () => {
    setBusy(true);

    try {
      await api(`/me/profile/requests/${pending.id}`, { method: 'DELETE' });
      toast(t('profile.req.cancelled'));
      onChanged();
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      setBusy(false);
    }
  };


  // A request is waiting for the admin: show what was asked and a cancel button.
  if (pending) {


    // What is shown on the screen.
    return (
      <Banner tone="warn" icon="clock" className="mb-6" title={t('profile.req.pendingTitle', { date: formatDate(pending.created_at) })}
        action={<Button size="sm" variant="outline" loading={busy} onClick={cancel}>{t('profile.req.cancel')}</Button>}>
        <p>{t('profile.req.pendingBody')}</p>
        <ChangeList changes={pending.changes} previous={pending.previous} className="mt-2" />
      </Banner>
    );
  }

  // The last request was accepted, or (below) refused with the reason.
  if (recent && last.status === 'approved') {
    return <Banner tone="good" icon="check" className="mb-6" title={t('profile.req.approvedTitle')}>{t('profile.req.approvedBody', { date: formatDate(last.decided_at) })}</Banner>;
  }

  if (recent && last.status === 'rejected') {


    // What is shown on the screen.
    return (
      <Banner tone="bad" icon="alert" className="mb-6" title={t('profile.req.rejectedTitle')}>
        {last.review_note && <p>“{last.review_note}”</p>}
        <p className="mt-1 text-xs">{t('profile.req.rejectedBody')}</p>
      </Banner>
    );
  }

  return null;
}






// ============================================================================
// EDIT FORM
// CODE SEGMENT 204 - an edit pop-up: fill the form when it opens, send only the fields that changed.
// ============================================================================
/** Edit dialog. `profile` = current values for every field. */
export function EditProfileDialog({ open, onClose, profile, onSaved }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  // Remembered while the page is open (changing one redraws it): form, reason, busy, failure.
  const [form, setForm] = useState({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);


  // Runs when the page opens and when open, profile changes.
  useEffect(() => {
    if (!open) return;
    setForm(Object.fromEntries(FIELDS.map((f) => [f, profile?.[f] || ''])));
    setReason('');
    setFailure(null);
  }, [open, profile]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));


  const normalizeField = (f, raw) => {
    const trimmed = (raw || '').trim();
    return f === 'id_number' ? trimmed.replace(/\s+/g, '') : trimmed;
  };


  const changed = FIELDS.filter((f) => normalizeField(f, form[f]) !== normalizeField(f, profile?.[f]));
  const needsReview = changed.filter((f) => profile?.[f]);


  // Sends POST /api/me/profile/requests to the server.
  const submit = async (e) => {
    e.preventDefault();
    if (!changed.length) { onClose(); return; }
    setBusy(true);
    setFailure(null);

    // Try it; if the server refuses, show the message.
    try {
      // Send only the fields that were really changed.
      const body = Object.fromEntries(changed.map((f) => {
        const val = normalizeField(f, form[f]);
        return [f, f === 'id_kind' && val === '' ? null : val];
      }));

      if (reason.trim()) body.reason = reason.trim();
      const res = await api('/me/profile/requests', { method: 'POST', body });
      toast(res.request ? t('profile.req.sent') : t('profile.req.saved'));
      onSaved();
      onClose();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };


  // One form field with its label and a hint. Used for every field below.
  const field = (f, control) => (
    <Field label={t(`profile.field.${f}`)} htmlFor={`pe-${f}`}
      hint={changed.includes(f) ? (profile?.[f] ? t('profile.req.willReview') : t('profile.req.willSave')) : null}>
      {control}
    </Field>
  );



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Dialog open={open} onClose={onClose} size="lg" icon="user" title={t('profile.req.editTitle')}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
          <Button type="submit" form="profile-edit" loading={busy} disabled={!changed.length}>
            {/* Two versions: the first if `needsReview.length`, otherwise the second. */}
            {needsReview.length ? t('profile.req.send') : t('actions.save')}
          </Button>
        </>
      )}>



      {/* CODE SEGMENT 205 - (form) Form. Fields: "Why the change? (optional)". Sending it runs submit(). */}
      {/* Also copy from this page: submit, failure, field, form, set, needsReview, reason, setReason. */}
      <form id="profile-edit" onSubmit={submit} className="space-y-4">
        <p className="text-sm text-muted">{t('profile.req.intro')}</p>

        {/* Message box. */}
        {failure && (
          <Banner title={failure.message}>
            {failure.details && typeof failure.details === 'object' && (
              <ul className="mt-1 list-disc pl-4 text-xs">
                {Object.entries(failure.details).flatMap(([k, msgs]) =>
                  (Array.isArray(msgs) ? msgs : [msgs]).filter(Boolean).map((m, i) => (
                    <li key={`${k}-${i}`}>
                      {/* Two versions: the first if `FIELDS.includes(k`, otherwise the second. */}
                      {FIELDS.includes(k) ? `${t(`profile.field.${k}`)}: ` : ''}{String(m)}
                    </li>
                  )),
                )}
              </ul>
            )}
          </Banner>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {field('name', <Input id="pe-name" value={form.name || ''} onChange={set('name')} required minLength={2} />)}
          {field('phone', <Input id="pe-phone" type="tel" value={form.phone || ''} onChange={set('phone')} />)}
          {field('date_of_birth', <Input id="pe-date_of_birth" type="date" max={new Date().toISOString().slice(0, 10)} value={form.date_of_birth || ''} onChange={set('date_of_birth')} />)}
          {field('id_kind', (
            <Select id="pe-id_kind" value={form.id_kind || ''} onChange={set('id_kind')}>
              <option value="">—</option>
              <option value="nid">{t('onboarding.details.nid')}</option>
              <option value="birth_certificate">{t('onboarding.details.birth_certificate')}</option>
            </Select>
          ))}
          {field('id_number', <Input id="pe-id_number" inputMode="numeric" value={form.id_number || ''} onChange={set('id_number')} />)}
          {field('father_name', <Input id="pe-father_name" value={form.father_name || ''} onChange={set('father_name')} />)}
          {field('mother_name', <Input id="pe-mother_name" value={form.mother_name || ''} onChange={set('mother_name')} />)}
          {field('district', (
            <Select id="pe-district" value={form.district || ''} onChange={set('district')}>
              <option value="">—</option>

              {/* One option for every item in `DISTRICTS`. */}
              {DISTRICTS.map((d) => <option key={d.name} value={d.name}>{districtLabel(d.name, i18n.language)}</option>)}
            </Select>
          ))}
          {field('upazila', <Input id="pe-upazila" value={form.upazila || ''} onChange={set('upazila')} />)}
          {field('education_level', (
            <Select id="pe-education_level" value={form.education_level || ''} onChange={set('education_level')}>
              <option value="">—</option>

              {/* One option for every item in `EDUCATION_LEVELS`. */}
              {EDUCATION_LEVELS.map((l) => <option key={l} value={l}>{t(`discovery:level.${l}`)}</option>)}
            </Select>
          ))}
          {field('institution', <Input id="pe-institution" value={form.institution || ''} onChange={set('institution')} />)}
        </div>

        {/* Field "Why the change? (optional)". Only if `needsReview.length > 0`. */}
        {needsReview.length > 0 && (
          <Field label={t('profile.req.reason')} htmlFor="pe-reason" hint={t('profile.req.reasonHint')}>
            <Textarea id="pe-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        )}
      </form>
      {/* END OF COPY (form) */}
    </Dialog>
  );
}
