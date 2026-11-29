import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { DEFAULT_OV5640_STATUS } from './data/ov5640Config';
import {
  CameraAngleMode,
  OnlineStationConfig,
  OV5640Status,
  ParkingDensityMode,
  ParkingSlot,
  PreviewSceneId,
} from './types/camera';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'bobokontiang@gmail.com';
export const DEFAULT_STATION_ID = 'default';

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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInAdminWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export async function verifyUserIsAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    // Ensure admin registry entry exists for relational checks
    const adminPath = `admins/${user.uid}`;
    try {
      const snap = await getDoc(doc(db, 'admins', user.uid));
      if (!snap.exists()) {
        await setDoc(doc(db, 'admins', user.uid), {
          uid: user.uid,
          role: 'admin',
          createdAt: serverTimestamp(),
        });
      }
    } catch {
      // Bootstrapped email remains valid even if registry write is skipped
      console.warn(`Admin registry sync skipped for ${adminPath}`);
    }
    return true;
  }

  const adminDocPath = `admins/${user.uid}`;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    return adminSnap.exists() && adminSnap.data()?.role === 'admin';
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminDocPath);
  }
}

function clampCoord(n: unknown): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return 0.5;
  return Number(Math.max(0, Math.min(1, num)).toFixed(4));
}

export function sanitizeSlotsForCloud(slots: ParkingSlot[]): Record<string, unknown>[] {
  return slots.slice(0, 60).map((s, idx) => ({
    id: String(s.id || `slot-${idx + 1}`).slice(0, 64),
    label: String(s.label || `ช่อง ${idx + 1}`).slice(0, 40),
    zoneType: s.zoneType === 'double' ? 'double' : 'standard',
    points: (Array.isArray(s.points) ? s.points : []).slice(0, 4).map((p) => ({
      x: clampCoord(p.x),
      y: clampCoord(p.y),
    })),
  }));
}

export function normalizeCloudStation(
  raw: Record<string, unknown>
): OnlineStationConfig {
  const angleMode =
    raw.angleMode === 'top-down' ||
    raw.angleMode === 'angled' ||
    raw.angleMode === 'eye-level' ||
    raw.angleMode === 'auto'
      ? (raw.angleMode as CameraAngleMode)
      : 'auto';

  const parkingDensity: ParkingDensityMode =
    raw.parkingDensity === 'double-parking' ? 'double-parking' : 'normal';

  const previewScene: PreviewSceneId =
    raw.previewScene === 'parking_eye_level' || raw.previewScene === 'room'
      ? raw.previewScene
      : 'parking_angled';

  const rawSlots = Array.isArray(raw.slots) ? raw.slots : [];
  const slots: ParkingSlot[] = rawSlots
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const pts = Array.isArray(obj.points) ? obj.points : [];
      if (pts.length !== 4) return null;
      return {
        id: String(obj.id || `cloud-${idx + 1}`),
        label: String(obj.label || `ช่อง ${idx + 1}`),
        zoneType: obj.zoneType === 'double' ? ('double' as const) : ('standard' as const),
        points: pts.map((p) => {
          const pObj = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
          return {
            x: clampCoord(pObj.x),
            y: clampCoord(pObj.y),
          };
        }),
        occupied: false,
        stabilityFrames: 0,
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const rawCamera =
    raw.cameraStatus && typeof raw.cameraStatus === 'object'
      ? (raw.cameraStatus as Partial<OV5640Status>)
      : {};

  let updatedAtStr: string | undefined;
  const ts = raw.updatedAt as Timestamp | undefined;
  if (ts && typeof ts.toDate === 'function') {
    updatedAtStr = ts.toDate().toLocaleString('th-TH');
  }

  return {
    stationName:
      typeof raw.stationName === 'string' && raw.stationName.trim()
        ? raw.stationName
        : 'OV5640 Smart Parking',
    streamBaseUrl: typeof raw.streamBaseUrl === 'string' ? raw.streamBaseUrl : '',
    streamUrlOverride:
      typeof raw.streamUrlOverride === 'string'
        ? raw.streamUrlOverride
        : 'http://192.168.1.137:81/stream',
    useUnifiedProxy: typeof raw.useUnifiedProxy === 'boolean' ? raw.useUnifiedProxy : true,
    angleMode,
    parkingDensity,
    previewScene,
    usePreviewDemo: typeof raw.usePreviewDemo === 'boolean' ? raw.usePreviewDemo : true,
    cameraStatus: { ...DEFAULT_OV5640_STATUS, ...rawCamera },
    slots,
    aiScanSummary: typeof raw.aiScanSummary === 'string' ? raw.aiScanSummary : '',
    ownerUid: typeof raw.ownerUid === 'string' ? raw.ownerUid : '',
    updatedAt: updatedAtStr,
  };
}

export function subscribeOnlineStation(
  onData: (config: OnlineStationConfig | null) => void,
  onPermissionError?: (err: Error) => void
): Unsubscribe {
  const path = `parkingStations/${DEFAULT_STATION_ID}`;
  const docRef = doc(db, 'parkingStations', DEFAULT_STATION_ID);
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(normalizeCloudStation(snapshot.data() as Record<string, unknown>));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        if (onPermissionError && wrapped instanceof Error) {
          onPermissionError(wrapped);
        }
      }
    }
  );
}

export async function saveOnlineStation(
  payload: Omit<OnlineStationConfig, 'ownerUid' | 'updatedAt'>,
  user: User
): Promise<void> {
  const path = `parkingStations/${DEFAULT_STATION_ID}`;
  const docRef = doc(db, 'parkingStations', DEFAULT_STATION_ID);

  // Enforce blueprint maxLengths & constraints defensively before writing
  const sanitizedBase = {
    stationName: (payload.stationName || 'OV5640 Smart Parking').trim().slice(0, 120),
    streamBaseUrl: (payload.streamBaseUrl || '').trim().slice(0, 500),
    streamUrlOverride: (payload.streamUrlOverride || '').trim().slice(0, 500),
    useUnifiedProxy: Boolean(payload.useUnifiedProxy),
    angleMode: payload.angleMode,
    parkingDensity: payload.parkingDensity,
    previewScene: payload.previewScene,
    usePreviewDemo: Boolean(payload.usePreviewDemo),
    cameraStatus: { ...DEFAULT_OV5640_STATUS, ...payload.cameraStatus },
    slots: sanitizeSlotsForCloud(payload.slots),
    aiScanSummary: (payload.aiScanSummary || '').slice(0, 600),
  };

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      await setDoc(docRef, {
        ...sanitizedBase,
        ownerUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        ...sanitizedBase,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
