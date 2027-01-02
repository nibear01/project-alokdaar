/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * DRILL 1
 *   "The minimum donation is ৳10. Make it ৳50."
 *   lines   177, 294
 *   before  donations/schemas.js
 *   after   nothing, this is the last file
 *
 * MOCK 2 (drill 10 in my notes)
 *   "A monthly donation must be at least ৳200. A one-time donation can stay as it is
 *   now. Check it on the page and on the server."
 *   line    183
 *   before  donations/service.js
 *   after   nothing, this is the last file
 *
 * If I add lines, these numbers move. Then search for the name, like:  DRILL 1 (1
 */

/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: ② Online Donations to Programs
 * FR: FR-DN-03 (checkout: one-time / monthly, amounts, donor details, payment option, summary)
 * FIGMA: R2-3 Donation checkout (desktop + mobile)
 * API: GET /api/campaigns/:id · GET /api/donations/gateways · POST /api/donations/order
 * PURPOSE: Builds the order. Guests must give name + email; signed-in donors
 *          are prefilled. The donor picks SSLCommerz or ShurjoPay; on success the
 *          browser goes to that gateway's page
 *          (or, in dev without keys, to the verifying screen). The fund is NOT
 *          credited here — only after the validated IPN (FR-DN-09).
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * recurring     true = the donor chose MONTHLY, false = one-time
 * effective     the donation amount as a NUMBER (use this one in checks)
 * amountInput   the same amount as TEXT, exactly as typed in the box
 * tipAmount     the tip in taka
 * total         effective + tipAmount
 * general       true = giving to the general fund, not to one campaign
 * c             the campaign (c.title, c.provider_id)
 * user          who is logged in (empty for a guest)
 * name, email   what a guest typed
 * anonymous     true = hide the donor's name
 * ownProgramme  true = a provider is looking at their own campaign
 * provider      the chosen payment company (sslcommerz or shurjopay), NOT the scholarship provider
 * simulated     true = no real gateway is set up, so the payment is pretend
 * errs, errors  messages under the boxes. errs is being filled in pay(), errors is what is shown
 * failure       the error the SERVER sent back
 * busy          true = waiting for the server
 * pay()         runs when the donor presses the pay button
 *
 * Sent to the server in pay(): recurring here becomes data.recurring there, and effective becomes data.amount.
 */

import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { Button, Card, Field, Input, cx } from '../../common/components/ui.jsx';
import { Banner, Skeleton, errorText } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import SegmentedControl from '../../common/components/SegmentedControl.jsx';
import { displayName, formatNumber, formatTaka } from '../../common/lib/format.js';
import { AmountChips, GATEWAY_NAMES, PRESET_AMOUNTS, PaymentOptions, chosenGateway, rememberTran } from './donationUi.jsx';










// ============================================================================
// CHECKOUT FORM
// ============================================================================
const TIP_PRESETS = [0, 5, 10];










// The fund does not grow here. That happens on the server after the gateway confirms the payment.
export default function Checkout() {
  const { id } = useParams();
  const general = id === 'general';
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user } = useAuth();



  // Load the data from the server: GET /api/campaigns/{id}
  const campaign = useApi(general ? null : `/campaigns/${id}`);



  // Load the data from the server: GET /api/donations/gateways
  const gateways = useApi('/donations/gateways');



  // ==========================================================================
  // FORM VALUES
  // ==========================================================================
  const initial = Number(params.get('amount')) || 1000;



  // Remembered while the page is open (changing one redraws it): recurring, amountInput, tipPct, customTip,
  // customTipInput, anonymous, name, email, ….
  const [recurring, setRecurring] = useState(params.get('frequency') === 'monthly');
  const [amountInput, setAmountInput] = useState(String(initial));



  // UX-19: tip starts at 0% — never pre-selected without asking.
  const [tipPct, setTipPct] = useState(0);
  const [customTip, setCustomTip] = useState(false);
  const [customTipInput, setCustomTipInput] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(null);



  // ==========================================================================
  // VALUES WORKED OUT FROM THE FORM
  // ==========================================================================
  const simulated = Boolean(gateways.data?.simulated);
  const provider = chosenGateway(gateways, picked);
  const gatewayName = provider ? GATEWAY_NAMES[provider] : null;



  const effective = amountInput.trim() === '' ? 0 : Number(amountInput);
  const activePreset = PRESET_AMOUNTS.includes(effective) ? effective : null;
  const tipAmount = customTip
    ? Math.max(0, Math.round(Number(customTipInput) || 0))
    : Math.round((effective || 0) * (tipPct / 100));
  const total = (effective || 0) + tipAmount;
  const c = campaign.data?.campaign;



  // Providers can't fund their own programme (the server refuses it too).
  const ownProgramme = Boolean(c && user?.role === 'provider' && Number(c.provider_id) === Number(user.id));
  const share = c && Number(c.amount_per_student) ? (effective / Number(c.amount_per_student)) * 100 : 0;



  // ==========================================================================
  // CHECK THE FORM AND START THE PAYMENT
  // CODE SEGMENT 115 - check the fields, show errors under them, send the order, then go to the gateway page.
  // ==========================================================================
  const pay = async (e) => {
    e.preventDefault();
    const errs = {};



    // DRILL 1 (2 of 3): minimum donation 50 taka, the error check. Swap with the line below.
    // if (!effective || effective < 50) errs.amount = t('donations:checkout.minAmount', { amount: formatTaka(50) });
    if (!effective || effective < 10) errs.amount = t('donations:checkout.minAmount', { amount: formatTaka(10) });



    // MOCK 2 (2 of 2): a monthly donation must be at least 200 taka, the error on the page. Uncomment the line below.
    // if (recurring && effective < 200) errs.amount = t('donations:checkout.minAmount', { amount: formatTaka(200) });



    if (!user && name.trim().length < 2) errs.name = t('donations:checkout.nameRequired');
    if (!user && !/^\S+@\S+\.\S+$/.test(email)) errs.email = t('donations:checkout.emailRequired');
    if (!simulated && !provider) errs.provider = t('donations:checkout.pickGateway');
    setErrors(errs);
    if (Object.keys(errs).length) return;



    setBusy(true);
    setFailure(null);



    // Try it; if the server refuses, show the message.
    try {
      const order = await api('/donations/order', { method: 'POST', body: {
        program_id: general ? null : Number(id),
        amount: effective, tip_amount: tipAmount, recurring, anonymous,
        ...(provider && !simulated ? { provider } : {}),
        ...(user ? {} : { donor_name: name.trim(), donor_email: email.trim() }),
      } });



      rememberTran(order.donation_id, order.tran_id);



      if (order.gateway_url) {
        window.location.assign(order.gateway_url); // gateway's hosted page; it returns to /donate/status/:id
      } else {
        navigate(`/donate/status/${order.donation_id}?tran_id=${encodeURIComponent(order.tran_id)}`);
      }
    } catch (err) {
      setFailure(err);
      setBusy(false);
    }
  };



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 md:px-8">
      <Link to={general ? '/donate' : `/donate/${id}`} className="inline-flex min-h-[36px] items-center gap-1 text-sm text-muted hover:text-forest">
        <Icon name="chevronLeft" className="h-4 w-4" /> {t('actions.back')}
      </Link>
      <h1 className="mt-3 text-3xl font-semibold">{t('donations:checkout.title')}</h1>
      <p className="mt-1 text-sm text-muted">
        {general ? t('landing.generalFund') : campaign.loading ? <Skeleton className="inline-block h-4 w-48" /> : c ? `${c.title} · ${displayName(c.provider_name)}` : ''}
      </p>



      {/* CODE SEGMENT 116 - (form) Form. Fields: "Amount", "Full name", "Email for receipt". Sending it runs pay(). */}
      {/* Also copy from this page: pay, ownProgramme, failure, recurring, setRecurring, activePreset,
          setAmountInput, errors, c, effective, share, amountInput, …. */}
      <form onSubmit={pay} className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {ownProgramme && <Banner tone="warn" icon="info" title={t('donations:checkout.ownProgramme')} />}



          {/* Message box. */}
          {failure && (
            <Banner title={errorText(failure, t)}>
              {/* The part that shows "Details for support". Only if `failure.code`. */}
              {failure.code && (
                <details className="mt-1 text-xs">
                  <summary className="cursor-pointer opacity-80">{t('states.supportDetails')}</summary>
                  <code className="font-mono text-xs">{failure.code}</code>
                </details>
              )}
            </Banner>
          )}



          <Card className="p-6">
            <div className="flex justify-center sm:justify-start">
              {/* Tabs. */}
              <SegmentedControl
                mode="radio"
                value={recurring ? 'monthly' : 'once'}
                onChange={(v) => setRecurring(v === 'monthly')}
                ariaLabel={t('donations:checkout.frequency')}
                options={[
                  { value: 'once', label: t('donations:checkout.oneTime') },
                  { value: 'monthly', label: t('donations:checkout.monthly') },
                ]}
              />
            </div>
            <div className="mt-5"><AmountChips value={activePreset} onChange={(a) => setAmountInput(String(a))} amounts={PRESET_AMOUNTS} /></div>



            {/* Field "Amount". */}
            <Field label={t('donations:checkout.amount')} htmlFor="amount" className="mt-4" error={errors.amount}
              hint={c && effective ? t('donations:checkout.impactHint', { pct: formatNumber(Math.min(share, 999), share < 10 ? 1 : 0) }) : null}>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-semibold">৳</span>



                {/* DRILL 1 (3 of 3): minimum donation 50 taka, the input box. In the line below, change min="10" to min="50". */}
                <Input id="amount" type="number" min="10" inputMode="numeric" className="pl-8 font-display text-lg" value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)} />
                {recurring && <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-muted">{t('donations:checkout.perMonth')}</span>}
              </div>
            </Field>
            {recurring && <p className="mt-3 flex items-start gap-2 rounded-xl bg-cream p-3 text-xs text-muted"><Icon name="refresh" className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {t('donations:checkout.monthlyNote')}</p>}
          </Card>



          {/* Card "Your details". */}
          <Card className="p-6">
            <h2 className="font-semibold">{t('donations:checkout.yourDetails')}</h2>



            {/* Two versions: the first if `user`, otherwise the second. */}
            {user ? (
              <p className="mt-3 text-sm text-muted">{t('donations:checkout.signedInAs', { name: displayName(user.name), email: user.email })}</p>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label={t('donations:checkout.fullName')} htmlFor="name" error={errors.name}><Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>



                {/* Field "Email for receipt". */}
                <Field label={t('donations:checkout.email')} htmlFor="email" error={errors.email} hint={t('donations:checkout.emailHint')}>
                  <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </Field>
              </div>
            )}



            {/* The part that shows "Donate anonymously (your name is hidden from the…". */}
            <label className="mt-4 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} className="h-4 w-4 accent-leaf" />
              {t('donations:checkout.anonymous')}
            </label>



            {/* The part that shows "Optional tip for Alokdaar". */}
            <div className="mt-5 border-t border-line pt-4">
              <p className="text-sm font-medium text-forest">{t('donations:checkout.tipTitle')}</p>
              <p className="mt-0.5 text-xs text-muted">{t('donations:checkout.tipOptional')}</p>



              {/* One button for every item in `TIP_PRESETS`. */}
              <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label={t('donations:checkout.tipTitle')}>
                {TIP_PRESETS.map((pct) => {
                  const active = !customTip && tipPct === pct;
                  const amt = Math.round((effective || 0) * (pct / 100));



                  // What is shown on the screen.
                  return (
                    <button
                      key={pct}
                      type="button"
                      aria-pressed={active}
                      onClick={() => { setCustomTip(false); setTipPct(pct); }}
                      className={cx(
                        'min-h-[36px] rounded-full border px-3.5 py-1.5 text-xs font-medium tabular-nums transition',
                        active
                          ? 'border-forest bg-forest text-white'
                          : 'border-control bg-surface text-forest hover:bg-cream',
                      )}
                    >
                      {formatNumber(pct)}% ({formatTaka(amt)})
                    </button>
                  );
                })}



                {/* Button "Other". */}
                <button
                  type="button"
                  aria-pressed={customTip}
                  onClick={() => setCustomTip(true)}
                  className={cx(
                    'min-h-[36px] rounded-full border px-3.5 py-1.5 text-xs font-medium transition',
                    customTip
                      ? 'border-forest bg-forest text-white'
                      : 'border-control bg-surface text-forest hover:bg-cream',
                  )}
                >
                  {t('donations:checkout.tipOther')}
                </button>
              </div>



              {customTip && (
                <div className="mt-2.5 max-w-[180px]">
                  {/* Input (its own component). */}
                  <Input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    aria-label={t('donations:checkout.tipCustomLabel')}
                    placeholder="৳"
                    value={customTipInput}
                    onChange={(e) => setCustomTipInput(e.target.value)}
                  />
                </div>
              )}
            </div>
          </Card>
          <PaymentOptions gateways={gateways} provider={provider} onPick={setPicked} error={errors.provider} />
        </div>



        {/* The part that shows "Order summary". */}
        <div className="lg:sticky lg:top-24 lg:self-start">
          <Card className="p-6">
            <h2 className="font-semibold">{t('donations:checkout.summary')}</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">{t('donations:checkout.donation')}{recurring ? ` (${t('donations:checkout.perMonth')})` : ''}</dt><dd>{formatTaka(effective || 0)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{t('donations:checkout.tipLine')}</dt><dd>{formatTaka(tipAmount)}</dd></div>
              <div className="flex justify-between border-t border-line pt-3 text-base"><dt className="font-semibold">{t('donations:checkout.total')}</dt><dd className="font-display text-xl font-semibold">{formatTaka(total)}</dd></div>
            </dl>
            <Button type="submit" variant="amber" className="mt-5 w-full" loading={busy} disabled={ownProgramme}>
              {/* Checked from top to bottom: `simulated` → `gatewayName` → otherwise the last one. */}
              {simulated ? t('donations:checkout.paySimulated') : gatewayName ? t('donations:checkout.pay', { gateway: gatewayName }) : t('donations:checkout.payGeneric')}
            </Button>
            {provider && !simulated && <p className="mt-2 text-center text-[11px] text-muted">{t(`donations:checkout.gateway.${provider}`)}</p>}
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-cream p-3 text-[11px] text-muted">
              <Icon name="shield" className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {t('donations:checkout.ipnNote', { gateway: gatewayName || t('donations:checkout.theGateway') })}
            </p>
          </Card>
        </div>
      </form>
      {/* END OF COPY (form) */}
    </div>
  );
}
