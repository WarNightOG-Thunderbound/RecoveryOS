/* MaHaHealthHub unified auth — login.html (body[data-mode="auto"]).
   Username + password only. If the username exists → sign in.
   If not → register mode (confirm password + optional name + ToS).
   Firebase needs an email — we use a synthetic one: <username>@recoveryos.app */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const cfg = window.FIREBASE_CONFIG;
const ok = cfg && cfg.apiKey && cfg.databaseURL && window.firebase;
let auth = null, db = null;
if (ok) { try { const app = firebase.initializeApp(cfg); auth = firebase.auth(); db = firebase.database(); } catch (e) {} }

const UNAME_RE = /^[a-z0-9_]{3,20}$/;
let mode = null; // 'login' | 'register' — decided by username lookup

function msg(t, bad) { const el = $('#msg'); el.innerHTML = `<div class="c ${bad ? 'dangerbox red' : 'amb'}" style="padding:12px">${t}</div>`; }
function setMode(m) {
  mode = m;
  const tag = $('#modeTag'), title = $('#title');
  tag.className = 'mode-tag ' + m;
  tag.textContent = m === 'login' ? 'Existing account' : 'New account';
  title.textContent = m === 'login' ? 'Welcome back' : 'Create your account';
  $('#pw2Wrap').classList.toggle('hidden', m !== 'register');
  $('#nameWrap').classList.toggle('hidden', m !== 'register');
  $('#tosWrap').classList.toggle('hidden', m !== 'register');
  const tos = $('#tosWrap'); tos.style.display = m === 'register' ? 'flex' : 'none';
  $('#pw').autocomplete = m === 'login' ? 'current-password' : 'new-password';
  $('#go').textContent = m === 'login' ? 'Sign in' : 'Create account';
  $('#go').disabled = false;
}
function busy(b, label) { $('#go').disabled = b; if (label) $('#go').textContent = label; else if (mode) setModeKeep(); }
function setModeKeep() { const m = mode; mode = null; setMode(m); }

if (!ok) msg('Firebase is not configured on this build. The app cannot sign you in.', true);
else $('#modeTag').textContent = 'Username + password — we\'ll detect your account';

auth && auth.onAuthStateChanged(u => { if (u) location.replace('/app/'); });

const synthEmail = u => u.toLowerCase() + '@recoveryos.app';

async function lookupUsername(uname) {
  try {
    const snap = await db.ref('usernames/' + uname).get();
    return snap.exists() ? snap.val() : null;
  } catch (e) { return undefined; } // undefined = lookup failed
}

$('#un').addEventListener('input', () => { mode = null; $('#modeTag').className = 'mode-tag login'; $('#modeTag').textContent = 'Type username, then Continue'; $('#go').disabled = false; $('#go').textContent = 'Continue'; });

$('#go').onclick = async () => {
  if (!ok) return;
  const uname = $('#un').value.trim().toLowerCase(), pw = $('#pw').value;
  if (!UNAME_RE.test(uname)) return msg('Username: 3–20 chars — letters, numbers, underscore.', true);
  if (pw.length < 6) return msg('Password needs at least 6 characters.', true);
  msg('');
  busy(true, 'Checking…');

  // first continue: decide login vs register
  if (!mode) {
    const uid = await lookupUsername(uname);
    if (uid === undefined) { busy(false); return msg('Could not reach the server — check your connection and try again.', true); }
    if (uid) { setMode('login'); busy(false); return msg('Welcome back — this username exists. Enter your password and sign in.', false); }
    setMode('register');
    busy(false);
    return msg('<b>New username</b> — this will create a new account. Set a password, confirm it, accept the terms and tap Create account.', false);
  }

  busy(true, mode === 'login' ? 'Signing in…' : 'Creating account…');
  try {
    if (mode === 'login') {
      await auth.signInWithEmailAndPassword(synthEmail(uname), pw);
      location.replace('/app/');
    } else {
      const name = $('#nm').value.trim();
      if ($('#pw2').value !== pw) throw Error('Passwords do not match.');
      if (!$('#tos').checked) throw Error('Please accept the Terms & Privacy to continue.');
      const cred = await auth.createUserWithEmailAndPassword(synthEmail(uname), pw);
      const uid2 = cred.user.uid;
      try {
        await db.ref('usernames/' + uname).set(uid2);
      } catch (e) {
        try { await cred.user.delete(); } catch (x) {}
        throw Error('That username was just taken — pick another.');
      }
      await db.ref('users/' + uid2).update({ profile: { username: uname, name: name || uname, email: '', created: Date.now() } });
      localStorage.removeItem('onLocal');
      location.replace('/app/');
    }
  } catch (err) {
    let m = err.message || 'Something went wrong.';
    if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') { m = 'Wrong password — or the account was removed. Try again.'; }
    if (err.code === 'auth/email-already-in-use') { m = 'Account conflict — try signing in instead.'; mode = 'login'; setModeKeep(); }
    if (err.code === 'auth/weak-password') m = 'Password is too weak — use at least 6 characters.';
    if (err.code === 'auth/too-many-requests') m = 'Too many attempts — wait a few minutes and try again.';
    msg(esc(m), true); busy(false);
  }
};

document.querySelectorAll('input').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') $('#go').click(); }));
const lc = $('#local'); if (lc) lc.onclick = e => { e.preventDefault(); localStorage.setItem('onLocal', '1'); location.replace('/app/'); };
})();
