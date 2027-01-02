// Healthnosis AI gateway — OpenAI-compatible proxy with automatic provider failover.
// Holds provider keys as Worker secrets; site users need no keys.
// Deploy: wrangler deploy
// Add keys: wrangler secret put GROQ_KEY / GEMINI_KEY / OPENROUTER_KEY / CEREBRAS_KEY / MISTRAL_KEY

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

// Ordered provider pool — first with a configured key wins, failover on error.
const PROVIDERS = [
  { id: 'groq', envKey: 'GROQ_KEY', endpoint: 'https://api.groq.com/openai/v1/chat/completions', model: 'openai/gpt-oss-120b', vision: false },
  { id: 'gemini', envKey: 'GEMINI_KEY', endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', model: 'gemini-2.5-flash', vision: true },
  { id: 'cerebras', envKey: 'CEREBRAS_KEY', endpoint: 'https://api.cerebras.ai/v1/chat/completions', model: 'llama-3.3-70b', vision: false },
  { id: 'openrouter', envKey: 'OPENROUTER_KEY', endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'meta-llama/llama-3.3-70b-instruct:free', vision: false },
  { id: 'mistral', envKey: 'MISTRAL_KEY', endpoint: 'https://api.mistral.ai/v1/chat/completions', model: 'mistral-small-latest', vision: false },
];

const MAX_TOKENS = 600;
const TIMEOUT = 20000;

async function callProvider(p, messages, maxTokens) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const r = await fetch(p.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + p.key },
      body: JSON.stringify({ model: p.model, messages, max_tokens: maxTokens }),
      signal: ctrl.signal,
    });
    if (!r.ok) return null;
    const j = await r.json();
    const text = j?.choices?.[0]?.message?.content;
    return typeof text === 'string' && text.trim() ? { text: text.trim(), provider: p.id } : null;
  } catch (e) { return null; }
  finally { clearTimeout(timer); }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

    if (url.pathname === '/health') {
      const ready = PROVIDERS.filter(p => env[p.envKey]).map(p => p.id);
      return Response.json({ ok: true, providers: ready, total: PROVIDERS.length }, { headers: cors });
    }

    if (request.method !== 'POST' || url.pathname !== '/v1/chat/completions') {
      return Response.json({ error: 'not found' }, { status: 404, headers: cors });
    }

    let body;
    try { body = await request.json(); } catch (e) { return Response.json({ error: 'bad json' }, { status: 400, headers: cors }); }
    const messages = Array.isArray(body.messages) ? body.messages.slice(0, 8) : null;
    if (!messages || !messages.length) return Response.json({ error: 'messages required' }, { status: 400, headers: cors });
    const maxTokens = Math.min(+(body.max_tokens || MAX_TOKENS) || MAX_TOKENS, 1200);
    const hasImage = messages.some(m => Array.isArray(m.content) && m.content.some(c => c && (c.type === 'image_url' || c.type === 'input_image')));

    const tried = [];
    for (const p of PROVIDERS) {
      if (hasImage && !p.vision) continue; // text-only providers can't see images
      const key = env[p.envKey];
      if (!key) continue;
      tried.push(p.id);
      const res = await callProvider({ ...p, key }, messages, maxTokens);
      if (res) {
        return Response.json({
          choices: [{ message: { role: 'assistant', content: res.text } }],
          provider: res.provider,
        }, { headers: cors });
      }
    }
    return Response.json({ error: 'all providers failed', tried }, { status: 503, headers: cors });
  },
};
