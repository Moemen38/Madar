import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { WorkspaceData } from '../types/madar';
import { createEmptyWorkspace } from './seedData';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutUser() {
  return firebaseSignOut(auth);
}

export type CollectionKey =
  | 'parties'
  | 'drivers'
  | 'vehicles'
  | 'vehiclePartners'
  | 'trips'
  | 'adjustments'
  | 'payments'
  | 'expenses'
  | 'advances'
  | 'maintenanceOrders'
  | 'invoices'
  | 'bulkSettlements'
  | 'documents'
  | 'followUps'
  | 'auditLogs'
  | 'settings';

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
function sanitizeRecordId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return SAFE_ID_REGEX.test(cleaned) && cleaned.length > 0 ? cleaned : `rec_${Date.now()}`;
}

export async function loadWorkspaceFromFirestore(uid: string): Promise<{ data: WorkspaceData; isEmpty: boolean }> {
  const path = `users/${uid}/records`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(1500)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      return { data: createEmptyWorkspace(), isEmpty: true };
    }
    const workspace = createEmptyWorkspace();
    snap.forEach((docSnap) => {
      const docData = docSnap.data() as {
        collectionName: CollectionKey;
        data: Record<string, unknown>;
      };
      const key = docData.collectionName;
      if (key === 'settings') {
        workspace.settings = { ...workspace.settings, ...(docData.data as Partial<WorkspaceData['settings']>) };
      } else if (key in workspace) {
        (workspace[key] as unknown[]).push(docData.data);
      }
    });
    // Sort newest audit logs first
    workspace.auditLogs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return { data: workspace, isEmpty: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertFirestoreRecord(
  uid: string,
  collectionName: CollectionKey,
  id: string,
  payload: object,
  isNew: boolean
): Promise<void> {
  const recordId = sanitizeRecordId(`${collectionName}_${id}`);
  const path = `users/${uid}/records/${recordId}`;
  try {
    const ref = doc(db, `users/${uid}/records`, recordId);
    const ts = serverTimestamp();
    const recordData = {
      ownerId: uid,
      recordId,
      collectionName,
      data: payload,
      ...(isNew ? { createdAt: ts } : {}),
      updatedAt: ts,
    };
    if (isNew) {
      await setDoc(ref, recordData);
    } else {
      await setDoc(ref, { data: payload, updatedAt: ts }, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteFirestoreRecord(
  uid: string,
  collectionName: CollectionKey,
  id: string
): Promise<void> {
  const recordId = sanitizeRecordId(`${collectionName}_${id}`);
  const path = `users/${uid}/records/${recordId}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/records`, recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchSeedWorkspaceToFirestore(uid: string, data: WorkspaceData): Promise<void> {
  const path = `users/${uid}/records`;
  const entries: { col: CollectionKey; id: string; payload: object }[] = [
    { col: 'settings', id: 'main', payload: data.settings },
  ];
  const arrayCols: Exclude<CollectionKey, 'settings'>[] = [
    'parties',
    'drivers',
    'vehicles',
    'vehiclePartners',
    'trips',
    'adjustments',
    'payments',
    'expenses',
    'advances',
    'maintenanceOrders',
    'invoices',
    'bulkSettlements',
    'documents',
    'followUps',
    'auditLogs',
  ];
  for (const col of arrayCols) {
    for (const item of data[col] as { id: string }[]) {
      entries.push({ col, id: item.id, payload: item });
    }
  }

  try {
    const chunkSize = 400;
    for (let i = 0; i < entries.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const entry of entries.slice(i, i + chunkSize)) {
        const recordId = sanitizeRecordId(`${entry.col}_${entry.id}`);
        const ref = doc(db, path, recordId);
        const ts = serverTimestamp();
        batch.set(ref, {
          ownerId: uid,
          recordId,
          collectionName: entry.col,
          data: entry.payload,
          createdAt: ts,
          updatedAt: ts,
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
