import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, GoogleAuthProvider, getAuth } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';

type ViteImportMeta = ImportMeta & { env?: Record<string, string | undefined> };
const env: Record<string, string | undefined> =
  (typeof import.meta !== 'undefined' && (import.meta as ViteImportMeta).env) || {};

export const FIREBASE_CONFIG = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyCOTIvROCuOfdjlmVi5ZwYlvIyiPlM7XdM',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'medieval-town-96b7f.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'medieval-town-96b7f',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'medieval-town-96b7f.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '84628425707',
  appId: env.VITE_FIREBASE_APP_ID || '1:84628425707:web:212ec814aa90c8a94aa7ae',
};

export function isSingleFileOfflineProtocol(): boolean {
  return typeof location !== 'undefined' && location.protocol === 'file:';
}

export function isCloudSyncConfigured(): boolean {
  return Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);
}

export function isCloudSyncAvailable(): boolean {
  return !isSingleFileOfflineProtocol() && isCloudSyncConfigured();
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let cachedProvider: GoogleAuthProvider | null = null;

export function getFirebaseClients(): {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  googleProvider: GoogleAuthProvider;
} | null {
  if (!isCloudSyncAvailable()) return null;
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
  }
  if (!cachedAuth) {
    cachedAuth = getAuth(cachedApp);
  }
  if (!cachedDb) {
    cachedDb = getFirestore(cachedApp);
  }
  if (!cachedProvider) {
    cachedProvider = new GoogleAuthProvider();
    cachedProvider.setCustomParameters({ prompt: 'select_account' });
  }
  return {
    app: cachedApp,
    auth: cachedAuth,
    db: cachedDb,
    googleProvider: cachedProvider,
  };
}
