// ============================================================================
// LOGO DRAWING
// ============================================================================
/**
 * OWNER: Common (shared by all members)
 * PURPOSE: The Alokdaar brand mark — "Prodip book": a lamp flame (আলো, light) rising
 *          from an open book (education). Source + concepts: docs/brand/.
 *          `onDark` lifts the tile one shade so it stays visible on the forest sidebar.
 */
export default function BrandMark({ size = 28, onDark = false, className, title }) {


  // What is shown on the screen.
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <rect width="64" height="64" rx="16" fill={onDark ? '#2C3B26' : '#1F2A22'} />
      <path d="M32 9C38.5 17 41.5 23.5 37.6 29.6C35.6 32.6 28.4 32.6 26.4 29.6C22.5 23.5 25.5 17 32 9Z" fill="#F0B429" />
      <path d="M32 18.5C34.8 22.4 35.8 25.5 34.2 28C33.2 29.5 30.8 29.5 29.8 28C28.2 25.5 29.2 22.4 32 18.5Z" fill="#FFF4D6" />
      <path d="M9 37C17 33.2 25 34 32 39.5V52.5C25 47.6 17 47 9 50Z" fill="#A9C89A" />
      <path d="M55 37C47 33.2 39 34 32 39.5V52.5C39 47.6 47 47 55 50Z" fill="#E3EEDB" />
      <path d="M32 39.5V52.5" stroke={onDark ? '#2C3B26' : '#1F2A22'} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
