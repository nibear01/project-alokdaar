/**
 * OWNER: Common (shared by all members)
 * PURPOSE: React error boundary so a single screen rendering error never blanks
 *          the whole app (UX-05). Resets automatically when `resetKey` (route
 *          pathname) changes, and offers "Try again" / "Go home".
 */
import { Component } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Icon from './Icon.jsx';






// ============================================================================
// WHAT THE USER SEES WHEN A PAGE CRASHES
// ============================================================================
function ErrorFallback({ onRetry, fullScreen = false }) {
  const { t } = useTranslation();


  // What is shown on the screen.
  return (
    <div
      role="alert"
      className={fullScreen
        ? 'flex min-h-screen items-center justify-center bg-cream px-4 py-12'
        : 'mx-auto flex max-w-lg flex-col items-center justify-center px-4 py-16 text-center'}
    >
      {/* Block "This page ran into a problem". */}
      <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 text-center shadow-card">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-danger-soft text-danger" aria-hidden>
          <Icon name="alert" className="h-5 w-5" />
        </span>
        <h2 className="mt-4 font-display text-xl font-semibold text-forest">{t('boundary.title')}</h2>
        <p className="mt-2 text-sm text-muted">{t('boundary.body')}</p>

        {/* The part that shows "Try again". */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full bg-forest px-4 py-2 text-sm font-medium text-white transition hover:bg-forest-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf focus-visible:ring-offset-2"
          >
            {t('actions.retry')}
          </button>

          {/* The part that shows "Go home". */}
          <Link
            to="/"
            onClick={onRetry}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-control px-4 py-2 text-sm font-medium text-forest transition hover:bg-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf focus-visible:ring-offset-2"
          >
            {t('boundary.goHome')}
          </Link>
        </div>
      </div>
    </div>
  );
}






// ============================================================================
// CATCH THE CRASH
// ============================================================================
// A page's code failed to download (offline, or a new version was deployed). React.lazy
// remembers the failure, so only a reload can recover.
// Must be a class: React can catch rendering errors only in a class component.
const CHUNK_ERROR = /dynamically imported module|importing a module script failed|unable to preload/i;




export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, chunk: false };
    this.reset = this.reset.bind(this);
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, chunk: CHUNK_ERROR.test(error?.message || '') };
  }

  componentDidCatch(error) {
    // Keep a console trace for debugging without exposing stack traces in UI.
    console.error('[ErrorBoundary]', error);
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  reset() {
    if (this.state.chunk) { window.location.reload(); return; }
    this.setState({ hasError: false });
  }

  render() {
    if (this.state.hasError) {
      return <ErrorFallback onRetry={this.reset} fullScreen={this.props.fullScreen} />;
    }
    return this.props.children;
  }
}
