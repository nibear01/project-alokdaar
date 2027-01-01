/**
 * OWNER: Common (My profile)
 * API:   GET/PUT /api/me/provider-profile
 * PURPOSE: The provider's organisation card on My profile and its edit dialog.
 *          Saved directly (no approval), unlike student eligibility fields.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { Button, Card, Field, Input, Select, Textarea } from '../components/ui.jsx';
import { Banner, SkeletonRows, useToast } from '../components/Feedback.jsx';
import Dialog from '../components/Dialog.jsx';
import Icon from '../components/Icon.jsx';
import { DISTRICTS, districtLabel } from '../lib/districts.js';






// ============================================================================
// FIELDS
// ============================================================================
export const ORG_TYPES = ['ngo', 'trust', 'university', 'company', 'government', 'individual'];
const FIELDS = ['name', 'phone', 'org_type', 'registration_no', 'district', 'address', 'website', 'contact_name', 'about'];






// ============================================================================
// ORGANISATION CARD
// ============================================================================
function Row({ label, children }) {


  // What is shown on the screen.
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium">{children || <span className="font-normal text-muted">{'—'}</span>}</dd>
    </div>
  );
}




export function OrgCard({ profile, loading, onEdit }) {
  const { t, i18n } = useTranslation();
  const p = profile || {};


  // What is shown on the screen: card "Organisation".
  return (
    <Card className="p-6 lg:col-span-2">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-semibold"><Icon name="layers" className="h-4 w-4 text-leaf" />{t('profile.org.title')}</h2>
        <Button size="sm" variant="outline" disabled={loading} onClick={onEdit}><Icon name="sliders" className="h-3.5 w-3.5" /> {t('profile.org.edit')}</Button>
      </div>

      {/* One of these is shown: still loading → the real content. */}
      {loading ? <SkeletonRows rows={4} /> : (
        <div className="grid gap-x-8 lg:grid-cols-2">
          <dl className="divide-y divide-line">
            <Row label={t('profile.org.type')}>{p.org_type && t(`profile.org.types.${p.org_type}`)}</Row>
            <Row label={t('profile.org.registration')}>{p.registration_no}</Row>
            <Row label={t('profile.org.contact')}>{p.contact_name}</Row>
          </dl>
          <dl className="divide-y divide-line">
            <Row label={t('profile.org.location')}>{[p.address, p.district && districtLabel(p.district, i18n.language)].filter(Boolean).join(', ')}</Row>
            <Row label={t('profile.org.website')}>
              {p.website && <a href={p.website} target="_blank" rel="noreferrer" className="text-leaf hover:underline">{p.website.replace(/^https?:\/\//, '')}</a>}
            </Row>
          </dl>
          {p.about && <p className="mt-3 rounded-xl bg-cream px-4 py-3 text-sm lg:col-span-2">{p.about}</p>}
        </div>
      )}
    </Card>
  );
}






// ============================================================================
// EDIT FORM
// CODE SEGMENT 208 - a new organisation field: add it to FIELDS, add an input below, then the server file
//          profiles/providerProfile.js and a migration.
// ============================================================================
export function EditOrgDialog({ open, onClose, profile, onSaved }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  // Remembered while the page is open (changing one redraws it): form, busy, failure.
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);


  // Runs when the page opens and when open, profile changes.
  useEffect(() => {
    if (!open) return;
    setForm(Object.fromEntries(FIELDS.map((f) => [f, profile?.[f] || ''])));
    setFailure(null);
  }, [open, profile]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));


  // Sends PUT /api/me/provider-profile to the server.
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFailure(null);

    try {
      await api('/me/provider-profile', { method: 'PUT', body: Object.fromEntries(FIELDS.map((f) => [f, form[f].trim()])) });
      toast(t('profile.org.saved'));
      onSaved();
      onClose();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };


  const about = (form.about || '').trim().length;



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Dialog open={open} onClose={onClose} size="lg" icon="layers" title={t('profile.org.editTitle')}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
          <Button type="submit" form="org-edit" loading={busy}>{t('actions.save')}</Button>
        </>
      )}>



      {/* CODE SEGMENT 209 - (form) Form. Fields: "Organisation name", "Phone", "Type", "Registration no.", "District",
          "Address", …. Sending it runs submit(). */}
      {/* Also copy from this page: submit, failure, form, set, about. */}
      <form id="org-edit" onSubmit={submit} className="space-y-4">
        {failure && <Banner title={failure.message}>{failure.details && Object.values(failure.details).flat().join(' ')}</Banner>}

        {/* Fields: "Organisation name", "Phone", "Type", "Registration no.", "District", "Address", …. */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('profile.org.name')} htmlFor="o-name"><Input id="o-name" required minLength={2} value={form.name || ''} onChange={set('name')} /></Field>
          <Field label={t('profile.field.phone')} htmlFor="o-phone"><Input id="o-phone" type="tel" value={form.phone || ''} onChange={set('phone')} /></Field>

          {/* Field "Type". */}
          <Field label={t('profile.org.type')} htmlFor="o-type">
            <Select id="o-type" value={form.org_type || ''} onChange={set('org_type')}>
              <option value="">—</option>
              {ORG_TYPES.map((o) => <option key={o} value={o}>{t(`profile.org.types.${o}`)}</option>)}
            </Select>
          </Field>

          {/* Field "Registration no.". */}
          <Field label={t('profile.org.registration')} htmlFor="o-reg" hint={t('profile.org.registrationHint')}>
            <Input id="o-reg" value={form.registration_no || ''} onChange={set('registration_no')} />
          </Field>

          {/* Field "District". */}
          <Field label={t('profile.field.district')} htmlFor="o-dist">
            <Select id="o-dist" value={form.district || ''} onChange={set('district')}>
              <option value="">—</option>
              {DISTRICTS.map((d) => <option key={d.name} value={d.name}>{districtLabel(d.name, i18n.language)}</option>)}
            </Select>
          </Field>

          {/* Field "Address". */}
          <Field label={t('profile.org.address')} htmlFor="o-addr"><Input id="o-addr" value={form.address || ''} onChange={set('address')} /></Field>
          <Field label={t('profile.org.website')} htmlFor="o-web"><Input id="o-web" placeholder="example.org" value={form.website || ''} onChange={set('website')} /></Field>
          <Field label={t('profile.org.contact')} htmlFor="o-contact"><Input id="o-contact" value={form.contact_name || ''} onChange={set('contact_name')} /></Field>
        </div>
        <Field label={t('profile.org.about')} htmlFor="o-about"
          hint={about < 40 ? t('profile.org.aboutHint', { n: 40 - about }) : null}>
          <Textarea id="o-about" rows={3} maxLength={1000} value={form.about || ''} onChange={set('about')} />
        </Field>
      </form>
      {/* END OF COPY (form) */}
    </Dialog>
  );
}
