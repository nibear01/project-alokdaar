/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Role home pages inside the app shell (Figma C2 "Welcome back" /
 *          "Admin workspace"). Stat cards only — each links into the member
 *          feature that owns the details. Uses Promise.allSettled so one failing
 *          endpoint never blanks the whole dashboard.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { Link } from 'react-router-dom';
import { Card, IconBadge, PageHeader, StatCard } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { Skeleton } from '../components/Feedback.jsx';
import { daysUntil, displayName, formatNumber, formatTaka, formatTakaShort } from '../lib/format.js';

function useAll(paths) {
  const [state, setState] = useState({ loading: true, results: [] });
  const key = paths.join('|');
  useEffect(() => {
    let alive = true;
    Promise.allSettled(paths.map((p) => api(p))).then((results) => {
      if (alive) setState({ loading: false, results: results.map((r) => (r.status === 'fulfilled' ? r.value : null)) });
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

function StatGrid({ loading, children }) {
  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}
      </div>
    );
  }
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;
}

function StudentDashboard({ name }) {
  const { t } = useTranslation();
  const { loading, results } = useAll(['/discovery/applications?limit=100', '/discovery/bookmarks', '/me/profile']);
  const [apps, bookmarks] = results;
  const items = (apps?.items || []).filter((a) => a.status !== 'draft');
  const shortlisted = items.filter((a) => a.status === 'shortlisted').length;
  const approved = items.filter((a) => a.status === 'approved');
  const aid = approved.reduce((sum, a) => sum + Number(a.amount_per_student || 0), 0);
  const upcoming = [...(bookmarks?.items || []), ...items]
    .filter((p) => p.deadline && daysUntil(p.deadline) >= 0)
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))[0];

  return (
    <>
      <PageHeader title={t('dashboard.welcome', { name: displayName(name).split(' ')[0] })} subtitle={t('dashboard.studentSub')} />
      <StatGrid loading={loading}>
        <StatCard label={t('dashboard.applications')} value={formatNumber(items.length)} hint={t('dashboard.shortlisted', { count: shortlisted })} hintTone="good" icon="clipboard" />
        <StatCard label={t('dashboard.bookmarks')} value={formatNumber(bookmarks?.items?.length || 0)} icon="bookmark" iconTone="warn" />
        <StatCard label={t('dashboard.aidReceived')} value={formatTaka(aid)} hint={t('dashboard.thisYear')} icon="wallet" iconTone="dark" />
        <StatCard
          label={t('dashboard.nextDeadline')}
          value={upcoming ? t('dashboard.days', { count: daysUntil(upcoming.deadline) }) : '—'}
          hint={upcoming?.title || upcoming?.program_title}
          hintTone="warn"
          icon="clock"
          iconTone="warn"
        />
      </StatGrid>
      <QuickLinks links={[
        ['/student/scholarships', 'nav.findScholarships', 'search'],
        ['/student/applications', 'nav.myApplications', 'clipboard'],
        ['/student/records', 'nav.myRecords', 'graduation'],
        ['/student/interviews', 'nav.interviews', 'video'],
        ['/student/vault', 'nav.documentVault', 'folder'],
        ['/donate', 'nav.donate', 'heart'],
      ]} />
    </>
  );
}

function ProviderDashboard({ name, admin }) {
  const { t } = useTranslation();
  const { loading, results } = useAll([admin ? '/programs?limit=100' : '/programs?mine=true&limit=100', '/providers/donations?limit=1', '/impact/public']);
  const [programs, donations, impact] = results;
  const list = programs?.programs || programs?.items || [];
  const open = list.filter((p) => p.status === 'open');
  const seatsLeft = open.reduce((s, p) => s + Number(p.seats_available ?? p.seats ?? 0), 0);

  return (
    <>
      <PageHeader
        title={admin ? t('nav.overview') : t('dashboard.welcome', { name: displayName(name) })}
        subtitle={admin ? t('dashboard.adminSub') : t('dashboard.providerSub')}
      />
      <StatGrid loading={loading}>
        <StatCard label={t('dashboard.programmes')} value={formatNumber(list.length)} hint={t('dashboard.openProgrammes', { count: open.length })} hintTone="good" icon="layers" />
        <StatCard label={t('dashboard.seatsLeft')} value={formatNumber(seatsLeft)} icon="users" iconTone="info" />
        <StatCard label={t('dashboard.fundRaised')} value={formatTakaShort(donations?.summary?.total_raised || 0)} icon="handHeart" iconTone="dark" />
        <StatCard label={t('landing.studentsSupported')} value={formatNumber(impact?.summary?.students_supported || 0)} hint={`${formatNumber(impact?.summary?.unfunded_eligible || 0)} unfunded eligible`} hintTone="warn" icon="graduation" iconTone="warn" />
      </StatGrid>
      <QuickLinks links={admin ? [
        ['/admin/documents', 'nav.documentVerification', 'fileCheck'],
        ['/admin/helpdesk', 'nav.helpDesk', 'lifebuoy'],
        ['/admin/programmes', 'nav.programmes', 'layers'],
        ['/admin/impact', 'nav.impactMap', 'map'],
        ['/admin/donations', 'nav.donations', 'handHeart'],
        ['/admin/dropout', 'nav.dropoutRisk', 'trendingDown'],
      ] : [
        ['/provider/programmes', 'nav.programmes', 'layers'],
        ['/provider/review', 'nav.reviewQueue', 'list'],
        ['/provider/interviews', 'nav.interviews', 'video'],
        ['/provider/donations', 'nav.donations', 'handHeart'],
        ['/provider/impact', 'nav.impactMap', 'map'],
        ['/provider/dropout', 'nav.dropoutRisk', 'trendingDown'],
      ]} />
    </>
  );
}

function QuickLinks({ links }) {
  const { t } = useTranslation();
  return (
    <Card className="mt-6 p-6">
      <h2 className="text-lg font-semibold">{t('dashboard.quickLinks')}</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {links.map(([to, key, icon]) => (
          <Link key={to} to={to} className="group flex items-center gap-3 rounded-xl border border-line bg-cream/40 p-3 transition-all hover:-translate-y-0.5 hover:border-leaf/40 hover:bg-sage-soft/60 hover:shadow-sm">
            <IconBadge name={icon} size="sm" tone="good" className="transition-colors group-hover:bg-forest group-hover:text-amber" />
            <span className="flex-1 text-sm font-medium">{t(key)}</span>
            <Icon name="chevronRight" className="h-4 w-4 text-muted transition-transform group-hover:translate-x-0.5" />
          </Link>
        ))}
      </div>
    </Card>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  if (user.role === 'student') return <StudentDashboard name={user.name} />;
  return <ProviderDashboard name={user.name} admin={user.role === 'admin'} />;
}
