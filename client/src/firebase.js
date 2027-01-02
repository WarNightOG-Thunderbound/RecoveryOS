import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

// Public web config for project "orangnight" (safe to ship — it's in the client anyway)
export const firebaseConfig = {
  apiKey: 'AIzaSyBPg1ZBwIb4EgPPj0ub9gMEpSYv0m0onLw',
  authDomain: 'orangnight.firebaseapp.com',
  projectId: 'orangnight',
  databaseURL: 'https://orangnight-default-rtdb.asia-southeast1.firebasedatabase.app',
  storageBucket: 'orangnight.firebasestorage.app',
  messagingSenderId: '964557244360',
  appId: '1:964557244360:web:4ba7ea1f159449319222fd',
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);
export const FB_ENABLED = !!(firebaseConfig.apiKey && firebaseConfig.databaseURL);

// Google OAuth client ID for Drive backup (Google Cloud Console → APIs → Credentials → OAuth client ID, type Web).
// Leave empty to disable the Drive connect button.
export const GOOGLE_CLIENT_ID = '772869074582-1jld4vjk6hbgnr6tc52ve641evm2lcvu.apps.googleusercontent.com';
