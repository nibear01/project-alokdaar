/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * FR: FR-DN-06 (monthly gifts: pay this month's gift from the reminder link)
 * API: GET /api/donations/:id/renewal[?t=] · GET /api/donations/gateways · POST /api/donations/order { renewal_of }
 * PURPOSE: The gateways have no card-on-file subscription in sandbox, so each
 *          month the donor gets a reminder linking here. Same programme, amount
 *          and donor as the first gift; the donor only picks how to pay.
 *          Guests open it with ?t=<first gift's transaction ref> from their email.
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * id         the id of the FIRST donation of the monthly gift
 * token      the secret from the reminder link, so a guest can open this page
 * s          the monthly gift: s.amount, s.tip_amount
 * total      amount + tip
 * provider   the chosen payment company
 * simulated  true = no real gateway is set up
 * busy       true = waiting for the server
 * failure    the error the server sent back
 * pay()      runs when the donor pays this month
 *
 * Sent to the server in pay(): id becomes data.renewal_of there.
 */

import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { Button, Card, Pill } from '../../common/components/ui.jsx';
import { Banner, ErrorState, Skeleton } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { formatDate, formatNumber, formatTaka } from '../../common/lib/format.js';
import { GATEWAY_NAMES, PaymentOptions, chosenGateway, rememberTran, useGivingPaths } from './donationUi.jsx';










// ============================================================================
// PAY THIS MONTH'S GIFT
// ============================================================================
export default function RenewDonation() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const token = params.get('t') || undefined;
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user, booting } = useAuth();
  const paths = useGivingPaths();



  // Load the data from the server: GET /api/donations/{id}/renewal
  const info = useApi(booting ? null : `/donations/${id}/renewal`, token ? { t: token } : undefined);



  // Load the data from the server: GET /api/donations/gateways
  const gateways = useApi('/donations/gateways');



  // Remembered while the page is open (changing one redraws it): picked, busy, failure.
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);



  const s = info.data?.series;
  const simulated = Boolean(gateways.data?.simulated);
  const provider = chosenGateway(gateways, picked);
  const total = s ? Number(s.amount) + Number(s.tip_amount || 0) : 0;



  // Sends POST /api/donations/order to the server.
  const pay = async () => {
    setBusy(true);
    setFailure(null);



    try {
      const order = await api('/donations/order', { method: 'POST', body: {
        renewal_of: Number(id),
        ...(token ? { renew_token: token } : {}),
        amount: Number(s.amount),
        ...(provider && !simulated ? { provider } : {}),
      } });



      rememberTran(order.donation_id, order.tran_id);
      if (order.gateway_url) window.location.assign(order.gateway_url);
      else navigate(`/donate/status/${order.donation_id}?tran_id=${encodeURIComponent(order.tran_id)}`);
    } catch (err) {
      setFailure(err);
      setBusy(false);
    }
  };



  if (info.error) {
    const needsLogin = info.error.status === 401 || (info.error.status === 403 && !user && !token);



    // What is shown on the screen: button "Sign in".
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        {needsLogin
          ? <Card className="p-8 text-center"><p className="text-muted">{t('donations:renew.signIn')}</p><Button className="mt-4" to="/login" state={{ from: `/donate/renew/${id}` }}>{t('nav.signIn')}</Button></Card>
          : <ErrorState error={info.error} onRetry={info.reload} />}
      </div>
    );
  }



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 md:px-8">
      {user && (
        <Link to={paths.donations} className="inline-flex min-h-[36px] items-center gap-1 text-sm text-muted hover:text-forest">
          <Icon name="chevronLeft" className="h-4 w-4" /> {t('nav.myDonations')}
        </Link>
      )}
      <h1 className="mt-3 text-3xl font-semibold">{t('donations:renew.title')}</h1>
      <p className="mt-1 text-sm text-muted">{t('donations:renew.subtitle')}</p>



      {/* One of these is shown: still loading → the real content. */}
      {!s ? <Skeleton className="mt-6 h-64" /> : (
        <div className="mt-6 space-y-5">
          {failure && <Banner title={failure.message}>{failure.code === 'GATEWAY_UNAVAILABLE' ? t('donations:checkout.gatewayDownHint') : failure.code}</Banner>}



          {/* Card that shows "Monthly gift to". */}
          <Card className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="label-caps">{t('donations:renew.giftTo')}</p>
                <p className="mt-1 text-lg font-semibold">{s.program_title || t('landing.generalFund')}</p>
              </div>
              <Pill tone={s.recurring_state === 'active' ? 'good' : 'warn'} dot>{t(`donations:mine.state.${s.recurring_state}`)}</Pill>
            </div>



            {/* The part that shows "This month". */}
            <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
              <div><dt className="text-muted">{t('donations:renew.thisMonth')}</dt><dd className="font-display text-2xl font-semibold">{formatTaka(total)}</dd></div>
              <div><dt className="text-muted">{t('donations:renew.monthsPaid')}</dt><dd className="text-lg font-semibold">{formatNumber(s.months_paid)}</dd></div>
              <div><dt className="text-muted">{t('donations:renew.due')}</dt><dd className="text-lg font-semibold">{s.next_due_at ? formatDate(s.next_due_at) : '—'}</dd></div>
            </dl>
            {Number(s.tip_amount) > 0 && <p className="mt-3 text-xs text-muted">{t('donations:renew.includesTip', { amount: formatTaka(s.amount), tip: formatTaka(s.tip_amount) })}</p>}
            {!s.due_now && s.recurring_state === 'active' && <p className="mt-3 rounded-xl bg-cream p-3 text-xs text-muted">{t('donations:renew.early', { date: formatDate(s.next_due_at) })}</p>}
          </Card>



          {/* Checked from top to bottom: `s.recurring_state !== 'active'` → `!s.program_open` → otherwise the
              last one. */}
          {s.recurring_state !== 'active' ? (
            <Card className="p-6 text-sm text-muted">{t('donations:renew.notActive')}</Card>
          ) : !s.program_open ? (
            <Card className="p-6">
              <p className="text-sm text-muted">{t('donations:renew.closed')}</p>
              <Button className="mt-4" variant="amber" to="/donate">{t('donations:renew.otherCampaigns')}</Button>
            </Card>
          ) : (
            <>
              <PaymentOptions gateways={gateways} provider={provider} onPick={setPicked} />



              {/* Button "Continue (test payment)" / "Pay with …" / "Continue to payment": runs pay(). */}
              <Button variant="amber" className="w-full" loading={busy} disabled={!simulated && !provider} onClick={pay}>
                {simulated ? t('donations:checkout.paySimulated') : provider ? t('donations:checkout.pay', { gateway: GATEWAY_NAMES[provider] }) : t('donations:checkout.payGeneric')}
              </Button>
              <p className="flex items-start gap-2 text-[11px] text-muted">
                <Icon name="shield" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {t('donations:checkout.ipnNote', { gateway: provider ? GATEWAY_NAMES[provider] : t('donations:checkout.theGateway') })}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
