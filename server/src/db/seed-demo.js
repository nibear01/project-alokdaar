/**
 * OWNER: Common (shared by all members) — demo data for the frontend (FRONTEND_PLAN P5)
 *
 * Fills a dev database with realistic data so every screen has something to show:
 * programmes across districts, students with profiles / records / vault documents,
 * applications in every status, ranking weights, an interview, and confirmed
 * donations. Everything except user rows goes through the real HTTP API, so all
 * business rules (eligibility, Σ=100 weights, IPN-gated funds…) still apply.
 *
 * Usage (API must be running):  npm run dev:server   then   npm run db:seed:demo
 * Idempotent: exits early when the demo programmes already exist.
 * Refuses to run in production.
 */
import { pool } from '../config/db.js';
import { hashPassword } from '../utils/crypto.js';
import { signAccessToken } from '../utils/tokens.js';

if (process.env.NODE_ENV === 'production') {
  console.error('[seed-demo] refusing to run in production');
  process.exit(1);
}






// ============================================================================
// SETTINGS AND HELPERS
// ============================================================================
const API = process.env.SEED_API_URL || 'http://localhost:4000/api';
const PASSWORD = process.env.SEED_PASSWORD || 'Alokdaar123!dev';
const DAY = 86400000;




const inDays = (n) => new Date(Date.now() + n * DAY).toISOString();




const sleep = (ms) => new Promise((r) => setTimeout(r, ms));




// Uses the real API instead of direct SQL, so the demo data follows the same rules as a real user.
async function call(token, method, path, body, attempt = 1) {
  let res;

  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    // network blip (e.g. the dev server restarting under --watch) — retry
    if (attempt >= 5) throw e;
    await sleep(1500 * attempt);
    return call(token, method, path, body, attempt + 1);
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const e = new Error(`${method} ${path} → ${res.status} ${data?.code}: ${data?.error}`);
    e.code = data?.code;
    throw e;
  }

  return data;
}




/** Insert (or reuse) a verified user and mint an access token for it. */
// Makes a user who can log in at once, without the email code.
async function ensureUser({ name, email, role, phone }) {
  const hash = await hashPassword(PASSWORD);

  await pool.query(
    `INSERT INTO users (name, email, password_hash, role, phone, email_verified)
     VALUES ($1, $2, $3, $4, $5, TRUE) ON CONFLICT (email) DO NOTHING`,
    [name, email, hash, role, phone ?? null],
  );

  const { rows } = await pool.query('SELECT id, name, role FROM users WHERE email = $1', [email]);
  const user = rows[0];
  return { ...user, token: signAccessToken(user) };
}




const STATEMENT = (name, goal) =>
  `My name is ${name}. I am the first person in my family to reach this level of study. ` +
  `My father works long hours and my mother manages our home and a small vegetable plot. ` +
  `This scholarship would let me stay in the hostel near campus instead of travelling three hours every day. ` +
  `I want to become ${goal} and come back to my district to help other students from families like mine. ` +
  `I keep my attendance high and I tutor younger students in my village on weekends.`;






// ============================================================================
// DEMO PROGRAMMES
// ============================================================================
// ── Programmes ─────────────────────────────────────────────────────────────
const RANGPUR_DIV = ['Rangpur', 'Kurigram', 'Nilphamari', 'Lalmonirhat', 'Gaibandha', 'Dinajpur', 'Thakurgaon', 'Panchagarh'];
const ALL_DOCS = ['birth_certificate', 'transcript', 'income_certificate', 'institution_id'];




// CODE SEGMENT 343 - more demo data: copy one entry and give it a new key.
const PROGRAMS = [
  {
    key: 'stem', owner: 'shikkha',
    title: "Rural Girls' STEM Scholarship 2026",
    description: 'Shikkha Trust supports girls from rural Rangpur division who have completed HSC in a science group and have been admitted to a public university or polytechnic. The stipend covers hostel fees and study materials for twelve months and is paid to the student\'s own bKash or bank account each month.',
    criteria: { min_cgpa: 3.0, max_household_income: 15000, districts: RANGPUR_DIV, education_levels: ['undergraduate'] },
    total_fund: 1440000, amount_per_student: 36000, seats: 12, required_docs: ALL_DOCS,
    deadline: inDays(6), location_district: 'Kurigram', education_level: 'undergraduate',
  },
  {
    key: 'hsc', owner: 'rahman',
    title: 'HSC Merit-cum-Need Grant',
    description: 'A one-time grant from the Rahman Family Foundation for strong HSC students from low-income families in Sylhet and beyond. Covers admission fees and the first semester of books.',
    criteria: { min_cgpa: 3.5, min_gpa: 4.38, max_household_income: 25000 }, // open to all levels → CGPA (/4) and GPA (/5)
    total_fund: 1250000, amount_per_student: 25000, seats: 50, required_docs: ['transcript', 'income_certificate'],
    deadline: inDays(18), location_district: 'Sylhet', education_level: 'hsc',
  },
  {
    key: 'firstgen', owner: 'shikkha',
    title: 'University First-Gen Stipend',
    description: 'For students who are the first in their family to attend university. ৳5,000 a month for two years, paid directly to the student — no agent, no cash handling.',
    criteria: { min_cgpa: 2.75, max_household_income: 20000, education_levels: ['undergraduate'] },
    total_fund: 3000000, amount_per_student: 120000, seats: 25, required_docs: ['transcript', 'income_certificate'],
    deadline: inDays(23), location_district: 'Rangpur', education_level: 'undergraduate',
  },
  {
    key: 'diploma', owner: 'rahman',
    title: 'Diploma Engineering Support Fund',
    description: 'Nationwide support for polytechnic and diploma engineering students: tuition, lab fees and a toolkit allowance.',
    criteria: { min_cgpa: 2.5, education_levels: ['diploma', 'undergraduate'] },
    total_fund: 800000, amount_per_student: 20000, seats: 40, required_docs: ['transcript'],
    deadline: inDays(30), location_district: 'Dhaka', education_level: 'diploma',
  },
  {
    key: 'coastal', owner: 'shikkha',
    title: 'Coastal Schools Transport Grant',
    description: 'Boat and bus fares for students in coastal Barishal division whose schools are cut off during the monsoon.',
    criteria: { districts: ['Barishal', 'Bhola', 'Patuakhali', 'Barguna', 'Pirojpur', 'Jhalokathi'] },
    total_fund: 480000, amount_per_student: 8000, seats: 60, required_docs: ['institution_id'],
    deadline: inDays(41), location_district: 'Barishal', education_level: 'hsc',
  },
  {
    key: 'flood', owner: 'shikkha',
    title: 'Flood Recovery Book Fund',
    description: 'Textbooks and stationery for 600 students in Kurigram who lost everything in the August floods.',
    criteria: {},
    total_fund: 600000, amount_per_student: 1000, seats: 600, required_docs: [],
    deadline: inDays(12), location_district: 'Kurigram', education_level: 'hsc',
  },
];






// ============================================================================
// DEMO STUDENTS AND DONORS
// ============================================================================
// ── Students ───────────────────────────────────────────────────────────────
// docs: kinds uploaded to the vault. apply: programme keys to submit to.
const STUDENTS = [
  { email: 'student@alokdaar.local', name: 'Demo Student (Nusrat Jahan)', district: 'Kurigram', upazila: 'Sadar', level: 'undergraduate', inst: 'Begum Rokeya University, Rangpur', terms: [[3.62, 92], [3.78, 94]], hh: [5, 1, 7000], docs: ['birth_certificate', 'transcript', 'income_certificate'], apply: ['firstgen', 'flood'], goal: 'a software engineer' },
  { email: 'tania@alokdaar.local', name: 'Tania Chakma', district: 'Rangamati', upazila: 'Kaptai', level: 'undergraduate', inst: 'Chittagong University', terms: [[3.55, 96], [3.67, 97]], hh: [6, 1, 9000], docs: ALL_DOCS, apply: ['firstgen', 'diploma'], goal: 'a civil engineer' },
  { email: 'rakib@alokdaar.local', name: 'Rakib Hasan', district: 'Rangpur', upazila: 'Mithapukur', level: 'undergraduate', inst: 'Begum Rokeya University, Rangpur', terms: [[3.4, 88], [3.5, 89]], hh: [5, 1, 8000], docs: ALL_DOCS, apply: ['stem', 'firstgen'], goal: 'a physics teacher' },
  { email: 'sumaiya@alokdaar.local', name: 'Sumaiya Akter', district: 'Gaibandha', upazila: 'Sundarganj', level: 'undergraduate', inst: 'Rangpur Government College', terms: [[3.3, 90], [3.42, 91]], hh: [7, 2, 12000], docs: ALL_DOCS, apply: ['stem'], goal: 'a doctor' },
  { email: 'arif@alokdaar.local', name: 'Md. Arif Hossain', district: 'Kurigram', upazila: 'Ulipur', level: 'undergraduate', inst: 'Kurigram Government College', terms: [[3.2, 85], [3.33, 86]], hh: [4, 1, 6000], docs: ALL_DOCS, apply: ['stem', 'firstgen', 'flood'], goal: 'an agricultural officer' },
  { email: 'fahim@alokdaar.local', name: 'Fahim Rahman', district: 'Nilphamari', upazila: 'Saidpur', level: 'undergraduate', inst: 'Saidpur College', terms: [[3.4, 80], [3.25, 78]], hh: [5, 2, 14000], docs: ALL_DOCS, apply: ['stem'], goal: 'an electrical engineer' },
  { email: 'mitu@alokdaar.local', name: 'Mitu Roy', district: 'Lalmonirhat', upazila: 'Patgram', level: 'undergraduate', inst: 'Carmichael College', terms: [[3.8, 95], [3.86, 96]], hh: [4, 1, 10000], docs: ALL_DOCS, apply: ['stem', 'firstgen'], goal: 'a chemist' },
  { email: 'shapla@alokdaar.local', name: 'Shapla Khatun', district: 'Kurigram', upazila: 'Chilmari', level: 'undergraduate', inst: 'Begum Rokeya University, Rangpur', terms: [[3.1, 93], [3.15, 92]], hh: [8, 1, 5500], docs: ALL_DOCS, apply: ['stem', 'flood'], goal: 'a nurse' },
  { email: 'jannat@alokdaar.local', name: 'Jannatul Ferdous', district: 'Dinajpur', upazila: 'Birganj', level: 'undergraduate', inst: 'Hajee Danesh University', terms: [[3.45, 87], [3.52, 90]], hh: [5, 1, 11000], docs: ALL_DOCS, apply: ['stem', 'firstgen'], goal: 'a software engineer' },
  { email: 'rubel@alokdaar.local', name: 'Rubel Mia', district: 'Barishal', upazila: 'Bakerganj', level: 'hsc', inst: 'Barishal Zilla School', terms: [[4.83, 94], [4.92, 95]], hh: [6, 1, 9500], docs: ALL_DOCS, apply: ['hsc', 'coastal'], goal: 'a marine engineer' },
  { email: 'priya@alokdaar.local', name: 'Priya Das', district: 'Sylhet', upazila: 'Beanibazar', level: 'hsc', inst: 'MC College, Sylhet', terms: [[4.5, 91], [4.58, 92]], hh: [5, 1, 16000], docs: ALL_DOCS, apply: ['hsc'], goal: 'a lawyer' },
  { email: 'sabbir@alokdaar.local', name: 'Sabbir Ahmed', district: 'Bhola', upazila: 'Char Fasson', level: 'hsc', inst: 'Bhola Government College', terms: [[4.42, 82], [4.5, 84]], hh: [7, 1, 7500], docs: ALL_DOCS, apply: ['hsc', 'coastal'], goal: 'a fisheries scientist' },
  { email: 'nadia@alokdaar.local', name: 'Nadia Islam', district: 'Dhaka', upazila: 'Keraniganj', level: 'diploma', inst: 'Dhaka Polytechnic Institute', terms: [[3.3, 89], [3.4, 90]], hh: [4, 2, 22000], docs: ALL_DOCS, apply: ['diploma'], goal: 'a mechanical engineer' },
  { email: 'imran@alokdaar.local', name: 'Imran Hossain', district: 'Noakhali', upazila: 'Companiganj', level: 'diploma', inst: 'Feni Polytechnic Institute', terms: [[3.0, 79], [2.8, 72]], hh: [6, 1, 8000], docs: ALL_DOCS, apply: ['diploma'], goal: 'an electrician' },
];




const DONORS = [
  ['Sabrina Chowdhury', 'sabrina.c@example.com', 5000],
  ['Ferdous Islam', 'ferdous@example.com', 2000],
  ['Tanvir Alam', 'tanvir@example.com', 10000],
  ['Anonymous', 'anon1@example.com', 1000, true],
  ['Lubna Haque', 'lubna@example.com', 500],
  ['Kamal Uddin', 'kamal@example.com', 25000],
  ['Anonymous', 'anon2@example.com', 3000, true],
  ['Rina Begum', 'rina@example.com', 1500],
];






// ============================================================================
// CREATE EVERYTHING, STEP BY STEP
// ============================================================================
async function main() {
  const marker = await pool.query("SELECT 1 FROM donations WHERE donor_email = 'kamal@example.com' LIMIT 1");

  if (marker.rows.length) {
    console.log('[seed-demo] demo data already complete — nothing to do');
    return;
  }

  await call(null, 'GET', '/health').catch(() => {
    throw new Error(`API not reachable at ${API} — start it with "npm run dev:server" first`);
  });

  // Users
  const admin = await ensureUser({ role: 'admin', name: 'Demo Admin', email: 'admin@alokdaar.local' });

  const providers = {
    shikkha: await ensureUser({ role: 'provider', name: 'Demo Provider (Shikkha Trust)', email: 'provider@alokdaar.local' }),
    rahman: await ensureUser({ role: 'provider', name: 'Rahman Family Foundation', email: 'rahman@alokdaar.local' }),
  };

  const students = [];
  for (const s of STUDENTS) {
    students.push({ ...s, user: await ensureUser({ role: 'student', name: s.name, email: s.email, phone: '+8801700000000' }) });
  }
  console.log(`[seed-demo] users ready: ${students.length} students, 2 providers`);

  // Programmes → publish
  const prog = {};

  for (const p of PROGRAMS) {
    const { key, owner, ...body } = p;
    const existing = await pool.query('SELECT id, status FROM programs WHERE title = $1 AND provider_id = $2', [p.title, providers[owner].id]);
    let id = existing.rows[0]?.id;

    if (!id) {
      const created = await call(providers[owner].token, 'POST', '/programs', body);
      id = created.program?.id ?? created.id;
    }

    if (!existing.rows[0] || existing.rows[0].status === 'draft') {
      await call(providers[owner].token, 'POST', `/programs/${id}/publish`);
    }
    prog[key] = { id: Number(id), owner };
  }

  console.log(`[seed-demo] ${PROGRAMS.length} programmes published`);

  // Student profiles, records, vault
  const adminDocs = [];

  for (const s of students) {
    const t = s.user.token;

    // Re-runs: a profile the student has since changed (via an approved request) is left alone.
    await call(t, 'PUT', '/me/profile', { district: s.district, upazila: s.upazila, education_level: s.level, institution: s.inst })
      .catch((e) => { if (e.code !== 'NEEDS_APPROVAL') throw e; });
    const [t1, t2] = s.terms;
    await call(t, 'POST', '/me/academic', { term: '2025-fall', cgpa: t1[0], attendance_pct: t1[1], institution: s.inst });
    await call(t, 'POST', '/me/academic', { term: '2026-spring', cgpa: t2[0], attendance_pct: t2[1], institution: s.inst });
    await call(t, 'POST', '/me/household', { family_size: s.hh[0], earners: s.hh[1], monthly_income: s.hh[2], source: 'Self-declared' });

    // Do this for every kind in `s.docs`.
    for (const kind of s.docs) {
      try {
        const doc = await call(t, 'POST', '/documents', {
          kind, file_name: `${kind}.pdf`, mime_type: 'application/pdf', file_size_bytes: 180000,
          file_url: `https://example.org/demo/${s.user.id}/${kind}.pdf`,
        });

        adminDocs.push(doc.document?.id ?? doc.id);
      } catch (e) {
        // Checks. The function stops here with an error if one fails: DOCUMENT_EXISTS.
        if (e.code !== 'DOCUMENT_EXISTS') throw e; // re-run: keep the existing upload
      }
    }
  }

  await sleep(1500); // let the dev OCR pass settle
  let verified = 0;
  for (const id of adminDocs) {
    try { await call(admin.token, 'POST', `/documents/${id}/verify`, {}); verified++; } catch { /* still processing / action required — leave pending */ }
  }
  console.log(`[seed-demo] profiles + records ready; ${verified}/${adminDocs.length} vault docs verified`);

  // Applications: draft → statement → submit
  const appIds = {}; // `${email}:${key}` → application id

  for (const s of students) {
    for (const key of s.apply) {
      const prior = await pool.query(
        "SELECT id FROM applications WHERE student_id = $1 AND program_id = $2 AND status NOT IN ('draft','withdrawn')",
        [s.user.id, prog[key].id],
      );

      if (prior.rows[0]) { appIds[`${s.email}:${key}`] = Number(prior.rows[0].id); continue; }

      try {
        const draft = await call(s.user.token, 'POST', '/discovery/applications', { program_id: prog[key].id });
        const id = draft.application?.id ?? draft.id;
        await call(s.user.token, 'PATCH', `/discovery/applications/${id}`, { statement: STATEMENT(s.name.replace(/.*\((.*)\)/, '$1'), s.goal) });
        await call(s.user.token, 'POST', `/discovery/applications/${id}/submit`);
        appIds[`${s.email}:${key}`] = Number(id);
      } catch (e) {
        console.log(`[seed-demo]   skip ${s.name} → ${key}: ${e.code || e.message}`);
      }
    }
  }

  console.log(`[seed-demo] ${Object.keys(appIds).length} applications submitted`);

  // Provider decisions on the STEM programme (Naved's review queue demo)
  const shikkha = providers.shikkha.token;
  await call(shikkha, 'PUT', `/programs/${prog.stem.id}/weights`, { merit: 32, need: 45, attendance: 23 });
  await call(shikkha, 'PUT', `/programs/${prog.firstgen.id}/weights`, { merit: 40, need: 40, attendance: 20 });
  const id = (email, key) => appIds[`${email}:${key}`];


  const decide = async (appId, body) => {
    if (!appId) return;
    try { await call(shikkha, 'POST', `/applications/${appId}/decide`, body); } catch (e) { console.log(`[seed-demo]   decide ${appId}: ${e.code}`); }
  };


  // First-Gen: approve Rakib so he shows as duplicate-aid in STEM
  await decide(id('rakib@alokdaar.local', 'firstgen'), { decision: 'approve', message: 'Congratulations!' });
  await decide(id('tania@alokdaar.local', 'firstgen'), { decision: 'shortlist' });
  await decide(id('student@alokdaar.local', 'firstgen'), { decision: 'shortlist' });

  // STEM
  await decide(id('mitu@alokdaar.local', 'stem'), { decision: 'shortlist' });
  await decide(id('arif@alokdaar.local', 'stem'), { decision: 'shortlist' });
  await decide(id('jannat@alokdaar.local', 'stem'), { decision: 'approve', message: 'Welcome to the 2026 cohort.' });
  await decide(id('fahim@alokdaar.local', 'stem'), { decision: 'waitlist', position: 1 });
  await decide(id('shapla@alokdaar.local', 'stem'), { decision: 'reject', remarks: 'Statement does not show a science-group HSC.' });

  // Flood fund: approve Nusrat so her dashboard shows aid
  await decide(id('student@alokdaar.local', 'flood'), { decision: 'approve' });
  await decide(id('arif@alokdaar.local', 'flood'), { decision: 'approve' });

  // Interviews: weekly slots + one scheduled interview for Nusrat (student view demo)
  for (const weekday of [0, 2, 4]) {
    await call(shikkha, 'POST', `/programs/${prog.firstgen.id}/slots`, { weekday, start_time: '10:00', end_time: '13:00', duration_minutes: 30 }).catch(() => {});
    await call(shikkha, 'POST', `/programs/${prog.stem.id}/slots`, { weekday, start_time: '10:00', end_time: '13:00', duration_minutes: 30 }).catch(() => {});
  }

  const slot = new Date(Date.now() + 3 * DAY);
  slot.setUTCHours(5, 0, 0, 0); // 11:00 Dhaka

  for (const [email, key, offsetH] of [['student@alokdaar.local', 'firstgen', 0], ['mitu@alokdaar.local', 'stem', 1]]) {
    const appId = id(email, key);
    if (!appId) continue;
    const when = new Date(slot.getTime() + offsetH * 3600000).toISOString();
    await call(shikkha, 'POST', `/applications/${appId}/interview`, { slot_start: when, mode: 'online', notes: 'Bring your HSC transcript.' })
      .catch((e) => console.log(`[seed-demo]   interview ${appId}: ${e.code}`));
  }

  // Donations (guest + Nusrat), confirmed through the dev IPN simulator
  const targets = [prog.stem.id, prog.stem.id, prog.hsc.id, prog.firstgen.id, prog.coastal.id, prog.flood.id, prog.stem.id, null];
  let confirmed = 0;

  for (let i = 0; i < DONORS.length; i++) {
    const [donor_name, donor_email, amount, anonymous] = DONORS[i];

    const order = await call(null, 'POST', '/donations/order', {
      program_id: targets[i], amount, tip_amount: Math.round(amount * 0.05),
      recurring: i % 3 === 0, anonymous: Boolean(anonymous), donor_name, donor_email,
    });

    await call(null, 'POST', `/donations/${order.donation_id}/dev-confirm`);
    confirmed++;
  }

  const nusrat = students[0].user.token;

  for (const [pid, amount, recurring] of [[prog.flood.id, 1000, false], [prog.stem.id, 500, true]]) {
    const order = await call(nusrat, 'POST', '/donations/order', { program_id: pid, amount, tip_amount: 0, recurring });
    await call(null, 'POST', `/donations/${order.donation_id}/dev-confirm`);
    confirmed++;
  }

  console.log(`[seed-demo] ${confirmed} donations confirmed`);
  console.log(`[seed-demo] done — sign in as student@ / provider@ / admin@alokdaar.local (password: SEED_PASSWORD or the README default)`);
}




main()
  .catch((e) => {
    console.error("[seed-demo] failed:", e.message, e.cause ?? "");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
