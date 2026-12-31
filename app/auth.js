/* OrangeNight auth pages — login.html / register.html (body[data-mode]) */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const mode = document.body.dataset.mode || 'login';
const cfg = window.FIREBASE_CONFIG;
const ok = cfg && cfg.apiKey && cfg.databaseURL && window.firebase;
let auth = null, db = null, app = null;
if (ok) { try { app = firebase.initializeApp(cfg); auth = firebase.auth(); db = firebase.database(); } catch (e) {} }

function msg(t, bad){ const el = $('#msg'); el.innerHTML = `<div class="c ${bad ? 'dangerbox red' : 'amb'}" style="padding:12px">${t}</div>`; }
function busy(b){ $('#go').disabled = b; $('#go').textContent = b ? 'Please wait…' : (mode === 'register' ? 'Create account' : 'Sign in'); }

if (!ok) msg('Firebase is not configured on this build. The app cannot sign you in.', true);

auth && auth.onAuthStateChanged(u => { if (u) location.replace('app.html'); });

$('#go').onclick = async () => {
  if (!ok) return;
  const email = $('#em').value.trim(), pw = $('#pw').value;
  if (!email || pw.length < 6) return msg('Enter your email and a password of at least 6 characters.', true);
  busy(true); msg('');
  try {
    if (mode === 'login') {
      await auth.signInWithEmailAndPassword(email, pw);
      location.replace('app.html');
    } else {
      const uname = $('#un').value.trim().toLowerCase(), name = $('#nm').value.trim();
      const pw2 = $('#pw2').value;
      if (!/^[a-z0-9_]{3,20}$/.test(uname)) throw Error('Username: 3–20 chars, letters/numbers/underscore only.');
      if (name.length < 2) throw Error('Please enter your name.');
      if (pw !== pw2) throw Error('Passwords do not match.');
      if (!$('#tos').checked) throw Error('Please accept the Terms & Privacy to continue.');
      const cred = await auth.createUserWithEmailAndPassword(email, pw);
      const uid = cred.user.uid;
      // claim username (create-only per security rules)
      try {
        await db.ref('usernames/' + uname).set(uid);
      } catch (e) {
        try { await cred.user.delete(); } catch (x) {}
        throw Error('That username is already taken. Try another.');
      }
      await db.ref('users/' + uid).update({
        profile: { username: uname, name, email, created: Date.now() }
      });
      localStorage.removeItem('onLocal');
      location.replace('app.html');
    }
  } catch (err) {
    let m = err.message || 'Something went wrong.';
    if (err.code === 'auth/email-already-in-use') m = 'An account with this email already exists — try signing in.';
    if (err.code === 'auth/weak-password') m = 'Password is too weak — use at least 6 characters.';
    if (err.code === 'auth/invalid-email') m = 'That email address looks invalid.';
    if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') m = 'Wrong email or password.';
    if (err.code === 'auth/operation-not-allowed') m = 'Email/password sign-in is not enabled yet. Firebase console → Authentication → Sign-in method → enable Email/Password.';
    if (err.code === 'auth/too-many-requests') m = 'Too many attempts — wait a few minutes and try again.';
    msg(esc(m), true); busy(false);
  }
};

// Enter submits the form
$('#go').closest('form')?.addEventListener('submit', e => { e.preventDefault(); $('#go').click(); });
document.querySelectorAll('input').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') $('#go').click(); }));

// local-only mode
const lc = $('#local'); if (lc) lc.onclick = e => { e.preventDefault(); localStorage.setItem('onLocal', '1'); location.replace('app.html'); };
})();
