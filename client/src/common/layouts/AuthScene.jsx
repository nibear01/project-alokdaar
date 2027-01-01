/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Animated background for the sign-in screens — a 2D Bangladesh scene drawn
 *          entirely in code (SVG + CSS keyframes in index.css, no video or images):
 *          a kite and birds over drifting clouds, a school with a waving flag, swaying
 *          trees and paddy rows, a nouka on the river, a rickshaw on the road and
 *          students walking to class, with study doodles floating in the air.
 *
 * Line-art style in the brand palette: ink lines at low opacity, cream fills, a few
 * amber/leaf accents. Purely decorative (aria-hidden).
 *
 * Moving parts carry their resting position in the SVG `transform` attribute and the
 * motion in CSS (`.scene-*`, with --y / --dur / --delay variables). Under
 * prefers-reduced-motion the animations stop and everything sits at its resting place.
 */
import { useEffect, useState } from 'react';






// ============================================================================
// COLOURS AND LINE STYLE
// ============================================================================
const INK = '#1F2A22';
const LINE = { stroke: INK, strokeOpacity: 0.28, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' };
const PAPER = '#FBF9F3';




/** CSS custom properties for a moving part. */
const vars = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [`--${k}`, v]));






// ============================================================================
// SKY: CLOUDS, BIRDS, KITE
// ============================================================================
function Cloud({ x, y, s = 1, dur, delay }) {
  return (
    <g className="scene-drift" transform={`translate(${x} ${y})`} style={vars({ y: `${y}px`, dur, delay })}>
      <path transform={`scale(${s})`} d="M10 46c-14 0-14-22 2-22 0-16 22-22 32-10 6-14 32-14 36 4 16-2 22 18 8 28z" {...LINE} fill={PAPER} />
    </g>
  );
}




function Birds({ x, y, dur, delay }) {


  // What is shown on the screen.
  return (
    <g className="scene-drift" transform={`translate(${x} ${y})`} style={vars({ y: `${y}px`, dur, delay })}>
      {[[0, 0], [26, 10], [50, -4]].map(([bx, by], i) => (
        <path key={i} className="scene-flap" style={{ animationDelay: `${-i * 0.25}s` }}
          d={`M${bx} ${by}q7 -8 14 0q7 -8 14 0`} {...LINE} strokeOpacity={0.4} />
      ))}
    </g>
  );
}




function Kite({ x, y }) {


  // What is shown on the screen.
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="scene-kite">
        <path d="M0 -34 L24 0 L0 40 L-24 0 Z" {...LINE} fill="#FCEFD0" />
        <path d="M0 -34 V40 M-24 0 H24" {...LINE} />
        <path className="scene-tail" d="M0 40 q-10 18 2 30 q12 14 -2 30 q-12 14 2 28" {...LINE} />

        {/* string down to the ground */}
        <path d="M0 40 Q 40 260 -70 440" {...LINE} strokeOpacity={0.14} strokeDasharray="4 8" />
      </g>
    </g>
  );
}






// ============================================================================
// GROUND: TREES, SCHOOL, FIELDS, RIVER
// ============================================================================
// Every function below draws one thing. x and y are its place, s is its size.
function Tree({ x, y = 700, s = 1, delay = '0s' }) {


  // What is shown on the screen.
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="scene-sway" style={{ animationDelay: delay }}>
        <path d="M0 0 V-70 M0 -40 l-16 -16 M0 -52 l14 -14" {...LINE} />
        <path d="M-46 -78c-14-30 18-52 36-38 6-26 46-26 50 2 28-4 36 34 12 44 6 26-30 36-44 18-16 18-52 6-48-14-18 0-22-12-6-12z"
          {...LINE} fill="#E3EEDB" fillOpacity={0.7} />
      </g>
    </g>
  );
}




function Palm({ x, y = 700, s = 1, delay = '0s' }) {


  // What is shown on the screen.
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="scene-sway" style={{ animationDelay: delay }}>
        <path d="M0 0 q-6 -60 8 -130" {...LINE} />
        <path d="M8 -130 q-40 -10 -64 16 M8 -130 q-30 -34 -60 -30 M8 -130 q10 -40 40 -46 M8 -130 q40 -10 60 14 M8 -130 q34 6 48 38" {...LINE} />
      </g>
    </g>
  );
}




function School({ x, y = 700 }) {


  // What is shown on the screen.
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 0 V-110 H220 V0" {...LINE} fill={PAPER} />
      <path d="M-14 -110 L110 -170 L234 -110 Z" {...LINE} fill="#FCEFD0" fillOpacity={0.8} />
      <circle cx="110" cy="-136" r="12" {...LINE} />
      <path d="M110 -136 v-7 M110 -136 h6" {...LINE} />

      {/* The same block repeated for each item of this list. */}
      {[24, 72, 136, 184].map((wx) => <rect key={wx} x={wx} y="-86" width="22" height="26" rx="3" {...LINE} />)}
      <path d="M90 0 V-46 a20 20 0 0 1 40 0 V0" {...LINE} />
      <path d="M-30 0 H250" {...LINE} />

      {/* flag: green field, red disc */}
      <path d="M200 -126 V-250" {...LINE} strokeOpacity={0.45} />
      <g transform="translate(201 -250)">
        <g className="scene-flag">
          <rect width="46" height="28" rx="2" fill="#006A4E" fillOpacity={0.75} />
          <circle cx="20" cy="14" r="8" fill="#F42A41" fillOpacity={0.75} />
        </g>
      </g>
    </g>
  );
}




// Rice plants: 3 rows, each a little shifted.
function Paddy({ x, y, w }) {
  const rows = [];

  for (let r = 0; r < 3; r += 1) {
    for (let i = 0; i < w / 26; i += 1) {
      const px = x + i * 26 + (r % 2) * 13;
      const py = y + r * 16;
      rows.push(<path key={`${r}-${i}`} d={`M${px} ${py} q-4 -10 -2 -16 M${px} ${py} q4 -10 2 -16`} {...LINE} strokeOpacity={0.2} />);
    }
  }

  return <g>{rows}</g>;
}




function River() {


  // What is shown on the screen.
  return (
    <g>
      <path d="M1040 900 C 1120 820 1250 790 1380 770 S 1560 740 1600 736 V900 Z" fill="#E3EEDB" fillOpacity={0.55} />
      <path d="M1040 900 C 1120 820 1250 790 1380 770 S 1560 740 1600 736" {...LINE} />
      {[[1200, 840, 90], [1330, 812, 120], [1470, 790, 80], [1260, 872, 140], [1450, 850, 100]].map(([wx, wy, ww], i) => (
        <path key={i} className="scene-water" style={{ animationDelay: `${-i * 0.7}s` }}
          d={`M${wx} ${wy} h${ww}`} {...LINE} strokeOpacity={0.22} strokeDasharray="14 12" />
      ))}

      {/* nouka: drifts along the river and bobs */}
      <g transform="translate(1330 805)">
        <g className="scene-boat">
          <path d="M-60 0 Q0 26 60 0 Q 30 8 0 8 Q -30 8 -60 0 Z" {...LINE} fill={PAPER} />
          <path d="M-40 2 q40 -26 80 0" {...LINE} />
          <path d="M8 -2 V-70" {...LINE} />
          <path d="M8 -68 Q 44 -40 10 -10 Z" {...LINE} fill="#FCEFD0" />
          <path d="M-30 -4 l-34 -34" {...LINE} strokeOpacity={0.4} />
        </g>
      </g>
    </g>
  );
}






// ============================================================================
// MOVING THINGS: RICKSHAW, STUDENTS, SMALL DRAWINGS
// ============================================================================
function Rickshaw() {
  const wheel = (cx, r) => (
    <g transform={`translate(${cx} ${-r})`}>
      <g className="scene-wheel">
        <circle r={r} {...LINE} fill={PAPER} />
        <path d={`M${-r} 0 H${r} M0 ${-r} V${r} M${-r * 0.7} ${-r * 0.7} L${r * 0.7} ${r * 0.7} M${-r * 0.7} ${r * 0.7} L${r * 0.7} ${-r * 0.7}`} {...LINE} strokeOpacity={0.2} />
      </g>
    </g>
  );


  // What is shown on the screen.
  return (
    // Rides to the right: back wheel + passenger seat under the hood, driver up front.
    <g className="scene-ride" transform="translate(520 864)" style={vars({ y: '864px', dur: '38s', delay: '-14s' })}>
      {wheel(0, 19)}
      {wheel(118, 15)}

      {/* passenger seat and painted hood */}
      <path d="M-24 -40 H28 M0 -19 V-40 M-22 -40 v-14 M28 -40 L84 -46" {...LINE} />
      <path d="M-30 -40 Q -30 -104 34 -88 L 30 -42 Z" {...LINE} fill="#F0B429" fillOpacity={0.55} />
      <path d="M-14 -50 q20 -34 40 -30" {...LINE} strokeOpacity={0.2} />

      {/* driver's frame, fork and handlebar */}
      <path d="M84 -46 L118 -15 M110 -60 L118 -15 M104 -62 h12" {...LINE} />

      {/* driver leaning into the pedals */}
      <circle cx="96" cy="-96" r="8" {...LINE} fill={PAPER} />
      <path d="M90 -88 L82 -50 M88 -78 L108 -62" {...LINE} />
      <path className="scene-leg" style={{ transformOrigin: '82px -50px' }} d="M82 -50 L94 -28 L90 -16" {...LINE} />
      <path className="scene-leg scene-leg-2" style={{ transformOrigin: '82px -50px' }} d="M82 -50 L76 -28 L84 -16" {...LINE} />
    </g>
  );
}




// A student on a bicycle. dir 1 rides to the right, -1 to the left.
function Student({ x, y = 852, dir = 1, dur, delay, bag = '#A9C89A' }) {


  // What is shown on the screen.
  return (
    <g className={dir > 0 ? 'scene-ride' : 'scene-ride-back'} transform={`translate(${x} ${y})`} style={vars({ y: `${y}px`, dur, delay })}>
      <g transform={`scale(${dir} 1)`}>
        <circle cx="0" cy="-58" r="8" {...LINE} fill={PAPER} />
        <path d="M0 -50 V-22" {...LINE} />
        <rect x="-13" y="-48" width="10" height="20" rx="3" {...LINE} fill={bag} fillOpacity={0.6} />
        <path className="scene-arm" d="M0 -44 l8 12" {...LINE} />
        <path className="scene-leg" d="M0 -22 l-7 22" {...LINE} />
        <path className="scene-leg scene-leg-2" d="M0 -22 l7 22" {...LINE} />
      </g>
    </g>
  );
}




function Doodle({ x, y, kind, delay }) {
  // The small floating drawings: choose one with kind="book".
  const shapes = {
    plane: <path d="M0 0 L40 -14 L20 14 L16 2 Z M16 2 L40 -14" {...LINE} fill={PAPER} />,
    book: <path d="M0 0 q14 -8 28 0 q14 -8 28 0 v-30 q-14 -8 -28 0 q-14 -8 -28 0 Z M28 0 v-30" {...LINE} fill={PAPER} />,
    cap: <path d="M0 -10 L26 -22 L52 -10 L26 2 Z M12 -5 v12 q14 8 28 0 v-12 M52 -10 v16" {...LINE} fill={PAPER} />,
    pencil: <path d="M0 0 L36 -36 l8 8 L8 8 Z M0 0 l-4 12 l12 -4" {...LINE} fill={PAPER} />,
    taka: <g><circle cx="16" cy="-16" r="16" {...LINE} fill="#FCEFD0" /><text x="16" y="-10" textAnchor="middle" fontSize="18" fill={INK} fillOpacity={0.4}>৳</text></g>,
  };

  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="scene-bob" style={{ animationDelay: delay }}>{shapes[kind]}</g>
    </g>
  );
}






// ============================================================================
// PUT THE WHOLE PICTURE TOGETHER
// CODE SEGMENT 173 - know if the screen is small: a media query inside a hook.
// ============================================================================
/** On phones the card covers the middle of the scene, so show its left side instead
 *  (school, flag, trees and the students walking by). */
function useNarrow() {
  const query = '(max-width: 640px)';
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);


  // Runs once, when this appears on the screen. The returned function cleans up.
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setNarrow(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return narrow;
}




export default function AuthScene() {
  const narrow = useNarrow();


  // What is shown on the screen.
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1600 900"
      preserveAspectRatio={narrow ? 'xMinYMax slice' : 'xMidYMax slice'} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="scene-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F6F3EA" />
          <stop offset="1" stopColor="#EEF3E6" />
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#scene-sky)" />

      {/* sun */}
      <g transform="translate(1380 150)">
        <circle r="54" fill="#F0B429" fillOpacity={0.16} />
        <g className="scene-spin">
          {Array.from({ length: 12 }, (_, i) => (
            <path key={i} d="M0 -72 V-88" transform={`rotate(${i * 30})`} {...LINE} stroke="#F0B429" strokeOpacity={0.45} />
          ))}
        </g>
      </g>

      <Cloud x={160} y={110} s={1.2} dur="140s" delay="-20s" />
      <Cloud x={700} y={70} s={0.9} dur="110s" delay="-70s" />
      <Cloud x={1100} y={190} s={1.4} dur="170s" delay="-110s" />
      <Cloud x={420} y={230} s={0.8} dur="125s" delay="-40s" />
      <Birds x={300} y={170} dur="60s" delay="-10s" />
      <Birds x={900} y={120} dur="75s" delay="-45s" />
      <Kite x={1180} y={250} />

      {/* far hills */}
      <path d="M0 640 C 200 560 360 600 520 590 S 860 540 1040 600 S 1400 560 1600 610 V700 H0 Z" fill="#E3EEDB" fillOpacity={0.6} />
      <path d="M0 640 C 200 560 360 600 520 590 S 860 540 1040 600 S 1400 560 1600 610" {...LINE} strokeOpacity={0.16} />

      {/* ground line and paddy */}
      <path d="M0 700 H1600" {...LINE} strokeOpacity={0.22} />
      <Paddy x={20} y={728} w={360} />
      <Paddy x={760} y={728} w={260} />

      <School x={120} />
      <Tree x={420} s={1.1} delay="-1s" />
      <Palm x={520} s={1} delay="-2s" />
      <Tree x={1010} s={0.9} delay="-3s" />
      <Tree x={1110} s={1.25} delay="-0.5s" />
      <Palm x={1500} s={1.1} delay="-1.5s" />
      <Tree x={40} s={0.8} delay="-2.5s" />

      <River />

      {/* road */}
      <path d="M0 864 H1040" {...LINE} strokeOpacity={0.3} />
      <path d="M0 882 H1040" {...LINE} strokeOpacity={0.14} strokeDasharray="26 22" />
      <Rickshaw />
      <Student x={260} dur="70s" delay="-20s" />
      <Student x={300} dur="70s" delay="-23s" bag="#F0B429" />
      <Student x={760} dir={-1} dur="85s" delay="-50s" />

      {/* study doodles floating in the air */}
      <Doodle x={90} y={330} kind="plane" delay="0s" />
      <Doodle x={1460} y={360} kind="book" delay="-2s" />
      <Doodle x={1290} y={470} kind="cap" delay="-4s" />
      <Doodle x={250} y={470} kind="pencil" delay="-1s" />
      <Doodle x={1520} y={250} kind="taka" delay="-3s" />
      <Doodle x={400} y={290} kind="taka" delay="-5s" />
    </svg>
  );
}
