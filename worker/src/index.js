// Healthnosis push worker — Cloudflare Worker + Cron + KV.
// Receives push subscriptions from the web app (auth: Firebase ID token),
// stores them in KV, and every minute sends Web Push to whoever is due.
import { buildPushPayload } from '@block65/webcrypto-web-push';
import { importX509, jwtVerify } from 'jose';

const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let certCache = { t: 0, certs: null };

const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function verifyIdToken(token, projectId) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('bad token');
  const kid = JSON.parse(new TextDecoder().decode(b64u(parts[0]))).kid;
  if (!certCache.certs || Date.now() - certCache.t > 3600e3) {
    const r = await fetch(CERTS_URL);
    certCache = { t: Date.now(), certs: await r.json() };
  }
  const pem = certCache.certs[kid];
  if (!pem) throw new Error('unknown kid');
  const key = await importX509(pem, 'RS256');
  const { payload } = await jwtVerify(token, key, {
    audience: projectId,
    issuer: `https://securetoken.google.com/${projectId}`,
    algorithms: ['RS256'],
  });
  return payload.sub;
}

function localParts(tz) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'UTC', hour: '2-digit', minute: '2-digit', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit' });
  const p = {};
  for (const x of f.formatToParts(new Date())) p[x.type] = x.value;
  return p; // {hour, minute, day, month, year}
}

function todayKey(p) { return `${p.year}-${p.month}-${p.day}`; }
function hhmm(p) { return `${p.hour}:${p.minute}`; }

const vapid = env => ({ subject: 'mailto:recoveryos@orangnight.web.app', publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY });

async function send(env, rec, title, body, tag) {
  try {
    const payload = await buildPushPayload(
      { data: JSON.stringify({ title, body, tag, url: '/app/', icon: '/icon.svg' }), options: { ttl: 3600, urgency: 'high' } },
      rec.sub,
      vapid(env)
    );
    const res = await fetch(rec.sub.endpoint, payload);
    if (res.status === 404 || res.status === 410) return 'dead';
    return res.ok;
  } catch (e) {
    console.log('push failed', e.message || e);
    return false;
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'GET' && url.pathname === '/health') return new Response('ok');

    if (req.method === 'POST' && (url.pathname === '/subscribe' || url.pathname === '/unsubscribe')) {
      const auth = req.headers.get('authorization') || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      let uid;
      try { uid = await verifyIdToken(token, env.FIREBASE_PROJECT_ID); }
      catch (e) { return new Response('unauthorized', { status: 401 }); }

      const key = `u:${uid}`;
      if (url.pathname === '/unsubscribe') {
        await env.PUSH_KV.delete(key);
        return new Response('ok');
      }
      const body = await req.json().catch(() => null);
      if (!body || !body.subscription || !body.subscription.endpoint) return new Response('bad request', { status: 400 });
      const times = Array.isArray(body.times) ? body.times.filter(t => /^\d{2}:\d{2}$/.test(t.t)).map(t => ({ t: t.t, label: String(t.label || 'Reminder').slice(0, 80) })) : [];
      const checkin = body.checkin && /^\d{2}:\d{2}$/.test(body.checkin.t) ? { t: body.checkin.t } : null;
      const events = Array.isArray(body.events)
        ? body.events.filter(e => e && /^\d{4}-\d{2}-\d{2}$/.test(e.d) && /^\d{2}:\d{2}$/.test(e.t))
            .map(e => ({ d: e.d, t: e.t, label: String(e.label || 'Appointment').slice(0, 80) })).slice(0, 200)
        : [];
      await env.PUSH_KV.put(key, JSON.stringify({
        sub: body.subscription,
        times,
        checkin,
        events,
        tz: String(body.tz || 'UTC').slice(0, 64),
        fired: {},
        updated: Date.now(),
      }));
      return new Response('ok');
    }
    return new Response('not found', { status: 404 });
  },

  async scheduled(event, env) {
    const list = await env.PUSH_KV.list({ prefix: 'u:' });
    const now = new Date();
    for (const k of list.keys) {
      const rec = await env.PUSH_KV.get(k.name, 'json').catch(() => null);
      if (!rec || !rec.sub) continue;
      const p = localParts(rec.tz);
      const day = todayKey(p), nowT = hhmm(p);
      rec.fired = rec.fired || {};
      let dirty = false, dead = false;

      const due = [];
      for (const t of rec.times || []) if (t.t === nowT && rec.fired[t.t] !== day) due.push({ firedKey: t.t, tag: 'a:' + t.t, title: 'Healthnosis — ' + t.label, body: t.label });
      if (rec.checkin && rec.checkin.t === nowT && rec.fired.checkin !== day)
        due.push({ firedKey: 'checkin', tag: 'checkin', title: 'Healthnosis', body: 'Time for your daily check-in.' });
      for (const ev of rec.events || [])
        if (ev.d === day && ev.t === nowT && rec.fired['ev:' + ev.d + ':' + ev.t] !== day)
          due.push({ firedKey: 'ev:' + ev.d + ':' + ev.t, tag: 'ev:' + ev.d + ':' + ev.t, title: 'Healthnosis — ' + ev.label, body: ev.label + ' — today at ' + ev.t });

      for (const d of due) {
        const r = await send(env, rec, d.title, d.body, d.tag);
        if (r === 'dead') { dead = true; break; }
        if (r) { rec.fired[d.firedKey] = day; dirty = true; }
      }
      if (dead) await env.PUSH_KV.delete(k.name);
      else if (dirty) await env.PUSH_KV.put(k.name, JSON.stringify(rec));
    }
  },
};
