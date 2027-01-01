/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Design tokens from docs/DESIGN.md §1 + the Figma boards
 *          (cream background, deep-green chrome, amber CTAs, sage accents).
 */
/** @type {import('tailwindcss').Config} */
export default {



  // ==========================================================================
  // COLOURS, FONTS AND SHADOW OF THE WHOLE APP
  // CODE SEGMENT 326 - a new colour: add it under colors, then use it as bg-name, text-name or border-name.
  // ==========================================================================
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        cream: '#F6F3EA',
        surface: '#FFFFFF',
        line: '#E7E2D6',
        control: '#8A8C80',
        muted: '#5A5E55',
        forest: { DEFAULT: '#1F2A22', 2: '#2C3B26' },
        sage: { DEFAULT: '#A9C89A', soft: '#E3EEDB', deep: '#7FA86A' },
        leaf: '#3F6A2D',
        amber: { DEFAULT: '#F0B429', dark: '#D69E1E', soft: '#FCEFD0', ink: '#855C00' },
        danger: { DEFAULT: '#B4372B', soft: '#F9E1DE' },
        info: { DEFAULT: '#2F5A9E', soft: '#DDE8F7' },
        map: { 0: '#E3EDD9', 1: '#C7DDB8', 2: '#A9C89A', 3: '#7FA86A', 4: '#4A7A35', 5: '#1F2A22' },
      },
      fontFamily: {
        sans: ['Inter', '"Hind Siliguri"', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', '"Hind Siliguri"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: { card: '0 1px 2px rgba(31,42,34,0.04)' },
    },
  },
  plugins: [],
};
