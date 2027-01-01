/**
 * OWNER: Common (shared by all members)
 * ROUTES: /student/profile, /provider/profile, /admin/profile
 * API:    GET /api/auth/me (via AuthContext), GET /api/auth/sessions,
 *         GET /api/me/profile (students only), POST /api/auth/logout-all
 * PURPOSE: One read-only place to see "who am I on Alokdaar": account details,
 *          (students) the profile used for eligibility, and signed-in devices.
 *          Editing stays where it already lives (My records, notification prefs).
 */
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, setAccessToken } from '../api/client.js';
import { useApi } from '../api/useApi.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { Button, Card, PageHeader, Pill } from '../components/ui.jsx';
import { SkeletonRows } from '../components/Feedback.jsx';
import Dialog from '../components/Dialog.jsx';
import Icon from '../components/Icon.jsx';
import { displayName, formatDate, formatDateTime, formatTaka, initials } from '../lib/format.js';
import { districtLabel } from '../lib/districts.js';
import { formatGrade } from '../lib/grades.js';
import { formatTerm } from '../lib/terms.js';
import { EditProfileDialog, RequestStatus } from './ProfileChange.jsx';
import { EditOrgDialog, OrgCard } from './ProviderOrg.jsx';
import ProfileCompletion, { completionItems, completionPercent } from '../components/ProfileCompletion.jsx';






// ============================================================================
// SMALL PIECES
// ============================================================================
function Row({ label, children }) {


  // What is shown on the screen.
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium">{children ?? '—'}</dd>
    </div>
  );
}




// CODE SEGMENT 201 - a titled box with an icon and a button.
function SectionCard({ icon, title, action, children }) {


  // What is shown on the screen.
  return (
    <Card className="p-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="flex items-center gap-2 text-base font-semibold"><Icon name={icon} className="h-4 w-4 text-leaf" />{title}</h2>
        {action}
      </div>
      <dl className="divide-y divide-line">{children}</dl>
    </Card>
  );
}




/** "Chrome on Windows" from a user-agent string; good enough for a device list. */
function deviceName(ua = '') {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome'
    : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : null;
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS'
    : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : null;
  return [browser, os].filter(Boolean).join(' · ') || null;
}






// ============================================================================
// MY PROFILE PAGE
// ============================================================================
// useApi(null) loads nothing. So `student ? '/me/profile' : null` loads only for students.
export default function Profile() {
  const { t, i18n } = useTranslation();
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const role = user?.role;
  const student = role === 'student';

  // Load the data from the server: GET /api/me/profile
  const sp = useApi(student ? '/me/profile' : null);

  // Load the data from the server: GET /api/me/profile/requests
  const requests = useApi(student ? '/me/profile/requests' : null);
  const [editing, setEditing] = useState(false);

  // Load the data from the server: GET /api/documents
  const docs = useApi(student ? '/documents' : null);
  const provider = role === 'provider';

  // Load the data from the server: GET /api/me/provider-profile
  const org = useApi(provider ? '/me/provider-profile' : null);
  const [editingOrg, setEditingOrg] = useState(false);
  const completion = student && sp.data && docs.data
    ? completionPercent(completionItems({ user, profile: sp.data.profile, docs: docs.data }))
    : provider && org.data ? completionPercent(completionItems({ role, user, profile: org.data.profile })) : null;


  // Completion checklist links here with ?edit=1 to open the edit dialog straight away.
  useEffect(() => {
    if (new URLSearchParams(location.search).get('edit') !== '1') return;

    if (provider && org.data) {
      setEditingOrg(true);
      navigate(location.pathname, { replace: true });
      return;
    }

    if (!student || !sp.data || requests.loading || requests.data?.pending) return;
    setEditing(true);
    navigate(location.pathname, { replace: true });
  }, [student, provider, org.data, sp.data, requests.loading, requests.data, location.search, location.pathname, navigate]);

  // Load the data from the server: GET /api/auth/sessions
  const sessions = useApi('/auth/sessions');


  // Name/phone may have changed since sign-in (an admin approved a request).
  useEffect(() => { refreshUser?.(); }, [refreshUser]);
  // Remembered while the page is open (changing one redraws it): confirm, busy.
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const p = sp.data?.profile;


  // Sends POST /api/auth/logout-all to the server, then loads the list again.
  const signOutEverywhere = async () => {
    setBusy(true);

    try {
      await api('/auth/logout-all', { method: 'POST' });
    } finally {
      setAccessToken(null);
      navigate('/login', { replace: true });
      window.location.reload();
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <>
      {/* Page title "My profile". */}
      <PageHeader title={t('profile.title')} subtitle={t('profile.subtitle')} />

      {/* Identity strip */}
      <Card className="mb-6 flex flex-wrap items-center gap-5 p-6">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-sage text-xl font-semibold text-forest">{initials(user?.name)}</span>

        <div className="min-w-0 flex-1 basis-40">
          <p className="text-xl font-semibold">{displayName(user?.name)}</p>
          <p className="truncate text-sm text-muted">{user?.email}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Pill tone="info">{t(`shell.role_${role}`)}</Pill>

            {/* Two versions: the first if `user.email_verified`, otherwise the second. */}
            {user?.email_verified
              ? <Pill tone="good" icon="check">{t('profile.verified')}</Pill>
              : <Pill tone="warn">{t('profile.unverified')}</Pill>}
            {completion === 100 && <Pill tone="good" icon="check">{t('profile.done.complete')}</Pill>}
          </div>
        </div>

        {/* Button "Edit details". Only if `student`. */}
        {student && (
          <Button variant="outline" disabled={!p || Boolean(requests.data?.pending)} onClick={() => setEditing(true)}
            title={requests.data?.pending ? t('profile.req.oneAtATime') : undefined}>
            <Icon name="sliders" className="h-4 w-4" /> {t('profile.req.edit')}
          </Button>
        )}
      </Card>

      {student && <RequestStatus data={requests.data} onChanged={() => { requests.reload(); sp.reload(); }} />}
      {student && sp.data && docs.data && (
        <ProfileCompletion className="mb-6" user={user} profile={sp.data.profile} docs={docs.data} />
      )}
      {provider && org.data && <ProfileCompletion className="mb-6" role="provider" user={user} profile={org.data.profile} />}

      {/* The part that shows "English". */}
      <div className="grid gap-6 lg:grid-cols-2">
        {provider && <OrgCard profile={org.data?.profile} loading={org.loading} onEdit={() => setEditingOrg(true)} />}

        {/* Block "Account". */}
        <SectionCard icon="user" title={t('profile.account')}>
          <Row label={t('profile.name')}>{displayName(user?.name)}</Row>
          <Row label={t('profile.email')}>{user?.email}</Row>
          <Row label={t('profile.phone')}>{user?.phone}</Row>
          <Row label={t('profile.language')}>{(user?.locale || i18n.language) === 'bn' ? 'বাংলা' : 'English'}</Row>
          <Row label={t('profile.memberSince')}>{user?.created_at && formatDate(user.created_at)}</Row>
        </SectionCard>

        {/* Block "Student details". Only if `student`. */}
        {student && (
          <SectionCard icon="graduation" title={t('profile.studentDetails')}>
            {/* One of these is shown: still loading → the real content. */}
            {sp.loading ? <SkeletonRows rows={5} /> : (
              <>
                <Row label={t('profile.field.date_of_birth')}>{p?.date_of_birth && formatDate(p.date_of_birth)}</Row>
                <Row label={t('profile.field.id_number')}>
                  {p?.id_number && `${p.id_number}${p.id_kind ? ` · ${t(`onboarding.details.${p.id_kind}`)}` : ''}`}
                </Row>
                <Row label={t('profile.field.father_name')}>{p?.father_name}</Row>
                <Row label={t('profile.field.mother_name')}>{p?.mother_name}</Row>
                <Row label={t('profile.district')}>{p?.district && [districtLabel(p.district, i18n.language), p.upazila].filter(Boolean).join(', ')}</Row>
                <Row label={t('profile.level')}>{p?.education_level && t(`discovery:level.${p.education_level}`)}</Row>
                <Row label={t('profile.institution')}>{p?.institution}</Row>
                <Row label={t('profile.latestResult')}>
                  {p?.academic && `${formatGrade(p.academic.cgpa, p.academic.grade_scale)} · ${formatTerm(p.academic.term)}`}
                </Row>
                <Row label={t('profile.household')}>
                  {p?.household && t('profile.householdValue', { income: formatTaka(p.household.monthly_income), size: p.household.family_size })}
                </Row>
              </>
            )}
          </SectionCard>
        )}

        {/* Block "Signed-in devices". */}
        <SectionCard icon="lock" title={t('profile.devices')}
          action={sessions.data?.sessions?.length > 1 && (
            <Button size="sm" variant="danger-outline" onClick={() => setConfirm(true)}>{t('profile.signOutAll')}</Button>
          )}>
          {/* One of these is shown: still loading → the real content. */}
          {sessions.loading ? <SkeletonRows rows={3} /> : (sessions.data?.sessions || []).map((s, i) => (
            <div key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium">{deviceName(s.user_agent) || t('profile.unknownDevice')}</span>
                <span className="text-xs text-muted">{t('profile.lastActive', { when: formatDateTime(s.last_used_at || s.created_at) })}</span>
              </span>
              {i === 0 && <Pill tone="good" dot>{t('profile.thisDevice')}</Pill>}
            </div>
          ))}
        </SectionCard>

        {/* Block "Notifications". */}
        <SectionCard icon="bell" title={t('profile.notifications')}>
          <p className="py-2 text-sm text-muted">{t('profile.notificationsBody')}</p>
          <div className="pt-2">
            <Button size="sm" variant="outline" to={`/${role}/notifications#preferences`}><Icon name="settings" className="h-4 w-4" /> {t('profile.manageNotifications')}</Button>
          </div>
        </SectionCard>
      </div>

      {/* Pop-up window. Open when `editing` is true. Only if `student`. */}
      {student && (
        <EditProfileDialog open={editing} onClose={() => setEditing(false)} profile={p}
          onSaved={() => { requests.reload(); sp.reload(); refreshUser?.(); }} />
      )}

      {/* Pop-up window. Open when `editingOrg` is true. Only if `provider`. */}
      {provider && (
        <EditOrgDialog open={editingOrg} onClose={() => setEditingOrg(false)} profile={org.data?.profile}
          onSaved={() => { org.reload(); refreshUser?.(); }} />
      )}



      {/* CODE SEGMENT 202 - (pop-up) Pop-up window: "Sign out of every device?". Open when `confirm` is true. Buttons:
          "Cancel", "Sign out everywhere". */}
      {/* Also copy from this page: confirm, setConfirm, busy, signOutEverywhere. */}
      <Dialog open={confirm} onClose={() => setConfirm(false)} icon="alert" tone="bad"
        title={t('profile.signOutAllTitle')}
        footer={(
          <>
            <Button variant="outline" onClick={() => setConfirm(false)}>{t('actions.cancel')}</Button>
            <Button variant="danger" loading={busy} onClick={signOutEverywhere}>{t('profile.signOutAll')}</Button>
          </>
        )}>
        {t('profile.signOutAllBody')}
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </>
  );
}
