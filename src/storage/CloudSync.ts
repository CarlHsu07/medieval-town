import {
  User,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
} from 'firebase/firestore';
import { getFirebaseClients, isCloudSyncAvailable } from './FirebaseConfig';
import { SaveSlotMeta, StoredSaveRecord } from './LocalStore';
import { invalidateCloudMetaCache, registerCloudSyncAdapter } from './SaveManager';

export interface CloudUserSummary {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
}

export interface CloudSlotEntry {
  slotId: string;
  meta: SaveSlotMeta;
}

function toUserSummary(user: User | null): CloudUserSummary | null {
  if (!user) return null;
  return {
    uid: user.uid,
    displayName: user.displayName || user.email || 'Google 玩家',
    email: user.email || '',
    photoURL: user.photoURL ?? null,
  };
}

export function getCurrentCloudUser(): CloudUserSummary | null {
  const clients = getFirebaseClients();
  if (!clients) return null;
  return toUserSummary(clients.auth.currentUser);
}

let onAuthSyncHandler: (() => Promise<unknown>) | null = null;

export function subscribeCloudAuth(cb: (user: CloudUserSummary | null) => void): () => void {
  const clients = getFirebaseClients();
  if (!clients) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(clients.auth, (u) => {
    invalidateCloudMetaCache();
    const summary = toUserSummary(u);
    cb(summary);
    if (summary && onAuthSyncHandler) {
      void onAuthSyncHandler()
        .then(() => {
          invalidateCloudMetaCache();
          cb(summary);
        })
        .catch((err) => {
          console.warn('Background cloud sync after auth failed:', err);
          cb(summary);
        });
    }
  });
}

export { formatCloudAuthError } from './CloudAuthErrors';

export async function signInWithGoogle(): Promise<CloudUserSummary | null> {
  const clients = getFirebaseClients();
  if (!clients) return null;
  try {
    const res = await signInWithPopup(clients.auth, clients.googleProvider);
    invalidateCloudMetaCache();
    return toUserSummary(res.user);
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(clients.auth, clients.googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signOutGoogle(): Promise<void> {
  const clients = getFirebaseClients();
  if (!clients) return;
  invalidateCloudMetaCache();
  await signOut(clients.auth);
}

export async function pushSaveToCloud(record: StoredSaveRecord): Promise<boolean> {
  if (!isCloudSyncAvailable()) return false;
  const clients = getFirebaseClients();
  const uid = clients?.auth.currentUser?.uid;
  if (!clients || !uid) return false;

  const ref = doc(clients.db, 'users', uid, 'saves', record.slotId);
  await setDoc(ref, {
    slotId: record.slotId,
    meta: {
      ...record.meta,
      syncStatus: 'synced',
    },
    payloadGz: record.payloadGz,
  });
  return true;
}

export async function fetchCloudSlotMetas(): Promise<Record<string, SaveSlotMeta>> {
  const out: Record<string, SaveSlotMeta> = {};
  if (!isCloudSyncAvailable()) return out;
  const clients = getFirebaseClients();
  const uid = clients?.auth.currentUser?.uid;
  if (!clients || !uid) return out;

  const snap = await getDocs(collection(clients.db, 'users', uid, 'saves'));
  snap.forEach((docSnap) => {
    const data = docSnap.data() as { slotId?: string; meta?: SaveSlotMeta };
    if (data?.meta) {
      const id = data.slotId || docSnap.id;
      out[id] = {
        ...data.meta,
        slotId: id,
        syncStatus: 'synced',
      };
    }
  });
  return out;
}

export async function pullSaveFromCloud(slotId: string): Promise<StoredSaveRecord | null> {
  if (!isCloudSyncAvailable()) return null;
  const clients = getFirebaseClients();
  const uid = clients?.auth.currentUser?.uid;
  if (!clients || !uid) return null;

  const ref = doc(clients.db, 'users', uid, 'saves', slotId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  const data = snap.data() as StoredSaveRecord;
  if (!data?.payloadGz || !data?.meta) return null;
  return {
    slotId,
    meta: {
      ...data.meta,
      slotId,
      syncStatus: 'synced',
    },
    payloadGz: data.payloadGz,
  };
}

export async function deleteCloudSave(slotId: string): Promise<void> {
  if (!isCloudSyncAvailable()) return;
  const clients = getFirebaseClients();
  const uid = clients?.auth.currentUser?.uid;
  if (!clients || !uid) return;
  await deleteDoc(doc(clients.db, 'users', uid, 'saves', slotId));
}

export function initCloudSyncAdapter(onSignedInSync?: () => Promise<unknown>): void {
  if (onSignedInSync) onAuthSyncHandler = onSignedInSync;
  registerCloudSyncAdapter({
    isSignedIn: () => Boolean(getCurrentCloudUser()),
    pushSave: pushSaveToCloud,
    fetchMetas: fetchCloudSlotMetas,
    pullSave: pullSaveFromCloud,
    deleteSave: deleteCloudSave,
  });
  const clients = getFirebaseClients();
  if (clients && isCloudSyncAvailable()) {
    void getRedirectResult(clients.auth).catch((err) => {
      console.warn('Google redirect sign-in result error:', err);
    });
  }
}
