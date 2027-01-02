/*
 * WHERE THE TASKS ARE IN THIS FILE
 * Ctrl+G, type the number, Enter = go to that line.
 *
 * DRILL 3
 *   "When a provider corrects or voids a payment, 5 characters is too short for the
 *   reason. Make it at least 15."
 *   lines   335, 670, 763
 *   before  disbursements/routes.js
 *   after   disbursements/locales: en.json + bn.json
 *
 * If I add lines, these numbers move. Then search for the name, like:  DRILL 3 (1
 */

/**
 * OWNER: Rafi Uddin Auntik (22201075)
 * FEATURE: FR-M3-01 Disbursement & Installment Tracking
 * PURPOSE: Pieces shared by the provider/admin screens: labels, the installment status
 *          badge, the award-letter card and the five dialogs (create schedule, change/add
 *          installment, record payment, correct payment, void payment). Every dialog that
 *          changes money asks for a reason where the ledger needs one.
 * API: POST /api/applications/:id/installments · POST /api/applications/:id/installments/add
 *      PATCH /api/installments/:id · POST /api/installments/:id/disburse
 *      PATCH /api/disbursements/:id · POST /api/disbursements/:id/void
 *      GET /api/applications/:id/award-letter?format=pdf
 */

/*
 * =================== WHICH VARIABLE IS WHAT ===================
 * amount               what is typed in the amount box, as TEXT. Use Number(amount) to compare
 * due                  the chosen due date (InstallmentDialog)
 * adding               true = adding a new installment, false = editing one
 * installment          the planned payment being paid (PayDialog)
 * payment              the payment already made (EditPaymentDialog, VoidDialog)
 * method               bkash, nagad, bank or cash
 * ref                  the transaction number of the payment
 * note                 an optional comment
 * reason               why a payment is corrected or voided
 * fundLeft             the money left in the programme
 * mode                 equal = same amount every month, otherwise own rows (ScheduleDialog)
 * months, start, rows  number of months, first date, own list (ScheduleDialog)
 * plan, total          the installments that will be made, and their sum (ScheduleDialog)
 * valid                true = the Save button can be pressed
 * error                the error the server sent back
 * submit()             runs when Save is pressed. Each pop-up has its OWN submit
 */

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, downloadFile } from '../../common/api/client.js';
import Dialog from '../../common/components/Dialog.jsx';
import HoldButton from '../../common/components/HoldButton.jsx';
import { useToast } from '../../common/components/Feedback.jsx';
import Icon from '../../common/components/Icon.jsx';
import ProgressButton from '../../common/components/ProgressButton.jsx';
import { Button, Card, Field, Input, Pill, Select, Textarea, cx } from '../../common/components/ui.jsx';
import { useProgressAction } from '../../common/hooks/useProgressAction.js';
import { formatDate, formatTaka } from '../../common/lib/format.js';










// ============================================================================
// LABELS AND HELPERS
// CODE SEGMENT 93 - a new payment method: add it here, to method.* in both locale files, to the two zod enums in
//          server disbursements/routes.js and to the DB enum payout_method in a new migration.
// ============================================================================
export const METHODS = ['bkash', 'nagad', 'bank', 'cash'];










/** Today in Dhaka as YYYY-MM-DD (date inputs + "overdue"). */
export function todayIso() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Dhaka' });
}










export const isoDay = (v) => (v ? String(v).slice(0, 10) : '');










// Keeps the date valid: 31 January plus one month is 28 (or 29) February.
function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(d, last));
  return date.toISOString().slice(0, 10);
}










/** Turns an API error into a sentence: our own wording for known codes, else the server's. */
export function useErrorText() {
  const { t } = useTranslation();
  return (err) => t(`disbursements:errors.${err?.code}`, { defaultValue: err?.message || String(err) });
}










// ============================================================================
// INSTALLMENT STATUS
// ============================================================================
// "overdue" is not saved in the database. It is worked out here from the due date.
export function installmentState(i) {
  if (i.status === 'paid') return 'paid';
  if (i.status === 'void') return 'void';
  if (i.on_hold) return 'on_hold';
  if (isoDay(i.due_date) < todayIso()) return 'overdue';
  return 'scheduled';
}










const STATE_TONE = { paid: 'good', void: 'neutral', on_hold: 'bad', overdue: 'bad', scheduled: 'info' };










export function InstallmentBadge({ installment }) {
  const { t } = useTranslation();
  const s = installmentState(installment);
  return <Pill tone={STATE_TONE[s]} dot>{t(`disbursements:instStatus.${s}`)}</Pill>;
}










export function MethodLabel({ method }) {
  const { t } = useTranslation();
  return <>{t(`disbursements:method.${method}`, { defaultValue: method })}</>;
}










// ============================================================================
// AWARD LETTER CARD
// CODE SEGMENT 94 - download a PDF and copy a link.
// ============================================================================
/** Award letter card: issued date, PDF download, verify link (copy + open). */
export function AwardCard({ applicationId, award, className }) {
  const { t } = useTranslation();
  const toast = useToast();
  const letter = useProgressAction();
  const [copyOpen, setCopyOpen] = useState(false);



  const download = () => letter.run(
    () => downloadFile(`/applications/${applicationId}/award-letter`, { format: 'pdf' }, `alokdaar-award-${applicationId}.pdf`),
    (err) => toast(t('disbursements:award.failed', { msg: err.message }), 'bad'),
  );



  const copy = async () => {
    try {
      await navigator.clipboard.writeText(award.verify_url);
      toast(t('disbursements:award.copied'));
    } catch {
      setCopyOpen(true);
    }
  };



  // What is shown on the screen: card "Award letter".
  return (
    <Card className={cx('p-5', className)}>
      {/* Block "Award letter". */}
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-soft text-amber-ink"><Icon name="graduation" className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h2 className="font-semibold">{t('disbursements:award.title')}</h2>
          <p className="mt-0.5 text-sm text-muted">{award ? t('disbursements:award.issued', { date: formatDate(award.issued_at) }) : t('disbursements:award.missing')}</p>
        </div>
      </div>



      {/* Buttons: "Copy verify link", "Open verify page". Only if `award`. */}
      {award && (
        <>
          <p className="mt-3 text-xs text-muted">{t('disbursements:award.body')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <ProgressButton size="sm" icon="download" label={t('disbursements:award.download')} state={letter.state} onClick={download} />
            <Button size="sm" variant="outline" onClick={copy}><Icon name="copy" className="h-3.5 w-3.5" />{t('disbursements:award.copyLink')}</Button>
            <Button size="sm" variant="ghost" href={award.verify_url} target="_blank" rel="noreferrer"><Icon name="shield" className="h-3.5 w-3.5" />{t('disbursements:award.openPage')}</Button>
          </div>
        </>
      )}



      {/* CODE SEGMENT 95 - (pop-up) Pop-up window: "Copy this link". Open when `copyOpen` is true. Buttons: "Close". */}
      {/* Also copy from this page: copyOpen, setCopyOpen, award. */}
      <Dialog open={copyOpen} onClose={() => setCopyOpen(false)} title={t('actions.copyLinkTitle')} size="sm"
        footer={<Button variant="outline" onClick={() => setCopyOpen(false)}>{t('actions.close')}</Button>}>
        <p className="mb-3 text-sm text-muted">{t('actions.copyLinkHint')}</p>
        {award && <Input readOnly value={award.verify_url} onFocus={(e) => e.target.select()} aria-label={t('actions.copyLinkTitle')} />}
      </Dialog>
      {/* END OF COPY (pop-up) */}
    </Card>
  );
}



/* ── Dialog plumbing ─────────────────────────────────────────────────── */

// ============================================================================
// SHARED BY ALL POP-UPS
// CODE SEGMENT 96 - any pop-up that saves something: const { busy, error, run } = useSubmit(onDone);
// ============================================================================
function useSubmit(onDone) {
  const toast = useToast();
  const errorText = useErrorText();



  // Remembered while the page is open (changing one redraws it): busy, error.
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);



  const run = async (fn, doneMsg) => {
    setBusy(true);
    setError(null);



    // Try it; if the server refuses, show the message.
    try {
      await fn();
      toast(doneMsg);
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };



  return { busy, error, run };
}










// CODE SEGMENT 97 - a required "why?" text with a minimum length.
// ME: The pop-up forms that change money ask for a reason here. The reason is written in the ledger forever,
// so it has a minimum length. The user sees a warning if it is too short.
function ReasonField({ id, value, onChange, label, placeholder }) {
  const { t } = useTranslation();



  // DRILL 3 (3 of 6): show the warning below 15 characters. Swap with the line below.
  // Also (6 of 6): change the words in locales/en.json and bn.json, key reasonMin: 5 -> 15 and ৫ -> ১৫.
  // const short = value.trim().length > 0 && value.trim().length < 15;
  const short = value.trim().length > 0 && value.trim().length < 5;



  return (
    <Field className="mt-4" htmlFor={id} label={label} error={short ? t('disbursements:reasonMin') : undefined}>
      <Textarea id={id} rows={2} maxLength={1000} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}










function FormError({ children }) {
  if (!children) return null;
  return <p role="alert" className="mt-3 flex items-start gap-1.5 rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger"><Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />{children}</p>;
}



/* ── Create schedule ─────────────────────────────────────────────────── */

// ============================================================================
// POP-UP: CREATE THE SCHEDULE
// CODE SEGMENT 98 - a form where rows can be added and removed.
// ============================================================================
export function ScheduleDialog({ open, applicationId, defaultAmount, fundLeft, onClose, onDone }) {
  const { t } = useTranslation();



  // Remembered while the page is open (changing one redraws it): mode, months, amount, start, rows.
  const [mode, setMode] = useState('equal');
  const [months, setMonths] = useState(6);
  const [amount, setAmount] = useState(defaultAmount ? String(Number(defaultAmount)) : '');
  const [start, setStart] = useState(todayIso());
  const [rows, setRows] = useState([{ amount: defaultAmount ? String(Number(defaultAmount)) : '', due_date: todayIso() }]);
  const { busy, error, run } = useSubmit(onDone);



  const clampedMonths = Math.max(0, Math.min(36, Math.trunc(Number(months) || 0)));



  // Calculated again only when mode, clampedMonths, amount, start, rows changes.
  const plan = useMemo(() => (mode === 'equal'
    ? Array.from({ length: clampedMonths }, (_, i) => ({ amount: Number(amount), due_date: start ? addMonths(start, i) : '' }))
    : rows.map((r) => ({ amount: Number(r.amount), due_date: r.due_date }))), [mode, clampedMonths, amount, start, rows]);
  const total = plan.reduce((s, r) => s + (Number.isFinite(r.amount) ? r.amount : 0), 0);
  const valid = plan.length > 0 && plan.every((r) => r.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(r.due_date));



  const submit = () => run(
    () => api(`/applications/${applicationId}/installments`, {
      method: 'POST',
      body: mode === 'equal'
        ? { months: clampedMonths, amount: Number(amount), start_date: start }
        : { custom: plan },
    }),
    t('disbursements:schedule.done'),
  );



  const setRow = (i, key, value) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [key]: value } : r)));



  // ==========================================================================
  // WHAT THE USER SEES ON THE SCREEN
  // ==========================================================================
  return (
    <Dialog open={open} onClose={onClose} size="lg" title={t('disbursements:schedule.title')} icon="calendar"
      footer={<>
        <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
        <Button onClick={submit} loading={busy} disabled={!valid}>{t('disbursements:schedule.submit')}</Button>
      </>}>
      {/* The same button repeated for each item of the list below. */}
      <div className="inline-flex rounded-full bg-cream p-1" role="radiogroup">
        {['equal', 'custom'].map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
            className={cx('rounded-full px-4 py-1.5 text-sm font-medium', mode === m ? 'bg-forest text-white' : 'text-forest')}>
            {t(`disbursements:schedule.${m}`)}
          </button>
        ))}
      </div>



      {/* Two versions: the first if `mode === 'equal'`, otherwise the second. */}
      {mode === 'equal' ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Field htmlFor="sch-months" label={t('disbursements:schedule.months')}>
            <Input id="sch-months" type="number" min={1} max={36} value={months} onChange={(e) => setMonths(e.target.value)} />
          </Field>



          {/* Field "Amount each (BDT)". */}
          <Field htmlFor="sch-amount" label={t('disbursements:schedule.amount')}>
            <Input id="sch-amount" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field htmlFor="sch-start" label={t('disbursements:schedule.start')}>
            <Input id="sch-start" type="date" min={todayIso()} value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          {valid && (
            <p className="text-sm text-muted sm:col-span-3">
              {t('disbursements:schedule.preview', { count: plan.length, amount: formatTaka(plan[0].amount), total: formatTaka(total), last: formatDate(plan[plan.length - 1].due_date) })}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {/* One block for every item in `rows`. */}
          {rows.map((r, i) => (
            <div key={i} className="flex items-end gap-2">
              <Field className="flex-1" htmlFor={`row-amt-${i}`} label={t('disbursements:schedule.row', { n: i + 1 })}>
                <Input id={`row-amt-${i}`} type="number" min={1} placeholder={t('disbursements:schedule.amount')} value={r.amount} onChange={(e) => setRow(i, 'amount', e.target.value)} />
              </Field>



              {/* Field "Due". */}
              <Field className="flex-1" htmlFor={`row-due-${i}`} label={t('disbursements:col.due')}>
                <Input id={`row-due-${i}`} type="date" min={todayIso()} value={r.due_date} onChange={(e) => setRow(i, 'due_date', e.target.value)} />
              </Field>
              <Button variant="ghost" size="sm" className="mb-1" aria-label={t('disbursements:schedule.removeRow')} disabled={rows.length === 1}
                onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}><Icon name="x" className="h-4 w-4" /></Button>
            </div>
          ))}



          {/* Button "Add a row" and the text around it. */}
          <div className="flex items-center justify-between pt-1">
            <Button variant="outline" size="sm" disabled={rows.length >= 36}
              onClick={() => setRows((rs) => [...rs, { amount: rs[rs.length - 1]?.amount || '', due_date: rs[rs.length - 1]?.due_date ? addMonths(rs[rs.length - 1].due_date, 1) : todayIso() }])}>
              <Icon name="plus" className="h-3.5 w-3.5" />{t('disbursements:schedule.addRow')}
            </Button>
            <span className="text-sm font-semibold">{t('disbursements:schedule.total', { total: formatTaka(total) })}</span>
          </div>
        </div>
      )}
      {fundLeft != null && total > fundLeft && (
        <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-amber-soft px-3 py-2 text-xs text-amber-ink"><Icon name="alert" className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t('disbursements:schedule.fundWarn', { left: formatTaka(fundLeft) })}</p>
      )}



      {/* Shows what the server said went wrong. */}
      <FormError>{error}</FormError>
    </Dialog>
  );
}



/* ── Change / add one installment ────────────────────────────────────── */

// ============================================================================
// POP-UP: CHANGE OR ADD ONE INSTALLMENT
// CODE SEGMENT 99 - the smallest pop-up form here (amount and date). Start from this one.
// ============================================================================
export function InstallmentDialog({ target, onClose, onDone }) {
  const { t } = useTranslation();



  // Remembered while the page is open (changing one redraws it): amount, due.
  const [amount, setAmount] = useState(() => { const v = target?.installment?.amount ?? target?.defaultAmount; return v ? String(Number(v)) : ''; });
  const [due, setDue] = useState(target?.installment ? isoDay(target.installment.due_date) : (target?.defaultDue || todayIso()));
  const { busy, error, run } = useSubmit(onDone);
  if (!target) return null;
  const adding = !target.installment;
  const valid = Number(amount) > 0 && /^\d{4}-\d{2}-\d{2}$/.test(due);



  const submit = () => run(
    () => (adding
      ? api(`/applications/${target.applicationId}/installments/add`, { method: 'POST', body: { amount: Number(amount), due_date: due } })
      : api(`/installments/${target.installment.id}`, { method: 'PATCH', body: { amount: Number(amount), due_date: due } })),
    t(adding ? 'disbursements:inst.added' : 'disbursements:inst.saved'),
  );



  // What is shown on the screen: pop-up window. Buttons: "Cancel", "Save".
  return (
    <Dialog open onClose={onClose} icon="calendar"
      title={t(adding ? 'disbursements:inst.addTitle' : 'disbursements:inst.editTitle', { seq: adding ? target.nextSeq : target.installment.seq })}
      footer={<>
        <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
        <Button onClick={submit} loading={busy} disabled={!valid}>{t('actions.save')}</Button>
      </>}>
      <p className="text-sm text-muted">{t('disbursements:inst.body')}</p>



      {/* Fields: "Amount each (BDT)", "Due". */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field htmlFor="inst-amount" label={t('disbursements:schedule.amount')}>
          <Input id="inst-amount" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field htmlFor="inst-due" label={t('disbursements:col.due')}>
          <Input id="inst-due" type="date" min={todayIso()} value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
      </div>



      {/* Shows what the server said went wrong. */}
      <FormError>{error}</FormError>
    </Dialog>
  );
}



/* ── Record a payment ────────────────────────────────────────────────── */

// ============================================================================
// POP-UP: RECORD A PAYMENT
// ============================================================================
export function PayDialog({ installment, fundLeft, onClose, onDone }) {
  const { t } = useTranslation();



  // Remembered while the page is open (changing one redraws it): method, ref, amount, note.
  const [method, setMethod] = useState('bkash');
  const [ref, setRef] = useState('');
  const [amount, setAmount] = useState(installment ? String(Number(installment.amount)) : '');
  const [note, setNote] = useState('');
  const { busy, error, run } = useSubmit(onDone);
  if (!installment) return null;
  const amt = Number(amount);
  const valid = amt > 0 && ref.trim().length >= 3;



  const submit = () => run(
    () => api(`/installments/${installment.id}/disburse`, {
      method: 'POST',
      body: { method, ref: ref.trim(), amount: amt, note: note.trim() || undefined },
    }),
    t('disbursements:pay.done'),
  );



  // What is shown on the screen: pop-up window: "Record payment — installment #…". Buttons: "Cancel", "Record
  // payment".
  return (
    <Dialog open onClose={onClose} icon="wallet" title={t('disbursements:pay.title', { seq: installment.seq })}
      footer={<>
        <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
        <Button onClick={submit} loading={busy} disabled={!valid}>{t('disbursements:pay.submit')}</Button>
      </>}>
      <p className="text-sm text-muted">{t('disbursements:pay.body')}</p>



      {/* Fields: "Paid by", "Amount (BDT)", "Transaction reference", "Note (optional)". */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field htmlFor="pay-method" label={t('disbursements:pay.method')}>
          <Select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => <option key={m} value={m}>{t(`disbursements:method.${m}`)}</option>)}
          </Select>
        </Field>



        {/* Field "Amount (BDT)". */}
        <Field htmlFor="pay-amount" label={t('disbursements:pay.amount')}>
          <Input id="pay-amount" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field className="sm:col-span-2" htmlFor="pay-ref" label={t('disbursements:pay.ref')} hint={t('disbursements:pay.refHint')}>
          <Input id="pay-ref" maxLength={100} value={ref} onChange={(e) => setRef(e.target.value)} autoComplete="off" />
        </Field>



        {/* Field "Note (optional)". */}
        <Field className="sm:col-span-2" htmlFor="pay-note" label={t('disbursements:pay.note')}>
          <Input id="pay-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      {fundLeft != null && amt > 0 && (
        <p className={cx('mt-3 text-xs', fundLeft - amt < 0 ? 'text-danger' : 'text-muted')}>{t('disbursements:pay.fundLeft', { amount: formatTaka(fundLeft - amt) })}</p>
      )}



      {/* Shows what the server said went wrong. */}
      <FormError>{error}</FormError>
    </Dialog>
  );
}



/* ── Correct a payment (edit with reason) ────────────────────────────── */

// ============================================================================
// POP-UP: CORRECT A PAYMENT
// ============================================================================
export function EditPaymentDialog({ payment, onClose, onDone }) {
  const { t } = useTranslation();



  // Remembered while the page is open (changing one redraws it): method, ref, amount, note, reason.
  const [method, setMethod] = useState(payment?.method || 'bkash');
  const [ref, setRef] = useState(payment?.ref || '');
  const [amount, setAmount] = useState(payment ? String(Number(payment.amount)) : '');
  const [note, setNote] = useState(payment?.note || '');
  const [reason, setReason] = useState('');
  const { busy, error, run } = useSubmit(onDone);
  if (!payment) return null;



  // DRILL 3 (4 of 6): correcting a payment needs 15 characters. Swap with the line below.
  // const valid = Number(amount) > 0 && ref.trim().length >= 3 && reason.trim().length >= 15;
  const valid = Number(amount) > 0 && ref.trim().length >= 3 && reason.trim().length >= 5;



  const submit = () => run(
    () => api(`/disbursements/${payment.id}`, {
      method: 'PATCH',
      body: { method, ref: ref.trim(), amount: Number(amount), note: note.trim(), reason: reason.trim() },
    }),
    t('disbursements:editPay.done'),
  );



  // What is shown on the screen: pop-up window: "Correct payment — installment #…". Buttons: "Cancel", "Save
  // correction".
  return (
    <Dialog open onClose={onClose} size="lg" icon="settings" tone="warn" title={t('disbursements:editPay.title', { seq: payment.seq })}
      footer={<>
        <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
        <Button onClick={submit} loading={busy} disabled={!valid}>{t('disbursements:editPay.submit')}</Button>
      </>}>
      <p className="text-sm text-muted">{t('disbursements:editPay.body')}</p>



      {/* Fields: "Paid by", "Amount (BDT)", "Transaction reference", "Note (optional)". */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field htmlFor="ep-method" label={t('disbursements:pay.method')}>
          <Select id="ep-method" value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => <option key={m} value={m}>{t(`disbursements:method.${m}`)}</option>)}
          </Select>
        </Field>



        {/* Field "Amount (BDT)". */}
        <Field htmlFor="ep-amount" label={t('disbursements:pay.amount')}>
          <Input id="ep-amount" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field className="sm:col-span-2" htmlFor="ep-ref" label={t('disbursements:pay.ref')}>
          <Input id="ep-ref" maxLength={100} value={ref} onChange={(e) => setRef(e.target.value)} autoComplete="off" />
        </Field>



        {/* Field "Note (optional)". */}
        <Field className="sm:col-span-2" htmlFor="ep-note" label={t('disbursements:pay.note')}>
          <Input id="ep-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      <ReasonField id="ep-reason" value={reason} onChange={setReason} label={t('disbursements:editPay.reason')} placeholder={t('disbursements:editPay.reasonPh')} />



      {/* Shows what the server said went wrong. */}
      <FormError>{error}</FormError>
    </Dialog>
  );
}



/* ── Void a payment ──────────────────────────────────────────────────── */

// ============================================================================
// POP-UP: VOID A PAYMENT
// ============================================================================
export function VoidDialog({ payment, onClose, onDone }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const { busy, error, run } = useSubmit(onDone);
  if (!payment) return null;



  const submit = () => run(
    () => api(`/disbursements/${payment.id}/void`, { method: 'POST', body: { reason: reason.trim() } }),
    t('disbursements:voidPay.done'),
  );



  // What is shown on the screen: pop-up window: "Void payment — installment #…". Buttons: "Cancel".
  return (
    <Dialog open onClose={onClose} icon="alert" tone="bad" title={t('disbursements:voidPay.title', { seq: payment.seq })}
      footer={<>
        <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>



        {/* DRILL 3 (5 of 6): voiding needs 15 characters. In the line below, change < 5 to < 15. */}
        <HoldButton onConfirm={submit} loading={busy} disabled={reason.trim().length < 5} label={t('disbursements:voidPay.submit')} />
      </>}>
      <p className="text-sm">{t('disbursements:voidPay.body')}</p>
      <div className="mt-3 rounded-xl bg-cream p-3 text-sm">
        <b>{formatTaka(payment.amount)}</b> · <MethodLabel method={payment.method} /> · <span className="font-mono text-xs">{payment.ref}</span>
      </div>
      <ReasonField id="void-reason" value={reason} onChange={setReason} label={t('disbursements:voidPay.reason')} placeholder={t('disbursements:voidPay.reasonPh')} />



      {/* Shows what the server said went wrong. */}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
