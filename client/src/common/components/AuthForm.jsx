/**
 * OWNER: Common (sign in / sign up / verify email)
 * PURPOSE: The shared look of the auth cards, taken from the verify-email code
 *          boxes: centred display-font heading that turns red on an error, large
 *          inputs with a 2px border and a soft green focus ring (red when
 *          invalid), and a footer under a divider for the "other page" link.
 *          The page frame and background animation stay in layouts/AuthLayout.jsx.
 */
import { forwardRef } from 'react';
import { Input, PasswordInput, cx } from './ui.jsx';
import Icon from './Icon.jsx';






// ============================================================================
// TITLE
// ============================================================================
export function AuthHeader({ title, subtitle, invalid = false }) {


  // What is shown on the screen.
  return (
    <div className="text-center">
      <h1 className={cx('font-display text-2xl font-semibold transition-colors', invalid && 'text-danger')}>{title}</h1>
      {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
    </div>
  );
}






// ============================================================================
// INPUT BOXES
// ============================================================================
/** Border, size and focus ring shared by every auth input (and the code boxes). */
export const authInputClass = (invalid) => cx(
  '!rounded-2xl !border-2 !py-3 !text-base transition-colors focus:!ring-4',
  invalid
    ? '!border-danger !bg-danger-soft/40 !text-danger focus:!border-danger focus:!ring-danger/15'
    : 'focus:!border-leaf focus:!ring-leaf/15',
);




export const AuthInput = forwardRef(function AuthInput({ invalid, className, ...rest }, ref) {
  return <Input ref={ref} aria-invalid={invalid || undefined} className={cx(authInputClass(invalid), className)} {...rest} />;
});

export const AuthPassword = forwardRef(function AuthPassword({ invalid, className, ...rest }, ref) {
  return <PasswordInput ref={ref} aria-invalid={invalid || undefined} className={cx(authInputClass(invalid), className)} {...rest} />;
});






// ============================================================================
// LABEL, INPUT AND ERROR TOGETHER
// CODE SEGMENT 140 - a field on a login-style page.
// ============================================================================
/** Label + control + one line under it: the red error, or else the hint. */
export function AuthField({ label, htmlFor, error, hint, extra, children }) {


  // What is shown on the screen.
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-sm font-medium">{label}</label>
        {extra}
      </div>
      {children}

      {/* Checked from top to bottom: `error` → `hint`. */}
      {error ? (
        <p className="mt-1.5 flex items-center gap-1 text-sm font-medium text-danger" role="alert">
          <Icon name="alert" className="h-3.5 w-3.5 shrink-0" /> {error}
        </p>
      ) : hint ? <p className="mt-1.5 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}






// ============================================================================
// BOTTOM LINE OF THE CARD
// ============================================================================
/** The bottom strip under a full-width divider, like the code page's "Resend code". */
export function AuthFooter({ children }) {
  return (
    <div className="-mx-7 mt-6 border-t border-line px-7 pt-5 text-center text-sm sm:-mx-8 sm:px-8">
      {children}
    </div>
  );
}
