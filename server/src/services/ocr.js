/**
 * OCR wrapper (ARCHITECTURE §5.4): Google Vision DOCUMENT_TEXT_DETECTION behind a
 * service boundary with timeout. Dev fallback (no key): deterministic fields built
 * from the student's own profile so the pipeline runs end-to-end — matching values
 * unless the uploaded file name contains "mismatch", which perturbs one field per
 * kind so the H1-4 confirm flow and the admin mismatch queue can be demoed.
 */
import { DISTRICTS } from '../lib/districts.js';






// ============================================================================
// WHICH FIELDS EACH DOCUMENT HAS
// CODE SEGMENT 428 - a new document kind: add its fields here, a block in parseFields(), the kind in
//          documents/schemas.js, and the DB enum document_kind in a new migration.
// ============================================================================
const FIELD_LABELS = {
  // The birth_certificate slot also takes an NID: both identify the student.
  birth_certificate: ['full_name', 'birth_certificate_no', 'date_of_birth', 'father_name', 'mother_name'],
  transcript: ['full_name', 'cgpa', 'institution'],
  income_certificate: ['full_name', 'monthly_income', 'issuing_office'],
  institution_id: ['full_name', 'institution', 'student_id_no'],
};






// ============================================================================
// WHICH OCR ENGINE RUNS
// ============================================================================
/**
 * Which OCR engine runs (OCR_PROVIDER in .env):
 *   vision    — Google Vision (needs GOOGLE_VISION_API_KEY + billing on the GCP project)
 *   tesseract — free, local, no account (tesseract.js; English + Bangla)
 *   dev       — no real OCR; fields built from the profile (demo only)
 * Unset: vision if a key is present, otherwise dev.
 */
export function provider() {
  const p = (process.env.OCR_PROVIDER || '').trim().toLowerCase();
  if (p === 'vision' || p === 'tesseract') return p;
  if (p === 'dev') return process.env.NODE_ENV === 'production' ? 'none' : 'dev';
  if (process.env.GOOGLE_VISION_API_KEY) return 'vision';
  return process.env.NODE_ENV === 'production' ? 'none' : 'dev';
}




export function isConfigured() {
  const p = provider();
  return p !== 'dev' && p !== 'none';
}

/* ── Tesseract (local) ─────────────────────────────────────────────── */






// ============================================================================
// FREE LOCAL ENGINE (TESSERACT)
// ============================================================================
// One worker for the whole process: loading the language models takes a few
// seconds, recognising a page after that is ~1–3 s. Models are downloaded once
// (internet needed the first time) and cached in server/.ocr-cache.
let workerPromise = null;




async function tesseractWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const path = await import('path');
      const { fileURLToPath } = await import('url');
      const cachePath = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../.ocr-cache');

      // errorHandler: without it tesseract.js re-throws a failed job (e.g. the
      // language download when offline) as an uncaught error and kills the API.
      return createWorker(['eng', 'ben'], 1, {
        cachePath,
        errorHandler: (e) => console.warn('[ocr] tesseract job failed:', e?.message || e),
      });
    })().catch((e) => {
      workerPromise = null; // let the next document retry
      throw e;
    });
  }

  return workerPromise;
}






// ============================================================================
// ONLY OPEN SAFE LINKS
// ============================================================================
// A link to an inside address (like 127.0.0.1) could make our server read its own private network.
function isPrivateIpv4(a, b) {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}




/**
 * Validate a URL is http(s) and does not point at loopback, private, link-local,
 * or cloud-metadata hosts (guards both document registration and OCR fetches).
 */
export function isSafeHttpUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;

  // 1. It must be a real http or https address.
  let parsed;

  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;

  // 2. It must not point to this computer or to the cloud's internal address.
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog'
  ) {
    return false;
  }

  // 3. It must not be a private network address (IPv4, then IPv6).
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);

  if (ipv4) {
    const octets = ipv4.slice(1).map(Number);
    if (octets.some((n) => n > 255)) return false;
    return !isPrivateIpv4(octets[0], octets[1]);
  }

  if (host.includes(':')) {
    if (host === '::1' || host === '::' || host === '0:0:0:0:0:0:0:1' || host === '0:0:0:0:0:0:0:0') {
      return false;
    }
    if (/^fe[89ab][0-9a-f]?:/i.test(host) || /^f[cd][0-9a-f]{2}:/i.test(host)) {
      return false;
    }
    const mappedHex = host.match(/^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);

    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      return !isPrivateIpv4((hi >> 8) & 0xff, hi & 0xff);
    }

    const mappedDotted = host.match(/^::(?:ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i);

    if (mappedDotted) {
      const octets = mappedDotted.slice(1).map(Number);
      if (octets.some((n) => n > 255)) return false;
      return !isPrivateIpv4(octets[0], octets[1]);
    }
  }

  return true;
}






// ============================================================================
// READ THE TEXT OF EVERY PAGE
// ============================================================================
async function tesseractText(fileUrl) {
  if (!isSafeHttpUrl(fileUrl)) throw new Error('Blocked unsafe OCR URL');
  const res = await fetch(fileUrl, { signal: AbortSignal.timeout(20_000) });

  // Check first: stop with an error if this is wrong.
  if (!res.ok) throw new Error(`Image fetch HTTP ${res.status}`);
  const image = Buffer.from(await res.arrayBuffer());
  const worker = await tesseractWorker();
  const { data } = await worker.recognize(image);
  return data.text || '';
}




/**
 * Read page after page (multi-page PDFs: the final CGPA is usually on the last
 * page). Page 1 failing is an error; a later page failing means the document
 * has no more pages, so stop there.
 */
async function readPages(urls, readOne) {
  const texts = [];

  for (let i = 0; i < urls.length; i += 1) {
    try {
      texts.push(await readOne(urls[i]));
    } catch (e) {
      // Check first: stop with an error if this is wrong.
      if (i === 0) throw e;
      break;
    }
  }

  return texts.join('\n\n');
}




/** Warm the local engine at startup so the first upload isn't slow (no-op otherwise). */
export function warmUp() {
  const p = provider();

  if (p === 'none') {
    console.warn('[ocr] OCR is not configured in production (dev fallback is disabled) — uploads will go straight to manual review.');
    return;
  }

  if (p !== 'tesseract') return;
  tesseractWorker()
    .then(() => console.log('[ocr] tesseract ready (eng+ben)'))
    .catch((e) => console.warn('[ocr] tesseract failed to load:', e.message));
}






// ============================================================================
// GOOGLE VISION ENGINE
// ============================================================================
/** Pull raw text via the Vision REST API (API-key auth). */
async function visionText(fileUrl) {
  if (!isSafeHttpUrl(fileUrl)) throw new Error('Blocked unsafe OCR URL');

  const res = await fetch(
    `https://vision.googleapis.com/v1/images:annotate?key=${process.env.GOOGLE_VISION_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            image: { source: { imageUri: fileUrl } },
            features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
          },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
    },
  );

  // Check first: stop with an error if this is wrong.
  if (!res.ok) throw new Error(`Vision HTTP ${res.status}`);
  const json = await res.json();
  const r = json.responses?.[0];
  if (r?.error) throw new Error(r.error.message || 'Vision error');
  return r?.fullTextAnnotation?.text || '';
}






// ============================================================================
// READ DATES, DISTRICTS AND IDENTITY FIELDS
// ============================================================================
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';




const toAsciiDigits = (s) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));




const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];




// CODE SEGMENT 429 - understand a date in many formats.
/** "15 Mar 2004", "15/03/2004", "15-03-2004", "2004-03-15" → "2004-03-15". */
export function parseDate(raw) {
  if (!raw) return undefined;
  const s = toAsciiDigits(String(raw)).trim();

  // Three ways to write a date: 2024-01-31, 31/01/2024 or 31 Jan 2024.
  let y; let m; let d;
  let r = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);

  if (r) [, y, m, d] = r;
  else if ((r = s.match(/(\d{1,2})[-/.\s](\d{1,2})[-/.\s](\d{4})/))) [, d, m, y] = r;
  else if ((r = s.match(/(\d{1,2})[\s\-/.]*([a-z]{3})[a-z]*[\s\-/.,]*(\d{4})/i))) {
    [, d, , y] = r;
    m = MONTHS.indexOf(r[2].toLowerCase()) + 1;
    if (!m) return undefined;
  } else return undefined;

  const year = +y;
  const month = +m;
  const day = +d;
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900) return undefined;

  // A date such as 31 February does not exist, and a date in the future is wrong too.
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    date > new Date()
  ) {
    return undefined;
  }

  return date.toISOString().slice(0, 10);
}




/** First of the 64 districts named in `text` (English or Bangla). */
export function findDistrict(text) {
  if (!text) return undefined;
  const lower = text.toLowerCase();
  let best;

  for (const [en, bn] of DISTRICTS) {
    for (const name of [en.toLowerCase(), bn]) {
      const i = lower.indexOf(name);
      if (i >= 0 && (!best || i < best.i)) best = { i, en };
    }
  }

  return best?.en;
}




/**
 * NID or birth certificate → identity fields for first-login setup.
 * English labels are preferred; Bangla labels (পিতা, মাতা, জন্ম তারিখ…) are the fallback.
 */
export function parseIdentity(rawText) {
  const text = toAsciiDigits(rawText);
  const out = {};

  // National ID or birth certificate?
  const nid = /national\s*id|\bnid\b|জাতীয়\s*পরিচয়/i.test(text);
  out.id_kind = nid ? 'nid' : 'birth_certificate';


  // Finds the text that comes after a label such as "Father's name:".
  const value = (re) => {
    const v = text.match(re)?.[1]?.split(/\s{2,}|\s+[^\s:]+\s*:/)[0]?.trim();
    return v && v.length >= 2 ? v : undefined;
  };


  out.father_name = value(/(?:father'?s?\s*name|father|পিতার\s*নাম|পিতা)\s*[:\-]\s*(.+)/i);
  out.mother_name = value(/(?:mother'?s?\s*name|mother|মাতার\s*নাম|মাতা)\s*[:\-]\s*(.+)/i);
  out.date_of_birth = parseDate(value(/(?:date\s*of\s*birth|birth\s*date|d\.?\s*o\.?\s*b\.?|জন্ম\s*তারিখ)\s*[:\-]?\s*(.+)/i));

  // An ID number has exactly 10, 13 or 17 digits. Anything else was read wrongly.
  const idNo = text.match(/(?:id\s*no|nid\s*no|national\s*id\s*(?:no|number)|এনআইডি|পরিচয়পত্র\s*নম্বর)\.?\s*[:\-]?\s*([0-9][0-9\s]{8,20}[0-9])/i)?.[1]
    || text.match(/(?:birth\s*(?:certificate|reg(?:istration)?)\s*(?:no|number)|জন্ম\s*নিবন্ধন\s*নম্বর)\.?\s*[:\-]?\s*([0-9][0-9\s]{8,20}[0-9])/i)?.[1];
  const digits = idNo?.replace(/\s/g, '');
  if (digits && [10, 13, 17].includes(digits.length)) out[nid ? 'nid_no' : 'birth_certificate_no'] = digits;

  const address = value(/(?:permanent\s*address|present\s*address|address|place\s*of\s*birth|ঠিকানা|জন্মস্থান)\s*[:\-]\s*([^\n]+(?:\n[^\n:]+)?)/i);
  out.district = findDistrict(address) || findDistrict(text);
  out.upazila = value(/(?:upazila|thana|উপজেলা|থানা)\s*[:\-]\s*([^,;\n]+)/i);

  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}






// ============================================================================
// READ THE FIELDS OF EACH DOCUMENT
// ============================================================================
/** Best-effort field extraction from raw OCR text, per document kind. */
/**
 * The student's final CGPA. A grade sheet repeats "CGPA" after every semester
 * (the first is often 0.00 when early courses were withdrawn), so take the LAST
 * cumulative value in reading order, not the first. Falls back to the last GPA
 * when the sheet never says CGPA.
 */
export function finalCgpa(text) {
  const grab = (re) => [...text.matchAll(re)].map((m) => Number(m[1])).filter((n) => n >= 0 && n <= 5);
  const cgpa = grab(/\bcgpa\b\s*[:\-]?\s*([0-5](?:\.\d{1,2})?)(?![\d.])/gi);
  if (cgpa.length) return cgpa[cgpa.length - 1];
  const gpa = grab(/\bgpa\b\s*[:\-]?\s*([0-5](?:\.\d{1,2})?)(?![\d.])/gi);
  return gpa.length ? gpa[gpa.length - 1] : undefined;
}




/**
 * Extract the holder's full name from OCR text, preferring the English "Name:" line
 * (even when NID photo borders/signature noise appear before it on the same line)
 * BEFORE falling back to Bangla "নাম:". Bold Bangla names on BD NIDs are sometimes
 * misread as Latin gibberish (e.g. "CRN VPN a") by Tesseract eng+ben, whereas the
 * English "Name:" line right below it usually reads cleanly.
 */
function extractFullName(text, cutAtNextLabel) {
  const clean = (v) => {
    const out = cutAtNextLabel(v)?.replace(/^[\s|[\]{}()_~`"'.,;:—–\-•]+|[\s|[\]{}_~`"'.,;:—–\-•]+$/g, '').trim();
    return out && out.length >= 2 ? out : undefined;
  };


  const BAD_NAME_PREFIX = /\b(?:father|mother|husband|wife|spouse|guardian|parent|program|programme|course|department|dept|faculty|university|college|school|institute|institution|board|exam|bank|office|company|organization|organisation|district|division|village|post|road|file|last|sur|nick|middle)(?:'s|’s|s)?\s*$/i;


  const pickFrom = (re, skipBadPrefix = false) => {
    // Do this for every m in `text.matchAll(re`.
    for (const m of text.matchAll(re)) {
      if (skipBadPrefix) {
        const lineStart = text.lastIndexOf('\n', m.index) + 1;
        const before = text.slice(lineStart, m.index).trim();
        if (BAD_NAME_PREFIX.test(before)) continue;
      }

      const val = clean(m[1]);
      if (val) return val;
    }

    return undefined;
  };


  // 1. Start-of-line English "Name:" / "Student Name:" / "Candidate Name:" (allowing leading photo/border noise)
  const enStart = pickFrom(/(?:^|\n)[\s|[\]()•—–\-]*(?:student'?s?\s+|candidate'?s?\s+|applicant'?s?\s+)?name\s*[:;\-]\s*(.+)/gi);
  if (enStart) return enStart;

  // 2. Mid-line English "Name:" (e.g. NID photo artifact or signature text on the same row), skipping parent/program names
  const enMid = pickFrom(/(?<![a-z'’])name\s*[:;\-]\s*(.+)/gi, true);
  if (enMid) return enMid;

  // 3. Fallback: Bangla "নাম:" — prefer a value that actually contains Bangla script if multiple exist
  const bnMatches = [...text.matchAll(/(?:^|\n)[\s|[\]()•—–\-]*(?:ছাত্র|শিক্ষার্থী|পরীক্ষার্থী)?\s*(?:র\s*)?নাম\s*[:;\-]\s*(.+)/g)]
    .map((m) => clean(m[1]))
    .filter(Boolean);
  return bnMatches.find((v) => /[\u0980-\u09FF]/.test(v)) || bnMatches[0];
}




export function parseFields(kind, text) {
  const fields = {};

  // Real certificates often put two labels on one line ("Name: X   PROGRAM: Y"),
  // so a value stops where the next "Label:" begins.
  // Cut at the single word before the next colon, then drop trailing words that
  // belong to a multi-word label ("Date of Birth:", "Father's Name:").
  const LABEL_WORDS = /^(date|of|father'?s|mother'?s|program|programme|session|roll|reg|registration|student|id|no\.?|number|issue|issued|by|department|dept|faculty|semester|term|year|birth|class|group|level|course)$/i;


  const cutAtNextLabel = (v) => {
    if (!v) return undefined;
    const parts = v.split(/\s+[^\s:]+\s*:/);
    const words = parts[0].trim().split(/\s+/);

    // only when another label followed on this line — "Test Student" alone stays whole
    if (parts.length > 1) while (words.length > 1 && LABEL_WORDS.test(words[words.length - 1])) words.pop();
    return words.join(' ').trim();
  };


  // Helper: the text behind a label, up to the next label.
  const line = (re) => cutAtNextLabel(text.match(re)?.[1]) || undefined;

  fields.full_name = extractFullName(text, cutAtNextLabel);

  // Every kind of document has its own fields. A new kind: copy one of these blocks.
  if (kind === 'birth_certificate') {
    fields.birth_certificate_no = line(/(?:birth\s*(?:certificate|reg(?:istration)?)\s*(?:no|number)\.?|No)\s*[:\-]?\s*([0-9]{10,20})/i);
    Object.assign(fields, parseIdentity(text));
    if (fields.nid_no) delete fields.birth_certificate_no;
  }

  if (kind === 'transcript') {
    fields.cgpa = finalCgpa(text);
    fields.institution = line(/(?:college|university|institution|school)\s*[:\-]\s*(.+)/i);
  }

  if (kind === 'income_certificate') {
    const inc = line(/(?:monthly\s*income|income)\s*[:\-]?\s*(?:৳|tk\.?|bdt)?\s*([\d,]+(?:\.\d{1,2})?)/i);
    fields.monthly_income = inc ? Number(inc.replace(/,/g, '')) : undefined;
    fields.issuing_office = line(/(?:issued\s*by|office)\s*[:\-]\s*(.+)/i);
  }

  if (kind === 'institution_id') {
    fields.institution = line(/(?:college|university|institution|school)\s*[:\-]\s*(.+)/i);
    fields.student_id_no = line(/(?:id|roll)\s*(?:no|number)?\.?\s*[:\-]?\s*([A-Za-z0-9\-/]{4,30})/i);
  }

  for (const k of Object.keys(fields)) if (fields[k] === undefined) delete fields[k];
  return fields;
}






// ============================================================================
// DEMO MODE WITHOUT REAL OCR
// ============================================================================
/** Deterministic dev extraction built from profile values (see module docblock). */
function devExtract(kind, fileName, profile) {
  const wantMismatch = /mismatch/i.test(fileName || '');
  const fields = {};

  for (const f of FIELD_LABELS[kind]) {
    if (f === 'full_name') fields.full_name = profile.name;
    if (f === 'cgpa' && profile.cgpa != null) fields.cgpa = Number(profile.cgpa);
    if (f === 'institution' && profile.institution) fields.institution = profile.institution;
    if (f === 'monthly_income' && profile.monthly_income != null) {
      fields.monthly_income = Number(profile.monthly_income);
    }
    if (f === 'birth_certificate_no') fields.birth_certificate_no = '20042693417000123';

    // Sample identity values so setup can be demoed without a real OCR engine.
    if (f === 'date_of_birth') fields.date_of_birth = profile.date_of_birth || '2004-03-15';
    if (f === 'father_name') fields.father_name = profile.father_name || 'Abdul Karim';
    if (f === 'mother_name') fields.mother_name = profile.mother_name || 'Rahima Begum';
    if (f === 'issuing_office') fields.issuing_office = 'Union Parishad Office';
    if (f === 'student_id_no') fields.student_id_no = 'ID-2026-0418';
  }

  if (wantMismatch) {
    if (fields.cgpa != null) fields.cgpa = Math.max(0, Number(fields.cgpa) - 0.5);
    else if (fields.monthly_income != null) fields.monthly_income = Number(fields.monthly_income) + 2500;
    else if (fields.full_name) fields.full_name = `${fields.full_name} Khan`;
  }

  return fields;
}






// ============================================================================
// MAIN FUNCTION
// ============================================================================
/**
 * Extract OCR fields for a document.
 * @returns {{ provider: 'google_vision'|'tesseract'|'dev', fields: object, text?: string }}
 */
export async function extract({ kind, fileUrl, fileUrls, fileName, profile }) {
  const urls = fileUrls?.length ? fileUrls : [fileUrl].filter(Boolean);

  // Placeholder dev URLs (no Cloudinary) can't be fetched — keep the dev path for them.
  const realFile = urls.length > 0 && !urls[0].includes('dev.alokdaar.local');
  const engine = provider();

  if (engine === 'vision' && realFile) {
    const text = await readPages(urls, visionText);
    return { provider: 'google_vision', fields: parseFields(kind, text), text };
  }

  if (engine === 'tesseract' && realFile) {
    const text = await readPages(urls, tesseractText);
    return { provider: 'tesseract', fields: parseFields(kind, text), text };
  }

  if (engine === 'none') {
    return { provider: 'none', fields: {} };
  }
  return { provider: 'dev', fields: devExtract(kind, fileName, profile) };
}






// ============================================================================
// COMPARE WITH THE STUDENT'S PROFILE
// ============================================================================
/**
 * Compare OCR fields to the student's stored profile (users + latest academic/household).
 * Returns [{ field, document_value, profile_value, resolution: null }] — empty when all match.
 * Numeric tolerance: cgpa ±0.01; income exact to the taka. Names compared case/space-insensitively.
 */
export function compareToProfile(kind, fields, profile) {
  const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

  // What the profile says for each field.
  const expectations = {
    full_name: profile.name,
    date_of_birth: profile.date_of_birth || undefined,
    cgpa: profile.cgpa != null ? Number(profile.cgpa) : undefined,
    institution: profile.institution,
    monthly_income: profile.monthly_income != null ? Number(profile.monthly_income) : undefined,
  };

  const mismatches = [];

  for (const [field, profileValue] of Object.entries(expectations)) {
    const docValue = fields[field];
    if (docValue === undefined || profileValue === undefined || profileValue === null) continue;
    let same;

    // Compare: a small rounding difference in the CGPA is fine, and capital letters do not matter in text.
    if (field === 'cgpa') same = Math.abs(Number(docValue) - Number(profileValue)) <= 0.01;
    else if (field === 'monthly_income') same = Math.round(Number(docValue)) === Math.round(Number(profileValue));
    else same = norm(docValue) === norm(profileValue);
    if (!same) {
      mismatches.push({ field, document_value: docValue, profile_value: profileValue, resolution: null });
    }
  }

  return mismatches;
}
