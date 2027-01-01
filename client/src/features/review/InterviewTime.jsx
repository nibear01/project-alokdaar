/**
 * OWNER: Naved Abrar Nibir (22201025)
 * FEATURE: ③ Application Review & Smart Selection
 * FR: FR-RS-06 / FR-RS-09 (choosing an interview time)
 * PURPOSE: Time helpers and the time picker shared by the provider's booking dialog,
 *          the weekly times form and the student's "request another slot" form.
 *          Everything here is Bangladesh time (UTC+6, no daylight saving).
 */
import { useTranslation } from 'react-i18next';
import { Field, Input, Select } from '../../common/components/ui.jsx';
import { APP_TIME_ZONE, formatNumber, localDigits } from '../../common/lib/format.js';






// ============================================================================
// INTERVIEW LENGTH
// ============================================================================
/** An interview can be any whole number of minutes in this range (the database allows the same). */
export const MIN_MINUTES = 5;
export const MAX_MINUTES = 480;




export const validLength = (n) => n !== '' && Number.isInteger(Number(n)) && Number(n) >= MIN_MINUTES && Number(n) <= MAX_MINUTES;




// CODE SEGMENT 273 - a number box that shows an error when the number is too small or too big.
/** Free-typed interview length. value/onChange use the typed text, so check it with validLength. */
export function LengthField({ id, value, onChange, className }) {
  const { t } = useTranslation();


  // What is shown on the screen.
  return (
    <Field label={t('review:interviews.length')} htmlFor={id} className={className}
      error={validLength(value) ? undefined : t('review:interviews.lengthRange', { min: formatNumber(MIN_MINUTES), max: formatNumber(MAX_MINUTES) })}>
      <Input id={id} type="number" inputMode="numeric" min={MIN_MINUTES} max={MAX_MINUTES} step={1} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}






// ============================================================================
// BANGLADESH DATE AND TIME HELPERS
// ============================================================================
/** 'YYYY-MM-DD' of an instant in Bangladesh, whatever zone the device uses. */
export const dhakaDay = (value) => new Date(value).toLocaleDateString('en-CA', { timeZone: APP_TIME_ZONE });




// CODE SEGMENT 274 - turning a typed date and time into the format the API needs.
/** 'YYYY-MM-DD' + 'HH:MM' in Bangladesh → ISO string for the API, or null if incomplete. */
export function dhakaToIso(day, time) {
  const at = new Date(`${day}T${time}:00+06:00`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}




/** 'HH:MM' + minutes → 'HH:MM', or null when it runs past midnight. */
export function endTime(start, minutes) {
  const [h, m] = String(start).split(':').map(Number);
  const total = h * 60 + m + Number(minutes);
  if (!Number.isFinite(total) || total >= 24 * 60) return null;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}






// ============================================================================
// TIME PICKER (HOUR, MINUTE, AM / PM)
// CODE SEGMENT 275 - a time input: <TimePicker id="x" value={time} onChange={setTime} labels={{ hour, minute, ampm }} />.
// ============================================================================
/**
 * Start time as Hour / Minute / AM-PM dropdowns. The browser's own time box shows 24-hour
 * or AM/PM depending on the computer's settings, which made 4:30 PM easy to enter as AM.
 * value/onChange use 'HH:MM' (24-hour), which is what the API stores.
 */
export function TimePicker({ id, value, onChange, labels }) {
  const [h24, m] = String(value || '10:00').split(':').map(Number);
  const hour12 = h24 % 12 || 12;
  const pm = h24 >= 12;
  const emit = (h, min, isPm) => onChange(`${String((h % 12) + (isPm ? 12 : 0)).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  const box = 'min-w-0 flex-1 !pl-3 !pr-7 !bg-[position:right_0.5rem_center]';


  // What is shown on the screen.
  return (
    <div className="flex gap-1.5" role="group" aria-labelledby={`${id}-label`}>
      <Select id={id} aria-label={labels.hour} value={hour12} onChange={(e) => emit(Number(e.target.value), m, pm)} className={box}>
        {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => <option key={h} value={h}>{localDigits(String(h))}</option>)}
      </Select>

      {/* Dropdown: its value is kept in `m`. */}
      <Select aria-label={labels.minute} value={m} onChange={(e) => emit(hour12, Number(e.target.value), pm)} className={box}>
        {Array.from({ length: 60 }, (_, x) => x).map((x) => <option key={x} value={x}>{localDigits(String(x).padStart(2, '0'))}</option>)}
      </Select>
      <Select aria-label={labels.ampm} value={pm ? 'PM' : 'AM'} onChange={(e) => emit(hour12, m, e.target.value === 'PM')} className={box}>
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </Select>
    </div>
  );
}
