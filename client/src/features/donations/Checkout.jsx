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
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../common/api/client.js';
import { useApi } from '../../common/api/useApi.js';
import { useAuth } from '../../common/auth/AuthContext.jsx';
import { Button, Card, Field, Input, cx } from '../../common/components/ui.jsx';
import { Banner, Skeleton } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import { displayName, formatNumber, formatTaka } from '../../common/lib/format.js';
import { AmountChips, rememberTran } from './donationUi.jsx';

const TIP_RATE = 0.05;
const GATEWAY_NAMES = { sslcommerz: 'SSLCommerz', shurjopay: 'ShurjoPay' };

export default function Checkout() {
  const { id } = useParams();
  const general = id === 'general';
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user } = useAuth();
  const campaign = useApi(general ? null : `/campaigns/${id}`);
  const gateways = useApi('/donations/gateways');

  const initial = Number(params.get('amount')) || 1000;
  const [recurring, setRecurring] = useState(false);
  const [amount, setAmount] = useState(initial);
  const [custom, setCustom] = useState([500, 1000, 5000].includes(initial) ? '' : String(initial));
  const [tip, setTip] = useState(true);
  const [anonymous, setAnonymous] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(null);

  const options = gateways.data?.providers ?? [];
  const simulated = Boolean(gateways.data?.simulated);
  const firstAvailable = options.find((o) => o.available)?.id ?? null;
  const provider = picked ?? gateways.data?.default ?? firstAvailable;
  const gatewayName = provider ? GATEWAY_NAMES[provider] : null;

  const effective = custom ? Number(custom) : amount;
  const tipAmount = tip ? Math.round(effective * TIP_RATE) : 0;
  const total = (effective || 0) + tipAmount;
  const c = campaign.data?.campaign;
  const share = c && Number(c.amount_per_student) ? (effective / Number(c.amount_per_student)) * 100 : 0;

  const pay = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!effective || effective < 10) errs.amount = t('donations:checkout.minAmount', { amount: formatTaka(10) });
    if (!user && name.trim().length < 2) errs.name = t('donations:checkout.nameRequired');
    if (!user && !/^\S+@\S+\.\S+$/.test(email)) errs.email = t('donations:checkout.emailRequired');
    if (!simulated && !provider) errs.provider = t('donations:checkout.pickGateway');
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    setFailure(null);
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

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 md:px-8">
      <Link to={general ? '/donate' : `/donate/${id}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-forest">
        <Icon name="chevronLeft" className="h-4 w-4" /> {t('actions.back')}
      </Link>
      <h1 className="mt-3 text-3xl font-semibold">{t('donations:checkout.title')}</h1>
      <p className="mt-1 text-sm text-muted">
        {general ? t('landing.generalFund') : campaign.loading ? <Skeleton className="inline-block h-4 w-48" /> : c ? `${c.title} · ${displayName(c.provider_name)}` : ''}
      </p>

      <form onSubmit={pay} className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {failure && (
            <Banner title={failure.message}>
              {failure.code === 'CAMPAIGN_CLOSED' ? t('donations:checkout.closedHint')
                : failure.code === 'GATEWAY_UNAVAILABLE' || failure.code === 'GATEWAY_NOT_AVAILABLE' ? t('donations:checkout.gatewayDownHint')
                : failure.code}
            </Banner>
          )}
          <Card className="p-6">
            <div className="grid grid-cols-2 gap-2 rounded-full bg-cream p-1" role="group" aria-label={t('donations:checkout.frequency')}>
              {[[false, t('donations:checkout.oneTime')], [true, t('donations:checkout.monthly')]].map(([v, label]) => (
                <button key={label} type="button" onClick={() => setRecurring(v)} aria-pressed={recurring === v}
                  className={cx('rounded-full py-2 text-sm font-medium', recurring === v ? 'bg-sage-soft shadow-sm' : 'text-muted')}>
                  {label}
                </button>
              ))}
            </div>
            <div className="mt-5"><AmountChips value={custom ? null : amount} onChange={(a) => { setAmount(a); setCustom(''); }} amounts={[500, 1000, 5000, 10000]} /></div>
            <Field label={t('donations:checkout.amount')} htmlFor="amount" className="mt-4" error={errors.amount}
              hint={c && effective ? t('donations:checkout.impactHint', { pct: formatNumber(Math.min(share, 999), share < 10 ? 1 : 0) }) : null}>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-semibold">৳</span>
                <Input id="amount" type="number" min="10" inputMode="numeric" className="pl-8 font-display text-lg" value={custom || String(amount)}
                  onChange={(e) => setCustom(e.target.value)} />
                {recurring && <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-muted">{t('donations:checkout.perMonth')}</span>}
              </div>
            </Field>
          </Card>

          <Card className="p-6">
            <h2 className="font-semibold">{t('donations:checkout.yourDetails')}</h2>
            {user ? (
              <p className="mt-3 text-sm text-muted">{t('donations:checkout.signedInAs', { name: displayName(user.name), email: user.email })}</p>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label={t('donations:checkout.fullName')} htmlFor="name" error={errors.name}><Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
                <Field label={t('donations:checkout.email')} htmlFor="email" error={errors.email} hint={t('donations:checkout.emailHint')}>
                  <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </Field>
              </div>
            )}
            <label className="mt-4 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} className="h-4 w-4 accent-leaf" />
              {t('donations:checkout.anonymous')}
            </label>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={tip} onChange={(e) => setTip(e.target.checked)} className="h-4 w-4 accent-leaf" />
              {t('donations:checkout.tip')}
            </label>
          </Card>
          <Card className="p-6">
            <h2 className="font-semibold">{t('donations:checkout.paymentOption')}</h2>
            <p className="mt-1 text-xs text-muted">{t('donations:checkout.paymentOptionHint')}</p>
            {gateways.loading ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={t('donations:checkout.paymentOption')}>
                {options.map((o) => {
                  const selected = provider === o.id;
                  const usable = o.available || simulated;
                  return (
                    <label key={o.id}
                      className={cx('relative flex cursor-pointer flex-col rounded-2xl border p-4 transition',
                        selected ? 'border-leaf bg-sage-soft ring-1 ring-leaf' : 'border-line hover:border-forest/30',
                        !usable && 'cursor-not-allowed opacity-60')}>
                      <input type="radio" name="gateway" value={o.id} className="sr-only" checked={selected} disabled={!usable}
                        onChange={() => setPicked(o.id)} />
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{GATEWAY_NAMES[o.id]}</span>
                        {selected && <Icon name="check" className="h-4 w-4 text-leaf" />}
                      </span>
                      <span className="mt-1 text-xs text-muted">{t(`donations:checkout.gateway.${o.id}`)}</span>
                      {!o.available && !simulated && <span className="mt-2 text-[11px] font-medium text-amber-ink">{t('donations:checkout.gatewayUnavailable')}</span>}
                    </label>
                  );
                })}
              </div>
            )}
            {errors.provider && <p className="mt-2 text-xs text-danger">{errors.provider}</p>}
            {simulated && <p className="mt-3 rounded-xl bg-cream p-3 text-[11px] text-muted">{t('donations:checkout.simulatedNote')}</p>}
          </Card>
        </div>

        <div className="lg:sticky lg:top-24 lg:self-start">
          <Card className="p-6">
            <h2 className="font-semibold">{t('donations:checkout.summary')}</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">{t('donations:checkout.donation')}{recurring ? ` (${t('donations:checkout.perMonth')})` : ''}</dt><dd>{formatTaka(effective || 0)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{t('donations:checkout.tipLine')}</dt><dd>{formatTaka(tipAmount)}</dd></div>
              <div className="flex justify-between border-t border-line pt-3 text-base"><dt className="font-semibold">{t('donations:checkout.total')}</dt><dd className="font-display text-xl font-semibold">{formatTaka(total)}</dd></div>
            </dl>
            <Button type="submit" variant="amber" className="mt-5 w-full" loading={busy}>
              {simulated ? t('donations:checkout.paySimulated') : gatewayName ? t('donations:checkout.pay', { gateway: gatewayName }) : t('donations:checkout.payGeneric')}
            </Button>
            {provider && !simulated && <p className="mt-2 text-center text-[11px] text-muted">{t(`donations:checkout.gateway.${provider}`)}</p>}
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-cream p-3 text-[11px] text-muted">
              <Icon name="shield" className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {t('donations:checkout.ipnNote', { gateway: gatewayName || t('donations:checkout.theGateway') })}
            </p>
          </Card>
        </div>
      </form>
    </div>
  );
}
