/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Where a notification leads and which icon it shows, per role. Used by
 *          the header bell, the top-of-screen pop-ups and the Notification Center.
 *          Server kinds look like "application_approved:42" or "ticket_new:7"
 *          (the suffix is the related id, also used for de-duplication).
 */






// ============================================================================
// WHICH PAGE AND WHICH ICON BELONGS TO A NOTIFICATION
// ============================================================================
// "application_approved:42" is the kind plus an id. This takes the 42 out of it.
const idFrom = (kind, index = 1) => String(kind || '').split(':')[index] || null;




// CODE SEGMENT 182 - a new notification type: add one if-line for its role, so a click opens the right page.
export function notificationTarget(n, role = 'student') {
  const kind = String(n?.kind || '');
  const name = kind.split(':')[0];

  if (role === 'admin') {
    if (name.startsWith('ticket_')) return idFrom(kind) ? `/admin/helpdesk/${idFrom(kind)}` : '/admin/helpdesk';
    if (name.startsWith('profile_change')) return '/admin/profile-requests';
    if (name === 'document_review') return idFrom(kind) ? `/admin/documents/${idFrom(kind)}` : '/admin/documents';
    if (name.startsWith('program_')) return '/admin/programmes';
    if (name === 'donation_confirmed' && idFrom(kind)) return `/donate/receipt/${idFrom(kind)}`; // a gift the admin made
    if (name === 'donation_recurring_due' && idFrom(kind)) return `/donate/renew/${idFrom(kind)}`;
    if (name.startsWith('donation_')) return '/admin/donations';
    if (n.application_id) return `/admin/applicants/${n.application_id}`;
    return '/admin/notifications';
  }

  if (role === 'donor') {
    if (name === 'donation_recurring_due') return idFrom(kind) ? `/donate/renew/${idFrom(kind)}` : '/donor/donations';
    if (name === 'donation_confirmed') return idFrom(kind) ? `/donate/receipt/${idFrom(kind)}` : '/donor/donations';
    if (name.startsWith('donation_')) return '/donor/donations';
    return '/donor/notifications';
  }

  if (role === 'provider') {
    if (name.startsWith('renewal_')) return '/provider/renewals';
    if (name.startsWith('interview')) return '/provider/interviews';
    if (name === 'donation_confirmed' && idFrom(kind)) return `/donate/receipt/${idFrom(kind)}`; // a gift the provider made
    if (name === 'donation_recurring_due' && idFrom(kind)) return `/donate/renew/${idFrom(kind)}`;
    if (name.startsWith('donation_')) return '/provider/donations';
    if (name.startsWith('program_')) return '/provider/programmes';
    if (name.startsWith('ticket_')) return '/provider/notifications';
    if (n.application_id) return `/provider/applicants/${n.application_id}`;
    return '/provider/notifications';
  }

  // student
  if (name.startsWith('profile_change')) return '/student/profile';
  if (name.startsWith('renewal_')) return '/student/records';
  if (name.startsWith('document_')) return '/student/vault';
  if (name.startsWith('ticket_')) return idFrom(kind) ? `/student/assistant/tickets/${idFrom(kind)}` : '/student/assistant';
  if (name === 'donation_recurring_due' && idFrom(kind)) return `/donate/renew/${idFrom(kind)}`;
  if (name.startsWith('donation_')) return '/student/donations';
  if (name.startsWith('dropout_')) return '/student/scholarships';
  if (name.startsWith('interview') || n.interview_id) return '/student/interviews';

  // payments, schedule changes and corrections → the scholar's payments page (FR-M3-01)
  if (name.startsWith('installment') || name.startsWith('disbursement_')) return '/student/payments';
  if (n.application_id) return `/student/applications/${n.application_id}`;
  return null;
}




/** Icon name (common/components/Icon.jsx) + tone for a notification kind. */
export function notificationLook(kind) {
  const k = String(kind || '').split(':')[0];

  // Icon and colour for one exact kind of notification. A new kind: add one line here.
  const exact = {
    application_shortlisted: { icon: 'star', tone: 'good' },
    application_submitted: { icon: 'clipboard', tone: 'info' },
    application_received: { icon: 'clipboard', tone: 'info' },
    application_under_review: { icon: 'eye', tone: 'info' },
    application_withdrawn: { icon: 'x', tone: 'warn' },
    document_verified: { icon: 'fileCheck', tone: 'good' },
    document_rejected: { icon: 'alert', tone: 'bad' },
    dropout_recommendation: { icon: 'trendingDown', tone: 'warn' },
    ticket_resolved: { icon: 'check', tone: 'good' },
    profile_change_requested: { icon: 'user', tone: 'info' },
    profile_change_approved: { icon: 'check', tone: 'good' },
    profile_change_rejected: { icon: 'alert', tone: 'bad' },
    ticket_reply: { icon: 'chat', tone: 'info' },
    program_published: { icon: 'layers', tone: 'good' },
    program_auto_closed: { icon: 'lock', tone: 'warn' },
    interview_rescheduled: { icon: 'calendar', tone: 'warn' },
  };

  // Not in the list: use the first word of the kind (document_, ticket_, ...).
  if (exact[k]) return exact[k];
  if (k === 'application_approved' || k === 'waitlist_promoted') return { icon: 'check', tone: 'good' };
  if (k === 'renewal_hold' || k === 'renewal_hold_student' || k === 'renewal_on_hold') return { icon: 'clock', tone: 'bad' };
  if (k === 'renewal_terminated') return { icon: 'alert', tone: 'bad' };
  if (k === 'renewal_renewed') return { icon: 'check', tone: 'good' };
  if (k.startsWith('renewal_')) return { icon: 'graduation', tone: 'info' };
  if (k === 'application_rejected' || k === 'disbursement_voided' || k === 'interview_cancelled') return { icon: 'alert', tone: 'bad' };
  if (k === 'application_waitlisted' || k.startsWith('program_deadline') || k === 'document_action_required') return { icon: 'clock', tone: 'warn' };
  if (k.startsWith('document_')) return { icon: 'file', tone: 'info' };
  if (k.startsWith('ticket_')) return { icon: 'lifebuoy', tone: 'info' };
  if (k === 'disbursement_edited' || k === 'installment_changed') return { icon: 'alert', tone: 'warn' };
  if (k.startsWith('disbursement_') || k.startsWith('installment')) return { icon: 'wallet', tone: 'good' };
  if (k.startsWith('donation_')) return { icon: 'heart', tone: 'good' };
  if (k.startsWith('interview')) return { icon: 'calendar', tone: 'info' };
  if (k.startsWith('program_')) return { icon: 'layers', tone: 'info' };
  return { icon: 'bell', tone: 'info' };
}
