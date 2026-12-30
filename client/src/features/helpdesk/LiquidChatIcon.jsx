/**
 * OWNER: Hemel Uddin Chowdhury (22299367)
 * FEATURE: ⑥ AI Assistant & Help Desk
 * PURPOSE: Liquid-filled chatbot bubble icon (MI-10).
 *          - Rest: 1/3 amber fill, completely still.
 *          - Hover / focus: rises to 2/3.
 *          - Opening: fills to top (600ms) then X shows; panel opens immediately.
 *          - Closing: drains back to 1/3 (220ms).
 *          Respects prefers-reduced-motion. Unique clipPath ID via useId().
 */
import { useId } from 'react';






// ============================================================================
// CHAT ICON THAT FILLS UP (ONLY DECORATION)
// ============================================================================
const BUBBLE_PATH = 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z';




export default function LiquidChatIcon({ open = false, engaged = false, className = 'h-6 w-6' }) {
  const clipId = useId();

  // How far down the liquid's surface sits: 1 = full, 9 = two-thirds, 15 = one-third.
  const offsetY = open ? 1 : engaged ? 9 : 15;
  const offsetX = open || engaged ? -24 : 0; // one wave passes as the level rises
  const duration = open ? '600ms' : '220ms';


  // What is shown on the screen.
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <path d={BUBBLE_PATH} />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        <path
          d="M0 0q6-2.4 12 0t12 0 12 0 12 0v26H0z"
          fill="#F0B429"
          style={{
            transform: `translate(${offsetX}px, ${offsetY}px)`,
            transition: `transform ${duration} cubic-bezier(0.22, 1, 0.36, 1)`,
          }}
        />
      </g>

      <path
        d={BUBBLE_PATH}
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
