/**
 * Google Gemini wrapper (ARCHITECTURE §5.8) behind one boundary with a timeout.
 * Dev fallback (no GEMINI_API_KEY): callers build deterministic answers from the
 * retrieved context instead, so the assistant and reviewer run without a key.
 *
 * Model choice: GEMINI_MODEL if set, else Google's rolling `gemini-flash-latest`
 * alias. Google retires model names (gemini-2.0-flash was shut down on
 * 1 June 2026, which silently broke the assistant), so if the chosen model
 * answers 404 we ask the API which models exist, switch to the newest Flash
 * model that supports generateContent, and log the switch once.
 */

const API = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_MODEL = 'gemini-flash-latest';

let activeModel = null; // resolved model id, cached for the process

export function isConfigured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

export function currentModel() {
  return activeModel || process.env.GEMINI_MODEL || DEFAULT_MODEL;
}

/** Error with the HTTP status and Google's own message (never the key). */
async function httpError(res, what) {
  let detail = '';
  try { detail = (await res.json())?.error?.message || ''; } catch { /* not JSON */ }
  const e = new Error(`Gemini ${what} HTTP ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`);
  e.status = res.status;
  return e;
}

/**
 * Pick the best available Flash text model from the API's list: stable before
 * preview, full before lite, newest version first. Returns null if none.
 */
export function pickFlashModel(models) {
  const usable = models
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((id) => /flash/.test(id) && !/image|tts|audio|live|embed|thinking|exp/.test(id));
  if (!usable.length) return null;
  const version = (id) => Number(id.match(/(\d+(?:\.\d+)?)/)?.[1] ?? 0);
  const rank = (id) => [
    /latest/.test(id) ? 0 : 1, // a rolling alias, when offered, is the safest
    /preview/.test(id) ? 1 : 0,
    /lite/.test(id) ? 1 : 0,
    -version(id),
  ];
  return usable.sort((a, b) => {
    const ra = rank(a); const rb = rank(b);
    for (let i = 0; i < ra.length; i += 1) if (ra[i] !== rb[i]) return ra[i] - rb[i];
    return a.localeCompare(b);
  })[0];
}

async function listModels() {
  const res = await fetch(`${API}/models?pageSize=200&key=${process.env.GEMINI_API_KEY}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw await httpError(res, 'list models');
  return (await res.json()).models || [];
}

async function callModel(model, prompt, system) {
  return fetch(`${API}/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      // Newer Flash models "think" first and those tokens count against this cap, so leave room.
      generationConfig: { temperature: 0.4, maxOutputTokens: 4096 },
    }),
    signal: AbortSignal.timeout(20_000),
  });
}

/** One-shot text generation. Throws on HTTP/parse errors — callers catch and log. */
export async function generate(prompt, { system } = {}) {
  let model = currentModel();
  let res = await callModel(model, prompt, system);

  if (res.status === 404) {
    const replacement = pickFlashModel(await listModels());
    if (!replacement || replacement === model) throw await httpError(res, `model "${model}"`);
    console.warn(`[gemini] model "${model}" is not available; using "${replacement}" instead. Set GEMINI_MODEL to pin one.`);
    model = replacement;
    res = await callModel(model, prompt, system);
  }
  if (!res.ok) throw await httpError(res, `model "${model}"`);

  activeModel = model;
  const json = await res.json();
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') ?? '';
  if (!text) throw new Error(`Gemini model "${model}" returned no text (finish reason: ${json.candidates?.[0]?.finishReason || 'none'})`);
  return text.trim();
}
