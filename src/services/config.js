const getEnv = (key) => (import.meta && import.meta.env ? import.meta.env[key] || null : null);

const firebaseConfig = {
  apiKey: getEnv('VITE_FIREBASE_API_KEY'),
  authDomain: getEnv('VITE_FIREBASE_AUTH_DOMAIN'),
  databaseURL: getEnv('VITE_FIREBASE_DB_URL'),
  projectId: getEnv('VITE_FIREBASE_PROJECT_ID'),
  storageBucket: getEnv('VITE_FIREBASE_STORAGE_BUCKET'),
  messagingSenderId: getEnv('VITE_FIREBASE_MSG_SENDER_ID'),
  appId: getEnv('VITE_FIREBASE_APP_ID')
};

// Warn in development if any required config is missing to avoid silent failures.
// Do not log secrets in production.
if (import.meta && import.meta.env && import.meta.env.MODE === 'development') {
  const missing = Object.keys(firebaseConfig).filter((k) => !firebaseConfig[k]);
  if (missing.length > 0) {
    // eslint-disable-next-line no-console
    console.warn(`Missing Firebase config values for: ${missing.join(', ')}. Check your environment variables.`);
  }
}

export default firebaseConfig;
