// Free AI backend — Pollinations.ai (no API key, OpenAI-compatible endpoint).
// Falls back gracefully: returns null on any failure so callers can use local logic.

const ENDPOINT = 'https://text.pollinations.ai/openai';
const TIMEOUT = 30000;

export async function askAI(prompt, { system = 'You are a careful health information assistant. Answer in plain, simple language. Always remind the user this is general information, not medical advice, and to consult a qualified professional for personal decisions.', maxTokens = 400 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const r = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'openai',
        private: true,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
        max_tokens: maxTokens,
      }),
      signal: ctrl.signal,
    });
    if (!r.ok) return null;
    const j = await r.json();
    const text = j?.choices?.[0]?.message?.content;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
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
