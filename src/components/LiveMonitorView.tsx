import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Box,
  Camera,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Columns2,
  Compass,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  Maximize2,
  PenTool,
  Radio,
  ScanSearch,
  Sparkles,
  SquareDashedBottom,
  Trash2,
  Undo2,
  Video,
  WifiOff,
} from 'lucide-react';
import { OV5640_RESOLUTIONS } from '../data/ov5640Config';
import { useVehicleDetection } from '../hooks/useVehicleDetection';
import {
  BridgeLiveStatus,
  CameraAngleMode,
  CameraAngleProfile,
  ConnectionProfile,
  ConnectionState,
  MonitorViewMode,
  NormalizedPoint,
  OV5640Status,
  ParkingDensityMode,
  ParkingSlot,
  PreviewSceneId,
  SnapshotItem,
  VehicleClass,
} from '../types/camera';
import {
  ANGLE_PROFILE_INFO,
  getSampleSlotsForScene,
  VEHICLE_LABELS_TH,
} from '../utils/parkingDetector';
import { AutoScanModal } from './AutoScanModal';
import { Parking3DMapView } from './Parking3DMapView';
import { DrawToolMode, ParkingOverlayCanvas } from './ParkingOverlayCanvas';

interface LiveMonitorViewProps {
  isAdmin: boolean;
  profile: ConnectionProfile;
  connectionState: ConnectionState;
  errorDetail: string;
  isStreaming: boolean;
  activeStreamUrl: string;
  status: OV5640Status;
  snapshots: SnapshotItem[];
  previewScene: PreviewSceneId;
  onChangePreviewScene: (scene: PreviewSceneId) => void;
  slots: ParkingSlot[];
  onChangeSlots: (next: ParkingSlot[], isUserEdit?: boolean) => void;
  angleMode: CameraAngleMode;
  onChangeAngleMode: (mode: CameraAngleMode) => void;
  parkingDensity: ParkingDensityMode;
  aiScanSummary: string;
  viewMode: MonitorViewMode;
  onChangeViewMode: (mode: MonitorViewMode) => void;
  cloudUpdatedAt?: string;
  hasCloudConfig: boolean;
  hasUnsavedCloudChanges: boolean;
  isSavingCloud: boolean;
  onSaveOnline: () => void;
  onReloadFromCloud: () => void;
  onApplyAutoScan: (result: {
    slots: ParkingSlot[];
    detectedAngle: CameraAngleProfile;
    parkingDensity: ParkingDensityMode;
    summaryTh: string;
  }) => void;
  onConnectAndSync: () => void;
  onTogglePreviewDemo: (targetScene?: PreviewSceneId) => void;
  onCaptureStill: () => void;
  onDeleteSnapshot: (id: string) => void;
  onNavigateTab: (tab: 'guide' | 'export') => void;
  bridgeStatus?: BridgeLiveStatus | null;
}

const PREVIEW_SCENES: { id: PreviewSceneId; label: string; src: string }[] = [
  {
    id: 'parking_angled',
    label: 'ลานจอดมุมเฉียง (6 ช่อง)',
    src: '/src/assets/images/test_parking_angled_1795959192506.jpg',
  },
  {
    id: 'parking_eye_level',
    label: 'ริมถนนระดับสายตา (4 ช่อง)',
    src: '/src/assets/images/test_parking_eye_level_1795959193402.jpg',
  },
  {
    id: 'room',
    label: 'ภาพกล้องเดิมในห้อง',
    src: '/assets/aistudio/image_9ad6b30b.png',
  },
];

export function LiveMonitorView({
  isAdmin,
  profile,
  connectionState,
  errorDetail,
  isStreaming,
  activeStreamUrl,
  status,
  snapshots,
  previewScene,
  onChangePreviewScene,
  slots,
  onChangeSlots,
  angleMode,
  onChangeAngleMode,
  parkingDensity,
  aiScanSummary,
  viewMode,
  onChangeViewMode,
  cloudUpdatedAt,
  hasCloudConfig,
  hasUnsavedCloudChanges,
  isSavingCloud,
  onSaveOnline,
  onReloadFromCloud,
  onApplyAutoScan,
  onConnectAndSync,
  onTogglePreviewDemo,
  onCaptureStill,
  onDeleteSnapshot,
  onNavigateTab,
  bridgeStatus,
}: LiveMonitorViewProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const [objectFit, setObjectFit] = useState<'contain' | 'cover'>('contain');
  const [streamLoadError, setStreamLoadError] = useState(false);
  const [streamRetryTick, setStreamRetryTick] = useState(0);

  const [aiEnabled, setAiEnabled] = useState(true);
  const [drawMode, setDrawMode] = useState<DrawToolMode>('off');
  const [showVehicleBoxes, setShowVehicleBoxes] = useState(true);
  const [showFootprints, setShowFootprints] = useState(true);
  const [frameTick, setFrameTick] = useState(0);
  const [showAutoScanModal, setShowAutoScanModal] = useState(false);

  useEffect(() => {
    setStreamLoadError(false);
    setStreamRetryTick(0);
  }, [activeStreamUrl]);

  useEffect(() => {
    if (!streamLoadError || !isStreaming || !activeStreamUrl || connectionState === 'preview') {
      return;
    }
    const timer = window.setTimeout(() => {
      setStreamRetryTick((t) => t + 1);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [streamLoadError, isStreaming, activeStreamUrl, connectionState]);

  const effectiveLiveImgSrc = useMemo(() => {
    if (!activeStreamUrl) return '';
    if (streamRetryTick === 0) return activeStreamUrl;
    const sep = activeStreamUrl.includes('?') ? '&' : '?';
    return `${activeStreamUrl}${sep}r=${streamRetryTick}`;
  }, [activeStreamUrl, streamRetryTick]);

  const currentResLabel =
    OV5640_RESOLUTIONS.find((r) => r.value === status.framesize)?.label ||
    'VGA (640x480)';

  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';
  const isHttpTarget = profile.baseUrl.trim().toLowerCase().startsWith('http://');
  const mixedContentRisk = isHttpsPage && isHttpTarget;

  const activeImageVisible =
    connectionState === 'preview' || (isStreaming && Boolean(effectiveLiveImgSrc));

  const {
    modelStatus,
    modelError,
    corsError,
    vehicles,
    angleAnalysis,
    inferenceMs,
  } = useVehicleDetection({
    enabled: (aiEnabled || showAutoScanModal) && activeImageVisible,
    imgRef,
    slots,
    angleMode,
    sourceVersion:
      connectionState === 'preview'
        ? `preview-${previewScene}-${frameTick}`
        : `live-${effectiveLiveImgSrc}`,
    onSlotsEvaluated: (evaluated) => onChangeSlots(evaluated, false),
  });

  const activePreviewScene =
    PREVIEW_SCENES.find((s) => s.id === previewScene) || PREVIEW_SCENES[0];

  const emptyCount = slots.filter((s) => !s.occupied).length;
  const occupiedCount = slots.filter((s) => s.occupied).length;

  const vehicleBreakdown = useMemo(() => {
    const counts: Record<VehicleClass, number> = {
      car: 0,
      truck: 0,
      bus: 0,
      motorcycle: 0,
    };
    for (const v of vehicles) {
      counts[v.className] = (counts[v.className] || 0) + 1;
    }
    return counts;
  }, [vehicles]);

  const effectiveAngleProfile =
    angleMode === 'auto' ? angleAnalysis.detectedAngle : angleMode;

  const handleFullscreen = () => {
    if (!viewportRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      viewportRef.current.requestFullscreen().catch(() => {});
    }
  };

  const handleAddSlot = (points: NormalizedPoint[]) => {
    if (!isAdmin) return;
    const nextNum = slots.length + 1;
    const newSlot: ParkingSlot = {
      id: `slot-${Date.now()}`,
      label: `ช่อง ${nextNum}`,
      zoneType: 'standard',
      points,
      occupied: false,
      stabilityFrames: 0,
    };
    onChangeSlots([...slots, newSlot], true);
    setDrawMode('off');
  };

  const handleUndoSlot = () => {
    if (!isAdmin || slots.length === 0) return;
    onChangeSlots(slots.slice(0, -1), true);
  };

  const handleLoadSampleSlots = () => {
    if (!isAdmin) return;
    if (previewScene === 'parking_eye_level') {
      onChangeSlots(getSampleSlotsForScene('parking_eye_level'), true);
    } else {
      onChangeSlots(getSampleSlotsForScene('parking_angled'), true);
    }
    setFrameTick((t) => t + 1);
  };

  const getPreviewTransformStyle = (): React.CSSProperties => {
    const brightness = 1 + status.brightness * 0.1;
    const contrast = 1 + status.contrast * 0.12;
    const saturate = 1 + status.saturation * 0.18;
    let effectFilter = '';
    if (status.special_effect === 1) effectFilter = 'invert(1)';
    else if (status.special_effect === 2) effectFilter = 'grayscale(1)';
    else if (status.special_effect === 3) effectFilter = 'sepia(0.6) hue-rotate(-35deg)';
    else if (status.special_effect === 4) effectFilter = 'sepia(0.6) hue-rotate(60deg)';
    else if (status.special_effect === 5) effectFilter = 'sepia(0.6) hue-rotate(175deg)';
    else if (status.special_effect === 6) effectFilter = 'sepia(0.9)';

    const scaleX = status.hmirror === 1 ? 1 : -1;
    const scaleY = status.vflip === 1 ? -1 : 1;

    return {
      filter: `brightness(${brightness}) contrast(${contrast}) saturate(${saturate}) ${effectFilter}`,
      transform: `scale(${scaleX}, ${scaleY})`,
    };
  };

  const renderStatusBadge = () => {
    if (connectionState === 'live') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
          <Radio className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Live · เชื่อมต่อกล้องสำเร็จ</span>
        </span>
      );
    }
    if (connectionState === 'connecting') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
          <Radio className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Connecting · กำลังติดต่อ ESP32...</span>
        </span>
      );
    }
    if (connectionState === 'preview') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Preview · ภาพจำลองที่แอดมินตั้งไว้</span>
        </span>
      );
    }
    if (connectionState === 'error' || streamLoadError) {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-400">
          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Error · เชื่อมต่อสตรีมไม่สำเร็จ</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
        <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Standby · รอการเชื่อมต่อ</span>
      </span>
    );
  };

  const show2D = viewMode === 'video' || viewMode === 'split';
  const show3D = viewMode === '3d' || viewMode === 'split';

  return (
    <div className="flex-1 min-w-0 p-4 sm:p-6 space-y-4 overflow-y-auto lg:h-[calc(100vh-3.5rem)]">
      {/* Stage Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-3.5">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            {renderStatusBadge()}
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-xs tabular-nums text-slate-300">
              {currentResLabel}
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-slate-300">
              โหมด:{' '}
              <span
                className={
                  parkingDensity === 'double-parking'
                    ? 'text-amber-400 font-medium'
                    : 'text-sky-400 font-medium'
                }
              >
                {parkingDensity === 'double-parking'
                  ? 'จอดซ้อนคันได้'
                  : 'จอดปกติ'}
              </span>
            </span>
            {cloudUpdatedAt && (
              <>
                <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono text-[11px] text-slate-400 hidden sm:inline">
                  อัปเดตออนไลน์: {cloudUpdatedAt}
                </span>
              </>
            )}
          </div>
          <p className="font-mono text-xs text-slate-500 truncate max-w-2xl">
            {bridgeStatus?.online
              ? `ซิงค์ลิงก์กล้องอัตโนมัติจาก Bridge (${bridgeStatus.espLocalIp || 'LAN'} · อัปเดต ${bridgeStatus.lastSeenAgoSec ?? 0} วิที่แล้ว)`
              : isAdmin
                ? profile.baseUrl || 'ยังไม่ได้เชื่อม Bridge — เปิดโปรแกรม start_tunnel.bat เพื่อซิงค์ลิงก์กล้องอัตโนมัติ'
                : hasCloudConfig
                  ? 'รับการตั้งค่ากล้องและช่องจอดออนไลน์อัตโนมัติ (รอสัญญาณ Bridge หรือแสดงภาพที่แอดมินตั้งไว้)'
                  : 'กำลังรอสัญญาณภาพสดอัตโนมัติจากตัว Bridge (ไม่ต้องกรอก URL)'}
          </p>
        </div>

        {/* View Mode Switcher + Screen Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center rounded-lg border border-slate-700 bg-[#0B0F17] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onChangeViewMode('split')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer ${
                viewMode === 'split'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>2D + 3D</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('video')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer ${
                viewMode === 'video'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Video className="w-3.5 h-3.5" aria-hidden="true" />
              <span>กล้องสด</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('3d')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer ${
                viewMode === '3d'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Box className="w-3.5 h-3.5" aria-hidden="true" />
              <span>แผนผัง 3 มิติ</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              setObjectFit(objectFit === 'contain' ? 'cover' : 'contain')
            }
            className="rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            {objectFit === 'contain' ? 'Fit' : 'Fill'}
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={onCaptureStill}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Snapshot</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleFullscreen}
            aria-label="เต็มหน้าจอ"
            className="rounded-lg border border-slate-700 bg-slate-800/70 p-2 text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Live Parking Summary & Admin Control Strip */}
      <div className="rounded-xl border border-slate-800 bg-[#121826] p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Live Counters + Breakdown */}
          <div className="flex flex-wrap items-center gap-3">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => setAiEnabled((v) => !v)}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  aiEnabled
                    ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {aiEnabled
                    ? modelStatus === 'loading'
                      ? 'กำลังโหลด AI...'
                      : 'AI ตรวจจับรถ: เปิดอยู่'
                    : 'เปิด AI ตรวจจับรถ'}
                </span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400">
                <Cpu className="w-4 h-4" aria-hidden="true" />
                <span>
                  {modelStatus === 'loading'
                    ? 'กำลังเตรียมระบบนับรถ...'
                    : 'สรุปผลเรียลไทม์:'}
                </span>
              </span>
            )}

            <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-emerald-400 font-semibold">
                ว่าง {emptyCount} / {slots.length} ช่อง
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-red-400 font-semibold">
                มีรถจอด {occupiedCount} ช่อง
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-sky-400 font-semibold">
                ตรวจพบรถ {vehicles.length} คัน
              </span>
              {aiEnabled && modelStatus === 'ready' && inferenceMs > 0 && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-400">{inferenceMs} ms</span>
                </>
              )}
            </div>
          </div>

          {/* Admin-Only Drawing & 60s AI Auto-Scan Tools */}
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!activeImageVisible}
                onClick={() => setShowAutoScanModal(true)}
                title={
                  activeImageVisible
                    ? 'ให้ AI สแกนพื้นที่จอดอัตโนมัติ (15 วินาที)'
                    : 'ต้องเปิดภาพกล้องหรือภาพตัวอย่างก่อนสแกน'
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <ScanSearch className="w-3.5 h-3.5" aria-hidden="true" />
                <span>AI สแกนพื้นที่ (15 วิ)</span>
              </button>

              <button
                type="button"
                onClick={() => setDrawMode(drawMode === 'rect' ? 'off' : 'rect')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  drawMode === 'rect'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'border border-slate-700 bg-[#0B0F17] text-slate-200 hover:bg-slate-800'
                }`}
              >
                <SquareDashedBottom className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{drawMode === 'rect' ? 'ลากวาด...' : 'วาดกรอบ'}</span>
              </button>

              <button
                type="button"
                onClick={() => setDrawMode(drawMode === 'poly' ? 'off' : 'poly')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  drawMode === 'poly'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'border border-slate-700 bg-[#0B0F17] text-slate-200 hover:bg-slate-800'
                }`}
              >
                <PenTool className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{drawMode === 'poly' ? 'จิ้ม 4 มุม' : '4 มุมเอียง'}</span>
              </button>

              <button
                type="button"
                onClick={handleUndoSlot}
                disabled={slots.length === 0}
                title="ลบช่องล่าสุด"
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ย้อน</span>
              </button>

              <button
                type="button"
                onClick={() => onChangeSlots([], true)}
                disabled={slots.length === 0}
                title="ล้างช่องทั้งหมด"
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-300 hover:text-red-400 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ล้าง</span>
              </button>
            </div>
          )}
        </div>

        {/* Vehicle Type Breakdown & Angle Readout */}
        <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              <span className="font-medium text-slate-100">
                มุมภาพ: {ANGLE_PROFILE_INFO[effectiveAngleProfile].label}
              </span>
            </span>
            <span className="text-slate-600" aria-hidden="true">
              |
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-300">
              {VEHICLE_LABELS_TH.car}: {vehicleBreakdown.car} ·{' '}
              {VEHICLE_LABELS_TH.truck}: {vehicleBreakdown.truck} ·{' '}
              {VEHICLE_LABELS_TH.bus}: {vehicleBreakdown.bus} ·{' '}
              {VEHICLE_LABELS_TH.motorcycle}: {vehicleBreakdown.motorcycle}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAdmin && (
              <select
                aria-label="โหมดวิเคราะห์มุมกล้อง"
                value={angleMode}
                onChange={(e) => onChangeAngleMode(e.target.value as CameraAngleMode)}
                className="rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                <option value="auto">มุมภาพ: อัตโนมัติ (Auto)</option>
                <option value="top-down">บังคับ: มุมสูง (Top-Down)</option>
                <option value="angled">บังคับ: มุมเฉียง (Angled)</option>
                <option value="eye-level">บังคับ: ระดับสายตา (Eye-Level)</option>
              </select>
            )}

            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={showVehicleBoxes}
                onChange={(e) => setShowVehicleBoxes(e.target.checked)}
                className="accent-sky-500"
              />
              <span>กรอบรถ</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={showFootprints}
                onChange={(e) => setShowFootprints(e.target.checked)}
                className="accent-amber-500"
              />
              <span>ฐานล้อ</span>
            </label>
          </div>
        </div>

        {/* Admin Cloud Sync Helper Strip */}
        {isAdmin && (hasUnsavedCloudChanges || hasCloudConfig || aiScanSummary) && (
          <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="text-slate-300 truncate max-w-2xl">
              {aiScanSummary ? (
                <span>
                  <span className="text-sky-400 font-medium">สรุปผล AI:</span>{' '}
                  {aiScanSummary}
                </span>
              ) : hasUnsavedCloudChanges ? (
                <span className="text-amber-300">
                  คุณมีการปรับค่ากล้อง/ช่องจอดที่ยังไม่ได้บันทึกขึ้นออนไลน์
                </span>
              ) : (
                <span className="text-emerald-400">
                  ข้อมูลหน้าเว็บตรงกับระบบออนไลน์แล้ว (ผู้เยี่ยมชมทุกเครื่องเห็นค่าชุดนี้ทันที)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {hasCloudConfig && (
                <button
                  type="button"
                  onClick={onReloadFromCloud}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <CloudDownload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>โหลดค่าล่าสุดจากออนไลน์</span>
                </button>
              )}
              <button
                type="button"
                disabled={isSavingCloud}
                onClick={onSaveOnline}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isSavingCloud ? 'กำลังบันทึก...' : 'บันทึกขึ้นออนไลน์'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Preview Scene Selector (Admin Only) */}
        {isAdmin && connectionState === 'preview' && (
          <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-400 mr-1">ฉากทดสอบ AI:</span>
              {PREVIEW_SCENES.map((scene) => (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => {
                    onChangePreviewScene(scene.id);
                    if (
                      scene.id === 'parking_angled' ||
                      scene.id === 'parking_eye_level'
                    ) {
                      onChangeSlots(getSampleSlotsForScene(scene.id), true);
                    }
                    setFrameTick((t) => t + 1);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    previewScene === scene.id
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'border border-slate-700 bg-[#0B0F17] text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {scene.label}
                </button>
              ))}
            </div>

            {previewScene !== 'room' && (
              <button
                type="button"
                onClick={handleLoadSampleSlots}
                className="inline-flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/20 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>วางกรอบช่องจอดตัวอย่าง</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Diagnostic Warning */}
      {(mixedContentRisk || errorDetail || streamLoadError || corsError || modelError) &&
        connectionState !== 'preview' && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3.5 text-xs text-amber-200 space-y-1.5">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="w-4 h-4 text-amber-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1">
                {errorDetail && <p className="font-medium">{errorDetail}</p>}
                {corsError && <p className="font-medium">{corsError}</p>}
                {modelError && <p className="font-medium">TensorFlow.js: {modelError}</p>}
                {mixedContentRisk && (
                  <p>
                    หน้าเว็บเป็น <span className="font-mono">HTTPS</span>{' '}
                    แต่กล้องเป็น <span className="font-mono">HTTP ({profile.baseUrl})</span>{' '}
                    ให้เปลี่ยนไปใช้ลิงก์ <span className="font-mono">https://....trycloudflare.com</span>
                  </p>
                )}
                {streamLoadError && !mixedContentRisk && (
                  <p>
                    ไม่สามารถโหลดภาพสตรีมจาก <span className="font-mono">{activeStreamUrl}</span>{' '}
                    (ตรวจสอบว่าตัว Bridge และ Cloudflare Tunnel กำลังทำงานอยู่)
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

      {/* Primary Viewport Grid: 2D Live Video + Three.js 3D Parking Map */}
      <div
        ref={viewportRef}
        className={`grid gap-4 ${
          viewMode === 'split'
            ? 'grid-cols-1 xl:grid-cols-2'
            : 'grid-cols-1'
        }`}
      >
        {/* 2D Video + AI Overlay Stage */}
        {show2D && (
          <div className="relative w-full aspect-video min-h-[280px] max-h-[64vh] rounded-xl border border-slate-800 bg-[#06090F] overflow-hidden flex items-center justify-center">
            {connectionState === 'preview' ? (
              <div className="relative w-full h-full flex items-center justify-center bg-[#06090F]">
                <img
                  ref={imgRef}
                  src={activePreviewScene.src}
                  alt={activePreviewScene.label}
                  crossOrigin="anonymous"
                  referrerPolicy="no-referrer"
                  onLoad={() => setFrameTick((t) => t + 1)}
                  style={getPreviewTransformStyle()}
                  className={`w-full h-full transition-transform duration-150 select-none ${
                    objectFit === 'contain' ? 'object-contain' : 'object-cover'
                  }`}
                />
                <ParkingOverlayCanvas
                  imgRef={imgRef}
                  objectFit={objectFit}
                  slots={slots}
                  vehicles={vehicles}
                  drawMode={isAdmin ? drawMode : 'off'}
                  readOnly={!isAdmin}
                  showVehicleBoxes={showVehicleBoxes}
                  showFootprints={showFootprints}
                  onAddSlot={handleAddSlot}
                />
              </div>
            ) : isStreaming && effectiveLiveImgSrc ? (
              <div className="relative w-full h-full flex items-center justify-center bg-[#06090F]">
                <img
                  ref={imgRef}
                  src={effectiveLiveImgSrc}
                  alt="ESP32-S3 OV5640 Live MJPEG Stream"
                  crossOrigin="anonymous"
                  referrerPolicy="no-referrer"
                  onLoad={() => {
                    setStreamLoadError(false);
                  }}
                  onError={() => setStreamLoadError(true)}
                  className={`w-full h-full select-none ${
                    objectFit === 'contain' ? 'object-contain' : 'object-cover'
                  }`}
                />
                <ParkingOverlayCanvas
                  imgRef={imgRef}
                  objectFit={objectFit}
                  slots={slots}
                  vehicles={vehicles}
                  drawMode={isAdmin ? drawMode : 'off'}
                  readOnly={!isAdmin}
                  showVehicleBoxes={showVehicleBoxes}
                  showFootprints={showFootprints}
                  onAddSlot={handleAddSlot}
                />
              </div>
            ) : (
              <div className="max-w-xl px-6 py-10 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-800 bg-[#121826] text-sky-400">
                  <Camera className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-semibold text-slate-100">
                    {isAdmin
                      ? 'พร้อมตรวจจับรถยนต์และนับช่องจอดรถบนสตรีม ESP32-S3'
                      : 'กำลังรอสัญญาณภาพสดจากกล้องอัตโนมัติ'}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-400">
                    {isAdmin
                      ? 'เปิดโปรแกรม start_tunnel.bat บนคอมเพื่อส่งลิงก์เข้าเว็บนี้ให้อัตโนมัติ หรือทดลอง AI สแกนพื้นที่และแผนผัง 3 มิติได้ทันที'
                      : 'ผู้เยี่ยมชมไม่ต้องกรอก URL ใดๆ ทันทีที่เปิดกล้องและตัว Bridge ภาพสดพร้อมแผนผัง 3 มิติจะแสดงขึ้นเองอัตโนมัติ'}
                  </p>
                </div>
                {isAdmin && (
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onTogglePreviewDemo('parking_angled')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>ทดลอง AI &amp; 3D Map (ภาพตัวอย่าง)</span>
                    </button>
                    <button
                      type="button"
                      onClick={onConnectAndSync}
                      className="rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
                    >
                      เชื่อมต่อกล้องจริง
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('guide')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>คู่มือลง Render.com</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Interactive Three.js 3D Spatial Parking Map */}
        {show3D && (
          <div className="relative w-full aspect-video min-h-[280px] max-h-[64vh] rounded-xl border border-slate-800 bg-[#070B12] overflow-hidden">
            <Parking3DMapView
              slots={slots}
              vehicles={vehicles}
              angleProfile={effectiveAngleProfile}
            />
          </div>
        )}
      </div>

      {/* Slot Status List Strip */}
      {slots.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#121826] px-4 py-3 text-xs">
          <span className="text-slate-400 font-medium mr-1">สถานะรายช่อง:</span>
          {slots.map((slot, idx) => (
            <div
              key={slot.id}
              className="inline-flex items-center gap-1.5 text-slate-200"
            >
              <span
                className={`font-semibold ${
                  slot.occupied
                    ? 'text-red-400'
                    : slot.zoneType === 'double'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                }`}
              >
                {slot.label}:{' '}
                {slot.occupied
                  ? `ไม่ว่าง (${slot.matchedVehicle || 'รถ'})`
                  : slot.zoneType === 'double'
                    ? 'ว่าง (ซ้อนคัน)'
                    : 'ว่าง'}
              </span>
              {idx < slots.length - 1 && (
                <span className="text-slate-700 ml-1" aria-hidden="true">
                  ·
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Admin Quick Export Strip */}
      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#121826] px-4 py-3 text-xs">
          <p className="text-slate-300">
            ตั้งค่าและสแกนช่องจอดเสร็จแล้ว กด <span className="text-emerald-400 font-semibold">บันทึกขึ้นออนไลน์</span> เพื่อให้ผู้เยี่ยมชมดูผลได้ทุกเครื่อง หรือ Export ลง Render.com
          </p>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('guide')}
              className="inline-flex items-center gap-1.5 font-medium text-slate-300 hover:text-slate-100 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              <span>ดูวิธีลง Render</span>
            </button>
            <span className="text-slate-700" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('export')}
              className="inline-flex items-center gap-1.5 font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export ไปลง Render</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Captured Snapshots Strip (Admin Only) */}
      {isAdmin && (
        <section aria-labelledby="snapshots-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h3
              id="snapshots-heading"
              className="font-display text-sm font-semibold text-slate-200"
            >
              ภาพนิ่งที่บันทึกไว้ (Snapshots)
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {snapshots.length} รายการ
            </span>
          </div>

          {snapshots.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#121826]/60 px-4 py-6 text-center text-xs text-slate-500">
              ยังไม่มีภาพถ่าย กดปุ่ม <span className="text-slate-300 font-medium">Snapshot</span> เพื่อบันทึกภาพเป็นไฟล์ JPEG
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              {snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="rounded-lg border border-slate-800 bg-[#121826] p-2.5 space-y-2.5"
                >
                  <div className="aspect-video overflow-hidden rounded-md bg-[#06090F]">
                    <img
                      src={snap.dataUrl}
                      alt={`Snapshot ${snap.timestamp}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span className="font-mono tabular-nums truncate">
                      {snap.timestamp} · {snap.sourceLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={snap.dataUrl}
                      download={`ov5640_${snap.id}.jpg`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-sky-400 hover:bg-slate-700 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>ดาวน์โหลด JPG</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => onDeleteSnapshot(snap.id)}
                      aria-label="ลบภาพ"
                      className="rounded-md border border-slate-800 p-1.5 text-slate-400 hover:bg-red-950/50 hover:text-red-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 60-Second Hybrid AI Auto-Scan Modal (Admin Only) */}
      {isAdmin && (
        <AutoScanModal
          isOpen={showAutoScanModal}
          imgRef={imgRef}
          vehicles={vehicles}
          detectedAngle={effectiveAngleProfile}
          currentDensity={parkingDensity}
          onClose={() => setShowAutoScanModal(false)}
          onApplyScanResult={onApplyAutoScan}
        />
      )}
    </div>
  );
}
