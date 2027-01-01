/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * FR: FR-DN-04 (redirect + verifying; success / pending / failed), FR-DN-09 (IPN-gated)
 * FIGMA: R2-4 SSLCommerz redirect + "Verifying your payment" · R2-5 Payment results
 * API: GET /api/donations/:id/status?tran_id= · POST /api/donations/:id/dev-confirm (dev only)
 * PURPOSE: The gateway sends the donor back here. We poll the server until the
 *          IPN has been validated — success is shown ONLY when the server says
 *          `confirmed`, never on the redirect alone (RULES §2 Money).
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * id                   the donation's id, from the page address
 * tranId               our order number for this payment
 * donation             the donation the server sent
 * phase                what the page shows: verifying, confirmed, pending, failed, cancelled or error
 * error                the status could not be loaded
 * actionError          a button on this page failed
 * check()              asks the server "is it paid yet?"
 * POLL_MS, GIVE_UP_MS  ask again every 2.5 seconds, stop after 90 seconds
 * simulate()           pretends the payment worked (only on a practice computer)
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, downloadFile } from '../../common/api/client.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { useToast } from '../../common/components/Feedback.jsx';
import ProgressButton from '../../common/components/ProgressButton.jsx';
import { Button, Card } from '../../common/components/ui.jsx';
import { useProgressAction } from '../../common/hooks/useProgressAction.js';
import Icon from '../../common/components/Icon.jsx';
import { formatDateTime, formatTaka } from '../../common/lib/format.js';
import { recallTran } from './donationUi.jsx';










// ============================================================================
// HOW OFTEN AND HOW LONG WE ASK THE SERVER
// ============================================================================
const POLL_MS = 2500;
const GIVE_UP_MS = 90000;










// ============================================================================
// WAIT FOR THE PAYMENT RESULT
// CODE SEGMENT 127 - wait for something slow: ask again every few seconds and stop after a time limit.
// ============================================================================
export default function PaymentStatus() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const { user } = useAuth();
  const toast = useToast();
  const tranId = params.get('tran_id') || recallTran(id);



  // Remembered while the page is open (changing one redraws it): donation, phase, error, actionError, simulating,
  // pollRun.
  const [donation, setDonation] = useState(null);
  const [phase, setPhase] = useState('verifying'); // verifying | confirmed | pending | failed | cancelled | error
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [simulating, setSimulating] = useState(false);
  const [pollRun, setPollRun] = useState(0);
  const started = useRef(Date.now());



  const check = useCallback(async () => {
    // Try it; if the server refuses, show the message.
    try {
      const d = await api(`/donations/${id}/status`, { query: { tran_id: tranId } });
      setDonation(d);



      if (d.status === 'confirmed') setPhase('confirmed');
      else if (d.status === 'failed') setPhase('failed');
      else if (d.status === 'cancelled') setPhase('cancelled');
      else if (Date.now() - started.current > GIVE_UP_MS) setPhase('pending');



      return d.status;
    } catch (err) {
      setError(err);
      setPhase('error');
      return 'error';
    }
  }, [id, tranId]);



  // Runs when the page opens and when check, pollRun changes. The returned function cleans up.
  useEffect(() => {
    let timer;
    let alive = true;



    const loop = async () => {
      const status = await check();
      if (alive && status === 'pending' && Date.now() - started.current <= GIVE_UP_MS) timer = setTimeout(loop, POLL_MS);
    };



    loop();
    return () => { alive = false; clearTimeout(timer); };
  }, [check, pollRun]);



  // ==========================================================================
  // BUTTONS
  // ==========================================================================
  // Dev-only: stand in for the SSLCommerz IPN when no sandbox keys exist.
  const simulate = async () => {
    setSimulating(true);
    setActionError(null);



    try {
      await api(`/donations/${id}/dev-confirm`, { method: 'POST' });
      await check();
    } catch (err) {
      setActionError(err.message);
      toast(err.message, 'bad');
    } finally {
      setSimulating(false);
    }
  };



  const pdf = useProgressAction();



  // Downloads the receipt as a PDF and shows the progress on the button.
  const downloadPdf = () => {
    setActionError(null);



    return pdf.run(
      () => downloadFile(
        `/donations/${id}/receipt`,
        { format: 'pdf', ...(tranId ? { tran_id: tranId } : {}) },
        `alokdaar-receipt-${donation?.receipt_no || id}.pdf`,
      ),
      (err) => { setActionError(err.message); toast(err.message, 'bad'); },
    );
  };



  // Start checking the payment again from the beginning.
  const retryPoll = () => {
    started.current = Date.now();
    setError(null);
    setActionError(null);
    setPhase('verifying');
    setPollRun((n) => n + 1);
  };



  // ==========================================================================
  // TEXT AND COLOUR FOR EACH RESULT
  // CODE SEGMENT 128 - a page with several results: one object per result instead of many if-else lines.
  // ==========================================================================
  // Icon, title and text for every state of the payment. A new state: add one block here.
  const views = {
    verifying: {
      icon: <span className="h-10 w-10 animate-spin rounded-full border-4 border-leaf border-r-transparent" aria-hidden />,
      title: t('donations:status.verifyingTitle'),
      body: t('donations:status.verifyingBody'),
    },
    confirmed: {
      icon: <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sage-soft text-leaf"><Icon name="check" className="h-7 w-7" strokeWidth={3} /></span>,
      title: t('donations:status.successTitle'),
      body: t('donations:status.successBody', { amount: formatTaka(donation?.amount), program: donation?.program_title || t('landing.generalFund') }),
    },
    pending: {
      icon: <span className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-soft text-amber-ink"><Icon name="clock" className="h-7 w-7" /></span>,
      title: t('donations:status.pendingTitle'),
      body: t('donations:status.pendingBody'),
    },
    failed: {
      icon: <span className="flex h-14 w-14 items-center justify-center rounded-full bg-danger-soft text-danger"><Icon name="x" className="h-7 w-7" strokeWidth={3} /></span>,
      title: t('donations:status.failedTitle'),
      body: t('donations:status.failedBody'),
    },
    cancelled: {
      icon: <span className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-soft text-amber-ink"><Icon name="x" className="h-7 w-7" strokeWidth={3} /></span>,
      title: t('donations:status.cancelledTitle'),
      body: t('donations:status.cancelledBody'),
    },
    error: {
      icon: <span className="flex h-14 w-14 items-center justify-center rounded-full bg-danger-soft text-danger"><Icon name="alert" className="h-7 w-7" /></span>,
      title: t('states.errorTitle'),
      body: error?.message,
    },
  };



  const v = views[phase];



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-sage px-4 py-12">
      {/* Buttons: "View receipt", "Check again", "Try again", "Simulate gateway confirmation (dev only)", "Back
          to campaigns". */}
      <Card className="w-full max-w-md p-8 text-center" aria-live="polite">
        <div className="flex justify-center">{v.icon}</div>
        <h1 className="mt-5 text-3xl font-semibold">{v.title}</h1>
        <p className="mt-2 text-sm text-muted">{v.body}</p>
        {actionError && <p role="alert" className="mt-3 rounded-xl bg-danger-soft px-3 py-2 text-xs text-danger">{actionError}</p>}



        {/* The part that shows "Amount". Only if `donation`. */}
        {donation && (
          <dl className="mt-6 space-y-1.5 rounded-xl bg-cream p-4 text-left text-xs">
            <div className="flex justify-between"><dt className="text-muted">{t('donations:status.amount')}</dt><dd>{formatTaka(Number(donation.amount) + Number(donation.tip_amount || 0))}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{t('donations:status.type')}</dt><dd>{donation.recurring || donation.renewal_of ? t('donations:checkout.monthly') : t('donations:checkout.oneTime')}</dd></div>
            {donation.receipt_no && <div className="flex justify-between"><dt className="text-muted">{t('donations:status.receiptNo')}</dt><dd className="font-mono">{donation.receipt_no}</dd></div>}
            {donation.confirmed_at && <div className="flex justify-between"><dt className="text-muted">{t('donations:status.confirmedAt')}</dt><dd>{formatDateTime(donation.confirmed_at)}</dd></div>}
            {tranId && <div className="flex justify-between gap-3"><dt className="text-muted">{t('donations:status.ref')}</dt><dd className="truncate font-mono">{tranId}</dd></div>}
          </dl>
        )}



        {/* Buttons: "View receipt", "Check again", "Try again", "Simulate gateway confirmation (dev only)", "Back
            to campaigns". */}
        <div className="mt-6 flex flex-col gap-2">
          {phase === 'confirmed' && user && <Button to={`/donate/receipt/${id}`}><Icon name="print" /> {t('donations:status.viewReceipt')}</Button>}
          {phase === 'confirmed' && (
            <ProgressButton variant={user ? 'outline' : 'primary'} icon="download" label={t('donations:status.downloadPdf')} state={pdf.state} onClick={downloadPdf} />
          )}
          {phase === 'confirmed' && !user && <p className="text-xs text-muted">{t('donations:status.receiptEmailed')}</p>}
          {phase === 'pending' && <Button variant="outline" onClick={retryPoll}><Icon name="refresh" /> {t('donations:status.checkAgain')}</Button>}
          {(phase === 'failed' || phase === 'cancelled') && <Button variant="amber" to="/donate">{t('donations:status.tryAgain')}</Button>}
          {phase === 'verifying' && import.meta.env.DEV && donation?.simulated && (
            <Button variant="outline" size="sm" loading={simulating} onClick={simulate}>{t('donations:status.simulate')}</Button>
          )}
          <Button variant="ghost" to="/donate">{t('donations:status.backToCampaigns')}</Button>
        </div>
      </Card>
    </div>
  );
}
