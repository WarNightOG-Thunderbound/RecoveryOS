// AI backend — BYOK provider queue + built-in free fallback.
// Users can paste free API keys from any OpenAI-compatible provider (Menu → AI settings).
// Keys live ONLY in localStorage ('on_ai_keys') — never synced to Firebase.
// Falls back gracefully: returns null on total failure so callers can use local logic.

const TIMEOUT = 25000;
const KEY_STORE = 'on_ai_keys';

// OpenAI-compatible free-tier providers. `key: true` = user must supply a key.
export const AI_PROVIDERS = [
  { id: 'groq', name: 'Groq', endpoint: 'https://api.groq.com/openai/v1/chat/completions', model: 'openai/gpt-oss-120b', key: true, signup: 'https://console.groq.com/keys', note: 'Fastest — free tier, no card' },
  { id: 'gemini', name: 'Google Gemini', endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: 'gemini-2.5-flash', key: true, signup: 'https://aistudio.google.com/apikey', note: 'Free tier via Google AI Studio — vision capable', vision: true },
  { id: 'openrouter', name: 'OpenRouter', endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'meta-llama/llama-3.3-70b-instruct:free', key: true, signup: 'https://openrouter.ai/keys', note: 'Many :free models behind one key' },
  { id: 'cerebras', name: 'Cerebras', endpoint: 'https://api.cerebras.ai/v1/chat/completions', model: 'llama-3.3-70b', key: true, signup: 'https://cloud.cerebras.ai/', note: 'Very fast inference, free tier' },
  { id: 'github', name: 'GitHub Models', endpoint: 'https://models.github.ai/inference/chat/completions', model: 'openai/gpt-4o-mini', key: true, signup: 'https://github.com/settings/tokens', note: 'Use a GitHub personal access token' },
  { id: 'mistral', name: 'Mistral', endpoint: 'https://api.mistral.ai/v1/chat/completions', model: 'mistral-small-latest', key: true, signup: 'https://console.mistral.ai/', note: 'Free experiment tier' },
  { id: 'nvidia', name: 'NVIDIA NIM', endpoint: 'https://integrate.api.nvidia.com/v1/chat/completions', model: 'meta/llama-3.3-70b-instruct', key: true, signup: 'https://build.nvidia.com/', note: 'Free dev keys' },
  // hosted gateway — our Cloudflare Worker pool, no key needed (used before built-in fallback)
  { id: 'gateway', name: 'MaHaHealthHub AI (hosted)', endpoint: 'https://recoveryos-ai.warnightog-thunderbound.workers.dev/v1/chat/completions', model: 'auto', key: false, signup: '', note: 'Hosted pool — works with zero setup', vision: true },
  // built-in fallback — no key needed
  { id: 'pollinations', name: 'Pollinations (built-in)', endpoint: 'https://text.pollinations.ai/openai', model: 'openai', key: false, signup: '', note: 'Default free fallback — no setup needed' },
];

export function getAiKeys() {
  try { return JSON.parse(localStorage.getItem(KEY_STORE) || '{}'); } catch (e) { return {}; }
}
export function setAiKey(providerId, key) {
  const k = getAiKeys();
  if (key && key.trim()) k[providerId] = key.trim(); else delete k[providerId];
  localStorage.setItem(KEY_STORE, JSON.stringify(k));
}
export function whichProvidersReady() {
  const k = getAiKeys();
  return AI_PROVIDERS.filter(p => !p.key || k[p.id]);
}

async function callProvider(p, messages, maxTokens) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const headers = { 'content-type': 'application/json' };
    const keys = getAiKeys();
    if (p.key && keys[p.id]) headers.authorization = 'Bearer ' + keys[p.id];
    const r = await fetch(p.endpoint, {
      method: 'POST', headers,
      body: JSON.stringify({ model: p.model, messages, max_tokens: maxTokens }),
      signal: ctrl.signal,
    });
    if (!r.ok) return null;
    const j = await r.json();
    const text = j?.choices?.[0]?.message?.content;
    return typeof text === 'string' && text.trim() ? { text: text.trim(), provider: p.name } : null;
  } catch (e) { return null; }
  finally { clearTimeout(timer); }
}

const DEFAULT_SYSTEM = 'You are a careful health information assistant. Answer in plain, simple language. Always remind the user this is general information, not medical advice, and to consult a qualified professional for personal decisions.';

// Tries every configured provider in order; returns {text, provider} or null.
export async function askAI(prompt, { system = DEFAULT_SYSTEM, maxTokens = 400 } = {}) {
  const messages = [
    { role: 'system', content: system },
    { role: 'user', content: prompt },
  ];
  for (const p of whichProvidersReady()) {
    const res = await callProvider(p, messages, maxTokens);
    if (res) return res.text;
  }
  return null;
}

// Vision request — sends an image (data URL) + prompt to vision-capable providers only.
export async function askAIVision(prompt, dataUrl, { system = DEFAULT_SYSTEM, maxTokens = 600 } = {}) {
  const messages = [
    { role: 'system', content: system },
    { role: 'user', content: [
      { type: 'text', text: prompt },
      { type: 'image_url', image_url: { url: dataUrl } },
    ]},
  ];
  for (const p of whichProvidersReady().filter(x => x.vision)) {
    const res = await callProvider(p, messages, maxTokens);
    if (res) return res.text;
  }
  return null;
}

// Ask AI to classify a claim as MYTH / PARTLY TRUE / TRUE with a short explanation.
export async function aiCheckClaim(claim) {
  const sys = 'You are a medical misinformation checker. Given a health claim, reply in EXACTLY this format:\nVERDICT: MYTH|PARTLY TRUE|TRUE\nTOPIC: <2-4 word topic>\nTRUTH: <2-3 sentence plain-language correction>\nSOURCE: <name of a reputable org like WHO, NHS, CDC, Cochrane, or a journal>\nNo other text.';
  const out = await askAI(`Health claim to verify: "${claim}"`, { system: sys, maxTokens: 200 });
  if (!out) return null;
  const v = out.match(/VERDICT:\s*(MYTH|PARTLY TRUE|TRUE)/i)?.[1]?.toUpperCase().replace('PARTLY TRUE', 'PARTLY');
  const topic = out.match(/TOPIC:\s*(.+)/i)?.[1]?.trim() || 'Health claim';
  const truth = out.match(/TRUTH:\s*([\s\S]+?)(?=\nSOURCE:|$)/i)?.[1]?.trim() || out;
  const source = out.match(/SOURCE:\s*(.+)/i)?.[1]?.trim() || '';
  if (!v) return null;
  return { verdict: v === 'PARTLY' ? 'partly' : v.toLowerCase(), topic, truth, source };
}
