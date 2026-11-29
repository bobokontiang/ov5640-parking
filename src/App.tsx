import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { CameraSidebar } from './components/CameraSidebar';
import { ExportStudioView } from './components/ExportStudioView';
import { LiveMonitorView } from './components/LiveMonitorView';
import { PinLockOverlay } from './components/PinLockOverlay';
import { StepByStepGuideView } from './components/StepByStepGuideView';
import { TopBar } from './components/TopBar';
import { DEFAULT_OV5640_STATUS, OV5640_RESOLUTIONS } from './data/ov5640Config';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  saveOnlineStation,
  signInAdminWithGoogle,
  signOutAccount,
  subscribeOnlineStation,
  verifyUserIsAdmin,
} from './firebase';
import {
  ActiveTab,
  BridgeLiveStatus,
  CameraAngleMode,
  CameraAngleProfile,
  ConnectionProfile,
  ConnectionState,
  ExportConfig,
  OnlineStationConfig,
  OV5640Status,
  ParkingDensityMode,
  ParkingSlot,
  PreviewSceneId,
  SnapshotItem,
} from './types/camera';
import { buildEndpointUrl } from './utils/crypto';
import { getSampleSlotsForScene } from './utils/parkingDetector';

const STORAGE_KEYS = {
  profile: 'ov5640_remote_profile_v1',
  exportConfig: 'ov5640_export_config_v1',
  guideSteps: 'ov5640_guide_steps_v1',
  pinHash: 'ov5640_console_pin_hash_v1',
  parkingSlots: 'ov5640_parking_slots_v1',
  angleMode: 'ov5640_angle_mode_v1',
};

const DEFAULT_PROFILE: ConnectionProfile = {
  baseUrl: '',
  streamUrlOverride: 'http://192.168.1.137:81/stream',
  accessToken: '',
  useUnifiedProxy: true,
};

const DEFAULT_EXPORT_CONFIG: ExportConfig = {
  uploadMode: 'cloud_push',
  tunnelUrl: '',
  espLocalIp: '192.168.1.137',
  bridgePort: 8080,
  wifiSsid: '',
  wifiPassword: '',
  secondaryWifiSsid: '',
  secondaryWifiPassword: '',
  webPin: '',
  webPinHash: '',
  apiToken: '',
  webServiceUrl: typeof window !== 'undefined' ? window.location.origin : '',
  bridgeSyncSecret: '',
  boardPreset: 'esp32s3_wroom_cam',
  cameraTitle: 'OV5640 Remote Camera',
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('monitor');

  // Firebase Auth & RBAC state
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [cloudNotice, setCloudNotice] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Firestore online station state
  const [cloudConfig, setCloudConfig] = useState<OnlineStationConfig | null>(null);
  const [hasUnsavedCloudChanges, setHasUnsavedCloudChanges] = useState(false);
  const [isSavingCloud, setIsSavingCloud] = useState(false);
  const hasAdminLocalEditsRef = useRef(false);
  const isAdminRef = useRef(false);
  isAdminRef.current = isAdmin;

  // Live Bridge Auto-Sync Registry state
  const [bridgeStatus, setBridgeStatus] = useState<BridgeLiveStatus | null>(null);
  const lastAppliedBridgeUrlRef = useRef<string>('');
  const bridgeStatusRef = useRef<BridgeLiveStatus | null>(null);
  bridgeStatusRef.current = bridgeStatus;
  const authUserRef = useRef<User | null>(null);
  authUserRef.current = authUser;

  const [profile, setProfile] = useState<ConnectionProfile>(() =>
    readStorage<ConnectionProfile>(STORAGE_KEYS.profile, DEFAULT_PROFILE)
  );
  const [exportConfig, setExportConfig] = useState<ExportConfig>(() => {
    const saved = readStorage<ExportConfig>(
      STORAGE_KEYS.exportConfig,
      DEFAULT_EXPORT_CONFIG
    );
    return {
      ...saved,
      webServiceUrl:
        saved.webServiceUrl ||
        (typeof window !== 'undefined' ? window.location.origin : ''),
    };
  });
  const [completedGuideSteps, setCompletedGuideSteps] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.guideSteps);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [pinHash, setPinHash] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.pinHash) || '';
    } catch {
      return '';
    }
  });
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    try {
      const savedHash = localStorage.getItem(STORAGE_KEYS.pinHash) || '';
      if (!savedHash) return false;
      return sessionStorage.getItem('ov5640_session_unlocked') !== savedHash;
    } catch {
      return false;
    }
  });
  const [showPinSetup, setShowPinSetup] = useState(false);

  const [connectionState, setConnectionState] = useState<ConnectionState>('preview');
  const [errorDetail, setErrorDetail] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamNonce, setStreamNonce] = useState(() => Date.now());
  const [status, setStatus] = useState<OV5640Status>(DEFAULT_OV5640_STATUS);
  const [snapshots, setSnapshots] = useState<SnapshotItem[]>([]);
  const [previewScene, setPreviewScene] =
    useState<PreviewSceneId>('parking_angled');
  const [parkingDensity, setParkingDensity] =
    useState<ParkingDensityMode>('normal');
  const [aiScanSummary, setAiScanSummary] = useState('');

  const [parkingSlots, setParkingSlots] = useState<ParkingSlot[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.parkingSlots);
      return raw ? JSON.parse(raw) : getSampleSlotsForScene('parking_angled');
    } catch {
      return getSampleSlotsForScene('parking_angled');
    }
  });
  const [angleMode, setAngleMode] = useState<CameraAngleMode>(() => {
    try {
      return (
        (localStorage.getItem(STORAGE_KEYS.angleMode) as CameraAngleMode) ||
        'auto'
      );
    } catch {
      return 'auto';
    }
  });

  const debounceTimers = useRef<Record<string, number>>({});

  const profileRef = useRef(profile);
  profileRef.current = profile;
  const isStreamingRef = useRef(isStreaming);
  isStreamingRef.current = isStreaming;
  const parkingSlotsRef = useRef(parkingSlots);
  parkingSlotsRef.current = parkingSlots;

  const mergeCloudSlotsPreservingLiveState = useCallback(
    (incoming: ParkingSlot[], current: ParkingSlot[]): ParkingSlot[] => {
      const sameGeometry =
        incoming.length === current.length &&
        incoming.every((slot, idx) => {
          const cur = current[idx];
          if (!cur) return false;
          if (slot.id !== cur.id || slot.zoneType !== cur.zoneType) return false;
          if (slot.points.length !== cur.points.length) return false;
          return slot.points.every(
            (pt, pIdx) =>
              Math.abs(pt.x - cur.points[pIdx].x) < 0.0005 &&
              Math.abs(pt.y - cur.points[pIdx].y) < 0.0005
          );
        });

      if (!sameGeometry) return incoming;
      return incoming.map((slot, idx) => ({
        ...slot,
        occupied: current[idx].occupied,
        stabilityFrames: current[idx].stabilityFrames,
        matchedVehicle: current[idx].matchedVehicle,
        matchedVehicleClass: current[idx].matchedVehicleClass,
      }));
    },
    []
  );

  const applyCloudConfigToView = useCallback(
    (cfg: OnlineStationConfig) => {
      const prevProfile = profileRef.current;
      const activeBridge = bridgeStatusRef.current;
      const bridgeHasLiveCam = Boolean(
        (activeBridge?.online && activeBridge.tunnelUrl) ||
          activeBridge?.cloudPushOnline
      );
      const effectiveBaseUrl =
        (!cfg.usePreviewDemo || bridgeHasLiveCam) && cfg.useUnifiedProxy
          ? activeBridge?.online && activeBridge.tunnelUrl
            ? activeBridge.tunnelUrl
            : activeBridge?.cloudPushOnline
              ? '/api/cam'
              : cfg.streamBaseUrl
          : cfg.streamBaseUrl;

      const sameStreamTarget =
        (!cfg.usePreviewDemo || bridgeHasLiveCam) &&
        isStreamingRef.current &&
        prevProfile.baseUrl.trim() === effectiveBaseUrl.trim() &&
        prevProfile.streamUrlOverride.trim() === cfg.streamUrlOverride.trim() &&
        prevProfile.useUnifiedProxy === cfg.useUnifiedProxy;

      setProfile((prev) => {
        if (
          prev.baseUrl === effectiveBaseUrl &&
          prev.streamUrlOverride === cfg.streamUrlOverride &&
          prev.useUnifiedProxy === cfg.useUnifiedProxy
        ) {
          return prev;
        }
        return {
          ...prev,
          baseUrl: effectiveBaseUrl,
          streamUrlOverride: cfg.streamUrlOverride,
          useUnifiedProxy: cfg.useUnifiedProxy,
        };
      });
      setStatus(cfg.cameraStatus);
      setParkingSlots((prevSlots) =>
        mergeCloudSlotsPreservingLiveState(cfg.slots, prevSlots)
      );
      setAngleMode(cfg.angleMode);
      setParkingDensity(cfg.parkingDensity);
      setPreviewScene(cfg.previewScene);
      setAiScanSummary(cfg.aiScanSummary);

      if (
        effectiveBaseUrl.trim() ||
        (!cfg.useUnifiedProxy && cfg.streamUrlOverride.trim())
      ) {
        if (cfg.usePreviewDemo && !bridgeHasLiveCam) {
          setIsStreaming(false);
          setConnectionState('preview');
        } else {
          // Only restart the MJPEG <img> connection if the target stream URL actually changed
          if (!sameStreamTarget) {
            setStreamNonce(Date.now());
          }
          setIsStreaming(true);
          setConnectionState('live');
        }
      } else if (cfg.usePreviewDemo) {
        setIsStreaming(false);
        setConnectionState('preview');
      } else {
        setIsStreaming(false);
        setConnectionState('idle');
      }
    },
    [mergeCloudSlotsPreservingLiveState]
  );

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      if (!user) {
        setIsAdmin(false);
        setActiveTab('monitor');
        hasAdminLocalEditsRef.current = false;
        setHasUnsavedCloudChanges(false);
        return;
      }
      setAuthLoading(true);
      try {
        const adminOk = await verifyUserIsAdmin(user);
        setIsAdmin(adminOk);
        if (!adminOk) {
          setActiveTab('monitor');
          setCloudNotice({
            type: 'info',
            text: `บัญชี ${user.email || ''} ไม่มีสิทธิ์แอดมิน (เฉพาะ ${BOOTSTRAPPED_ADMIN_EMAIL}) ระบบเปิดสิทธิ์แบบผู้เยี่ยมชม (อ่านอย่างเดียว)`,
          });
        } else {
          setCloudNotice({
            type: 'success',
            text: `เข้าสู่ระบบแอดมินสำเร็จ (${user.email}) — คุณสามารถตั้งค่ากล้อง วาด/สแกนช่องจอด และบันทึกขึ้นออนไลน์ได้`,
          });
        }
      } catch {
        setIsAdmin(false);
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, []);

  // Real-time Firestore listener (works for both Visitors and Admin)
  useEffect(() => {
    const unsub = subscribeOnlineStation(
      (cfg) => {
        setCloudConfig(cfg);
        if (!cfg) {
          return;
        }
        // Visitors always mirror cloud truth; Admin mirrors unless holding unsaved edits
        if (!isAdminRef.current || !hasAdminLocalEditsRef.current) {
          applyCloudConfigToView(cfg);
          setHasUnsavedCloudChanges(false);
        }
      },
      (err) => {
        setCloudNotice({
          type: 'error',
          text: `ไม่สามารถซิงค์ข้อมูลออนไลน์: ${err.message}`,
        });
      }
    );
    return () => unsub();
  }, [applyCloudConfigToView]);

  const fetchBridgeStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/bridge/status');
      if (!res.ok) return;
      const data = (await res.json()) as {
        bridgeOnline?: boolean;
        tunnelUrl?: string;
        espLocalIp?: string;
        stationName?: string;
        lastHeartbeatAt?: number | null;
        lastSeenAgoSec?: number | null;
        secretConfigured?: boolean;
        secretSource?: 'env' | 'claimed' | 'none';
        cloudPushOnline?: boolean;
        cloudLastFrameAgoSec?: number | null;
        cloudEspIp?: string;
        cloudFrameCount?: number;
      };

      const nextStatus: BridgeLiveStatus = {
        online: Boolean(data.bridgeOnline && data.tunnelUrl),
        tunnelUrl: typeof data.tunnelUrl === 'string' ? data.tunnelUrl : '',
        espLocalIp: typeof data.espLocalIp === 'string' ? data.espLocalIp : '',
        stationName: typeof data.stationName === 'string' ? data.stationName : '',
        lastHeartbeatAt: typeof data.lastHeartbeatAt === 'number' ? data.lastHeartbeatAt : null,
        lastSeenAgoSec: typeof data.lastSeenAgoSec === 'number' ? data.lastSeenAgoSec : null,
        secretConfigured: Boolean(data.secretConfigured),
        secretSource: data.secretSource || 'none',
        cloudPushOnline: Boolean(data.cloudPushOnline),
        cloudLastFrameAgoSec:
          typeof data.cloudLastFrameAgoSec === 'number' ? data.cloudLastFrameAgoSec : null,
        cloudEspIp: typeof data.cloudEspIp === 'string' ? data.cloudEspIp : '',
        cloudFrameCount: typeof data.cloudFrameCount === 'number' ? data.cloudFrameCount : 0,
      };
      setBridgeStatus(nextStatus);

      const autoTargetUrl =
        nextStatus.online && nextStatus.tunnelUrl
          ? nextStatus.tunnelUrl
          : nextStatus.cloudPushOnline
            ? '/api/cam'
            : '';

      if (autoTargetUrl) {
        const isNewTarget = autoTargetUrl !== lastAppliedBridgeUrlRef.current;
        const alreadyShowingSameStream =
          isStreamingRef.current &&
          profileRef.current.useUnifiedProxy &&
          profileRef.current.baseUrl.trim() === autoTargetUrl;

        lastAppliedBridgeUrlRef.current = autoTargetUrl;

        if (!alreadyShowingSameStream || isNewTarget) {
          setProfile((prev) =>
            prev.baseUrl === autoTargetUrl && prev.useUnifiedProxy
              ? prev
              : {
                  ...prev,
                  baseUrl: autoTargetUrl,
                  useUnifiedProxy: true,
                }
          );
          if (!alreadyShowingSameStream) {
            setStreamNonce(Date.now());
          }
          setIsStreaming(true);
          setConnectionState('live');
          setErrorDetail('');
        }
      }
    } catch {
      // Ignore transient network hiccups during polling
    }
  }, []);

  useEffect(() => {
    void fetchBridgeStatus();
    const timer = window.setInterval(() => {
      void fetchBridgeStatus();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [fetchBridgeStatus]);

  // Persist local admin conveniences
  useEffect(() => {
    if (!isAdmin) return;
    try {
      localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
    } catch {
      // Ignore quota
    }
  }, [profile, isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    try {
      localStorage.setItem(
        STORAGE_KEYS.exportConfig,
        JSON.stringify(exportConfig)
      );
    } catch {
      // Ignore quota
    }
  }, [exportConfig, isAdmin]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.guideSteps,
        JSON.stringify(completedGuideSteps)
      );
    } catch {
      // Ignore quota
    }
  }, [completedGuideSteps]);

  useEffect(() => {
    if (!isAdmin) return;
    try {
      localStorage.setItem(
        STORAGE_KEYS.parkingSlots,
        JSON.stringify(parkingSlots)
      );
    } catch {
      // Ignore quota
    }
  }, [parkingSlots, isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    try {
      localStorage.setItem(STORAGE_KEYS.angleMode, angleMode);
    } catch {
      // Ignore quota
    }
  }, [angleMode, isAdmin]);

  const markDirty = useCallback(() => {
    if (!isAdminRef.current) return;
    hasAdminLocalEditsRef.current = true;
    setHasUnsavedCloudChanges(true);
  }, []);

  const activeStreamUrl = useMemo(() => {
    if (!isStreaming) return '';
    if (!profile.useUnifiedProxy && profile.streamUrlOverride.trim()) {
      const raw = profile.streamUrlOverride.trim();
      const withNonce = `${raw}${raw.includes('?') ? '&' : '?'}t=${streamNonce}`;
      if (!profile.accessToken.trim()) return withNonce;
      return `${withNonce}&token=${encodeURIComponent(profile.accessToken.trim())}`;
    }
    if (!profile.baseUrl.trim()) return '';
    return buildEndpointUrl(
      profile.baseUrl,
      `/stream?t=${streamNonce}`,
      profile.accessToken
    );
  }, [isStreaming, profile, streamNonce]);

  const handleSignInAdmin = async () => {
    setAuthLoading(true);
    setCloudNotice(null);
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ';
      setCloudNotice({
        type: 'error',
        text: `เข้าสู่ระบบ Google ไม่สำเร็จ: ${msg}`,
      });
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOutAccount();
    setIsAdmin(false);
    setActiveTab('monitor');
    if (cloudConfig) {
      applyCloudConfigToView(cloudConfig);
    }
    setCloudNotice({
      type: 'info',
      text: 'ออกจากระบบแอดมินแล้ว ตอนนี้อยู่ในโหมดผู้เยี่ยมชม (อ่านอย่างเดียว)',
    });
  };

  const handleSaveOnline = async () => {
    if (!isAdmin || !authUser) return;
    setIsSavingCloud(true);
    setCloudNotice(null);
    try {
      const syncedBaseUrl =
        profile.baseUrl.trim() ||
        (bridgeStatus?.online
          ? bridgeStatus.tunnelUrl.trim()
          : bridgeStatus?.cloudPushOnline
            ? '/api/cam'
            : '');
      const usePreview =
        connectionState === 'preview' ||
        (!syncedBaseUrl &&
          (profile.useUnifiedProxy || !profile.streamUrlOverride.trim()));

      await saveOnlineStation(
        {
          stationName: exportConfig.cameraTitle || 'OV5640 Smart Parking',
          streamBaseUrl: syncedBaseUrl,
          streamUrlOverride: profile.streamUrlOverride.trim(),
          useUnifiedProxy: profile.useUnifiedProxy,
          angleMode,
          parkingDensity,
          previewScene,
          usePreviewDemo: usePreview,
          cameraStatus: status,
          slots: parkingSlots,
          aiScanSummary,
        },
        authUser
      );
      hasAdminLocalEditsRef.current = false;
      setHasUnsavedCloudChanges(false);
      setCloudNotice({
        type: 'success',
        text: 'บันทึกการตั้งค่ากล้องและช่องจอดขึ้นออนไลน์สำเร็จ! ผู้เยี่ยมชมเครื่องอื่นจะเห็นผลล่าสุดทันที',
      });
    } catch (err) {
      setCloudNotice({
        type: 'error',
        text:
          err instanceof Error
            ? `บันทึกออนไลน์ไม่สำเร็จ: ${err.message}`
            : 'บันทึกออนไลน์ไม่สำเร็จ',
      });
    } finally {
      setIsSavingCloud(false);
    }
  };

  const handleReloadFromCloud = () => {
    if (!cloudConfig) return;
    hasAdminLocalEditsRef.current = false;
    setHasUnsavedCloudChanges(false);
    applyCloudConfigToView(cloudConfig);
    setCloudNotice({
      type: 'info',
      text: 'ดึงค่ากล้องและช่องจอดล่าสุดจากออนไลน์มาแสดงเรียบร้อยแล้ว',
    });
  };

  const handleConnectAndSync = useCallback(async () => {
    if (!isAdmin) return;
    const activeBridge = bridgeStatusRef.current;
    const effectiveBaseUrl =
      profile.baseUrl.trim() ||
      (activeBridge?.online && activeBridge.tunnelUrl
        ? activeBridge.tunnelUrl.trim()
        : '/api/cam');

    setConnectionState('connecting');
    setErrorDetail('');

    try {
      const url = buildEndpointUrl(
        effectiveBaseUrl,
        '/status',
        profile.accessToken
      );
      const res = await fetch(url, { mode: 'cors' });
      if (res.status === 401) {
        throw new Error('Token ไม่ถูกต้อง (401 Unauthorized)');
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} จากกล้องหรือเซิร์ฟเวอร์`);
      }
      const data = await res.json();
      if (effectiveBaseUrl === '/api/cam' && data && data.online === false) {
        throw new Error(
          'ยังไม่ได้รับภาพจากบอร์ด ESP32-S3 โดยตรง (เสียบไฟบอร์ดและเช็ก Web Service URL + รหัสจับคู่ในโค้ด .ino)'
        );
      }
      if (profile.baseUrl.trim() !== effectiveBaseUrl) {
        setProfile((prev) => ({
          ...prev,
          baseUrl: effectiveBaseUrl,
          useUnifiedProxy: true,
        }));
      }
      setStatus((prev) => ({
        ...prev,
        ...data,
      }));
      setConnectionState('live');
      setStreamNonce(Date.now());
      setIsStreaming(true);
      markDirty();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'ไม่สามารถติดต่อกล้องได้';
      setConnectionState('error');
      setIsStreaming(false);
      setErrorDetail(`เชื่อมต่อไม่สำเร็จ: ${message}`);
    }
  }, [isAdmin, profile, markDirty]);

  const handleTogglePreviewDemo = useCallback(
    (targetScene?: PreviewSceneId) => {
      if (!isAdmin) return;
      if (typeof targetScene === 'string') {
        setPreviewScene(targetScene);
        setConnectionState('preview');
        setIsStreaming(false);
        setErrorDetail('');
        markDirty();
        return;
      }
      if (connectionState === 'preview') {
        setConnectionState('idle');
        setIsStreaming(false);
        setErrorDetail('');
      } else {
        setConnectionState('preview');
        setIsStreaming(false);
        setErrorDetail('');
      }
      markDirty();
    },
    [connectionState, isAdmin, markDirty]
  );

  const handleToggleStream = useCallback(() => {
    if (!isAdmin) return;
    if (connectionState === 'preview') {
      setConnectionState('idle');
      return;
    }
    if (isStreaming) {
      setIsStreaming(false);
      if (connectionState === 'live') {
        setConnectionState('idle');
      }
    } else {
      if (!profile.baseUrl.trim() && !profile.streamUrlOverride.trim()) {
        setConnectionState('error');
        setErrorDetail('กรุณากรอก URL ของกล้องก่อนกด Start Stream');
        return;
      }
      setErrorDetail('');
      setStreamNonce(Date.now());
      setIsStreaming(true);
      setConnectionState('live');
    }
  }, [connectionState, isAdmin, isStreaming, profile]);

  const sendCloudControlCommand = useCallback(
    async (varName: string, val: number): Promise<boolean> => {
      const user = authUserRef.current;
      if (!user) return false;
      const idToken = await user.getIdToken();
      const res = await fetch('/api/cam/control', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ var: varName, val }),
      });
      return res.ok;
    },
    []
  );

  const handleUpdateControl = useCallback(
    (key: keyof OV5640Status, value: number) => {
      if (!isAdmin) return;
      setStatus((prev) => ({ ...prev, [key]: value }));
      markDirty();

      if (connectionState === 'preview' || !profile.baseUrl.trim()) {
        return;
      }

      if (debounceTimers.current[key]) {
        window.clearTimeout(debounceTimers.current[key]);
      }

      debounceTimers.current[key] = window.setTimeout(async () => {
        try {
          if (profile.baseUrl.trim() === '/api/cam') {
            const ok = await sendCloudControlCommand(key, value);
            if (!ok) {
              setErrorDetail(`ส่งคำสั่งปรับค่า ${key} ให้บอร์ดไม่สำเร็จ`);
            }
            return;
          }
          const url = buildEndpointUrl(
            profile.baseUrl,
            `/control?var=${encodeURIComponent(key)}&val=${encodeURIComponent(value)}`,
            profile.accessToken
          );
          const res = await fetch(url, { mode: 'cors' });
          if (!res.ok) {
            setErrorDetail(`ปรับค่า ${key} ไม่สำเร็จ (HTTP ${res.status})`);
          }
        } catch {
          setErrorDetail(
            `ส่งคำสั่งปรับค่า ${key} ไม่สำเร็จ (ตรวจสอบการเชื่อมต่อกล้อง)`
          );
        }
      }, 140);
    },
    [connectionState, isAdmin, markDirty, profile, sendCloudControlCommand]
  );

  const handleSetXclk = useCallback(
    async (mhz: number) => {
      if (!isAdmin) return;
      const clamped = Math.max(5, Math.min(24, mhz || 20));
      setStatus((prev) => ({ ...prev, xclk: clamped }));
      markDirty();
      if (connectionState === 'preview' || !profile.baseUrl.trim()) return;
      try {
        if (profile.baseUrl.trim() === '/api/cam') {
          await sendCloudControlCommand('xclk', clamped);
          return;
        }
        const url = buildEndpointUrl(
          profile.baseUrl,
          `/xclk?xclk=${encodeURIComponent(clamped)}`,
          profile.accessToken
        );
        await fetch(url, { mode: 'cors' });
      } catch {
        setErrorDetail('ปรับความถี่ XCLK ไม่สำเร็จ');
      }
    },
    [connectionState, isAdmin, markDirty, profile, sendCloudControlCommand]
  );

  const handleResetDefaults = useCallback(async () => {
    if (!isAdmin) return;
    setStatus(DEFAULT_OV5640_STATUS);
    markDirty();
    if (connectionState === 'preview' || !profile.baseUrl.trim()) return;
    const keys: (keyof OV5640Status)[] = [
      'framesize',
      'quality',
      'brightness',
      'contrast',
      'saturation',
      'sharpness',
      'denoise',
      'ae_level',
      'gainceiling',
      'special_effect',
      'awb',
      'awb_gain',
      'wb_mode',
      'aec',
      'aec2',
      'agc',
      'raw_gma',
      'lenc',
      'hmirror',
      'vflip',
      'bpc',
      'wpc',
      'colorbar',
    ];
    for (const key of keys) {
      try {
        if (profile.baseUrl.trim() === '/api/cam') {
          await sendCloudControlCommand(key, DEFAULT_OV5640_STATUS[key]);
          continue;
        }
        const url = buildEndpointUrl(
          profile.baseUrl,
          `/control?var=${key}&val=${DEFAULT_OV5640_STATUS[key]}`,
          profile.accessToken
        );
        await fetch(url, { mode: 'cors' });
      } catch {
        // Continue resetting remaining params
      }
    }
  }, [connectionState, isAdmin, markDirty, profile, sendCloudControlCommand]);

  const handleCaptureStill = useCallback(async () => {
    if (!isAdmin) return;
    const resLabel =
      OV5640_RESOLUTIONS.find((r) => r.value === status.framesize)?.label ||
      'VGA';
    const timestamp = new Date().toLocaleTimeString('th-TH');

    if (connectionState === 'preview' || !profile.baseUrl.trim()) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src =
        previewScene === 'parking_angled'
          ? '/src/assets/images/test_parking_angled_1795959192506.jpg'
          : previewScene === 'parking_eye_level'
            ? '/src/assets/images/test_parking_eye_level_1795959193402.jpg'
            : '/assets/aistudio/image_9ad6b30b.png';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 640;
        canvas.height = img.naturalHeight || 480;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const brightness = 1 + status.brightness * 0.1;
        const contrast = 1 + status.contrast * 0.12;
        const saturate = 1 + status.saturation * 0.18;
        ctx.filter = `brightness(${brightness}) contrast(${contrast}) saturate(${saturate})`;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
        setSnapshots((prev) => [
          {
            id: String(Date.now()),
            dataUrl,
            timestamp,
            resolutionLabel: resLabel,
            sourceLabel: 'Preview Frame',
          },
          ...prev,
        ]);
      };
      return;
    }

    try {
      const url = buildEndpointUrl(
        profile.baseUrl,
        `/capture?_=${Date.now()}`,
        profile.accessToken
      );
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const dataUrl = URL.createObjectURL(blob);
      setSnapshots((prev) => [
        {
          id: String(Date.now()),
          dataUrl,
          timestamp,
          resolutionLabel: resLabel,
          sourceLabel: 'ESP32 OV5640',
        },
        ...prev,
      ]);
    } catch {
      setErrorDetail(
        'ถ่ายภาพนิ่ง (/capture) ไม่สำเร็จ กรุณาตรวจสอบ CORS หรือการเชื่อมต่อกล้อง'
      );
    }
  }, [connectionState, isAdmin, previewScene, profile, status]);

  const handleReadRegister = useCallback(
    async (regHex: string, maskHex: string): Promise<string> => {
      if (!isAdmin || !profile.baseUrl.trim()) return 'Restricted';
      const reg = parseInt(regHex, 16) || 0;
      const mask = parseInt(maskHex, 16) || 255;
      try {
        const url = buildEndpointUrl(
          profile.baseUrl,
          `/greg?reg=${reg}&mask=${mask}`,
          profile.accessToken
        );
        const res = await fetch(url, { mode: 'cors' });
        return await res.text();
      } catch {
        return 'Error';
      }
    },
    [isAdmin, profile]
  );

  const handleWriteRegister = useCallback(
    async (
      regHex: string,
      maskHex: string,
      valHex: string
    ): Promise<boolean> => {
      if (!isAdmin || !profile.baseUrl.trim()) return false;
      const reg = parseInt(regHex, 16) || 0;
      const mask = parseInt(maskHex, 16) || 255;
      const val = parseInt(valHex, 16) || 0;
      try {
        const url = buildEndpointUrl(
          profile.baseUrl,
          `/reg?reg=${reg}&mask=${mask}&val=${val}`,
          profile.accessToken
        );
        const res = await fetch(url, { mode: 'cors' });
        return res.ok;
      } catch {
        return false;
      }
    },
    [isAdmin, profile]
  );

  const handleSavePinHash = (newHash: string, rawPinForExport: string) => {
    setPinHash(newHash);
    try {
      if (newHash) {
        localStorage.setItem(STORAGE_KEYS.pinHash, newHash);
        sessionStorage.setItem('ov5640_session_unlocked', newHash);
      } else {
        localStorage.removeItem(STORAGE_KEYS.pinHash);
        sessionStorage.removeItem('ov5640_session_unlocked');
      }
    } catch {
      // Ignore storage errors
    }
    setExportConfig((prev) => ({
      ...prev,
      webPin: rawPinForExport,
      webPinHash: newHash,
    }));
  };

  const handleUnlock = () => {
    setIsLocked(false);
    try {
      sessionStorage.setItem('ov5640_session_unlocked', pinHash);
    } catch {
      // Ignore storage errors
    }
  };

  const handleLockNow = () => {
    if (!pinHash) return;
    setIsLocked(true);
    try {
      sessionStorage.removeItem('ov5640_session_unlocked');
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleGuideStep = (stepId: string) => {
    setCompletedGuideSteps((prev) =>
      prev.includes(stepId)
        ? prev.filter((id) => id !== stepId)
        : [...prev, stepId]
    );
  };

  const handleSlotsChange = useCallback(
    (next: ParkingSlot[], isUserEdit = false) => {
      setParkingSlots(next);
      if (isUserEdit) {
        markDirty();
      }
    },
    [markDirty]
  );

  const handleApplyAutoScan = useCallback(
    (result: {
      slots: ParkingSlot[];
      detectedAngle: CameraAngleProfile;
      parkingDensity: ParkingDensityMode;
      summaryTh: string;
    }) => {
      setParkingSlots(result.slots);
      setAngleMode(result.detectedAngle);
      setParkingDensity(result.parkingDensity);
      setAiScanSummary(result.summaryTh);
      markDirty();
      setCloudNotice({
        type: 'success',
        text: `AI วางช่องจอด ${result.slots.length} ช่องเรียบร้อย! อย่าลืมกด "บันทึกขึ้นออนไลน์" เพื่อเผยแพร่ให้ผู้เยี่ยมชม`,
      });
    },
    [markDirty]
  );

  const currentTab: ActiveTab = isAdmin ? activeTab : 'monitor';

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col">
      <TopBar
        activeTab={currentTab}
        onSelectTab={(tab) => {
          if (!isAdmin && tab !== 'monitor') return;
          setActiveTab(tab);
        }}
        isAdmin={isAdmin}
        userEmail={authUser?.email || null}
        authLoading={authLoading}
        hasUnsavedCloudChanges={hasUnsavedCloudChanges}
        isSavingCloud={isSavingCloud}
        hasPinConfigured={Boolean(pinHash)}
        onSignInAdmin={handleSignInAdmin}
        onSignOut={handleSignOut}
        onSaveOnline={handleSaveOnline}
        onOpenSecurityAction={() => setShowPinSetup(true)}
      />

      {cloudNotice && (
        <div
          className={`border-b px-4 sm:px-6 py-2.5 text-xs flex items-center justify-between gap-3 ${
            cloudNotice.type === 'error'
              ? 'border-red-500/30 bg-red-950/30 text-red-200'
              : cloudNotice.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
                : 'border-sky-500/30 bg-sky-950/30 text-sky-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {cloudNotice.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{cloudNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setCloudNotice(null)}
            aria-label="ปิดการแจ้งเตือน"
            className="p-0.5 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {currentTab === 'monitor' && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {isAdmin && (
            <CameraSidebar
              profile={profile}
              onChangeProfile={(next) => {
                setProfile(next);
                markDirty();
              }}
              connectionState={connectionState}
              isStreaming={isStreaming}
              status={status}
              onConnectAndSync={handleConnectAndSync}
              onTogglePreviewDemo={handleTogglePreviewDemo}
              onToggleStream={handleToggleStream}
              onGetStill={handleCaptureStill}
              onSetXclk={handleSetXclk}
              onUpdateControl={handleUpdateControl}
              onResetDefaults={handleResetDefaults}
              onReadRegister={handleReadRegister}
              onWriteRegister={handleWriteRegister}
            />
          )}
          <LiveMonitorView
            isAdmin={isAdmin}
            profile={profile}
            connectionState={connectionState}
            errorDetail={errorDetail}
            isStreaming={isStreaming}
            activeStreamUrl={activeStreamUrl}
            status={status}
            snapshots={snapshots}
            previewScene={previewScene}
            onChangePreviewScene={(scene) => {
              if (!isAdmin) return;
              setPreviewScene(scene);
              markDirty();
            }}
            slots={parkingSlots}
            onChangeSlots={handleSlotsChange}
            angleMode={angleMode}
            onChangeAngleMode={(mode) => {
              if (!isAdmin) return;
              setAngleMode(mode);
              markDirty();
            }}
            parkingDensity={parkingDensity}
            aiScanSummary={aiScanSummary}
            cloudUpdatedAt={cloudConfig?.updatedAt}
            hasCloudConfig={Boolean(cloudConfig)}
            hasUnsavedCloudChanges={hasUnsavedCloudChanges}
            isSavingCloud={isSavingCloud}
            onSaveOnline={handleSaveOnline}
            onReloadFromCloud={handleReloadFromCloud}
            onApplyAutoScan={handleApplyAutoScan}
            onConnectAndSync={handleConnectAndSync}
            onTogglePreviewDemo={handleTogglePreviewDemo}
            onCaptureStill={handleCaptureStill}
            onDeleteSnapshot={(id) =>
              setSnapshots((prev) => prev.filter((s) => s.id !== id))
            }
            onNavigateTab={(tab) => {
              if (isAdmin) setActiveTab(tab);
            }}
            bridgeStatus={bridgeStatus}
          />
        </div>
      )}

      {isAdmin && currentTab === 'guide' && (
        <main className="flex-1 overflow-y-auto">
          <StepByStepGuideView
            completedIds={completedGuideSteps}
            onToggleStep={handleToggleGuideStep}
            onGoToExport={() => setActiveTab('export')}
          />
        </main>
      )}

      {isAdmin && currentTab === 'export' && (
        <main className="flex-1 overflow-y-auto">
          <ExportStudioView
            config={{
              ...exportConfig,
              presetSlots: parkingSlots,
              angleMode,
              parkingDensity,
            }}
            bridgeStatus={bridgeStatus}
            onRefreshBridgeStatus={() => {
              void fetchBridgeStatus();
            }}
            onChangeConfig={(next) => {
              setExportConfig(next);
              if (next.tunnelUrl.trim() && !profile.baseUrl.trim()) {
                setProfile((prev) => ({
                  ...prev,
                  baseUrl: next.tunnelUrl.trim(),
                  accessToken: next.apiToken,
                }));
                markDirty();
              }
            }}
          />
        </main>
      )}

      {isAdmin && (
        <PinLockOverlay
          isLocked={isLocked}
          storedPinHash={pinHash}
          showSetupModal={showPinSetup}
          onUnlock={handleUnlock}
          onCloseSetupModal={() => setShowPinSetup(false)}
          onSavePinHash={handleSavePinHash}
          onLockNow={handleLockNow}
        />
      )}
    </div>
  );
}
