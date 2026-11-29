export type ActiveTab = 'monitor' | 'guide' | 'export';

export type UserRole = 'visitor' | 'admin';

export type ParkingDensityMode = 'normal' | 'double-parking';

export type SlotZoneType = 'standard' | 'double';

export type ConnectionState = 'idle' | 'connecting' | 'live' | 'preview' | 'error';

export type PreviewSceneId = 'parking_angled' | 'parking_eye_level' | 'room';

export type VehicleClass = 'car' | 'truck' | 'bus' | 'motorcycle';

export type CameraAngleMode = 'auto' | 'top-down' | 'angled' | 'eye-level';

export type CameraAngleProfile = 'top-down' | 'angled' | 'eye-level';

export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface ParkingSlot {
  id: string;
  label: string;
  zoneType?: SlotZoneType;
  points: NormalizedPoint[]; // 4 vertices in normalized [0..1] image coordinates
  occupied: boolean;
  stabilityFrames: number;
  matchedVehicle?: string;
  matchedVehicleClass?: VehicleClass;
  confidence?: number;
}

export interface DetectedVehicle {
  id: string;
  className: VehicleClass;
  score: number;
  bbox: [number, number, number, number]; // normalized [x, y, w, h]
  footprint: [number, number, number, number]; // normalized ground-plane anchor box
}

export interface VehicleTrackCluster {
  cx: number;
  cy: number;
  w: number;
  h: number;
  count: number;
  dominantClass: VehicleClass;
}

export interface AngleAnalysisResult {
  detectedAngle: CameraAngleProfile;
  strategyName: string;
  reason: string;
  avgAspectRatio: number;
  verticalGradient: number;
}

export interface OV5640Status {
  xclk: number;
  framesize: number;
  quality: number;
  brightness: number;
  contrast: number;
  saturation: number;
  sharpness: number;
  denoise: number;
  ae_level: number;
  gainceiling: number;
  special_effect: number;
  awb: number;
  awb_gain: number;
  wb_mode: number;
  aec: number;
  aec2: number;
  agc: number;
  raw_gma: number;
  lenc: number;
  hmirror: number;
  vflip: number;
  bpc: number;
  wpc: number;
  colorbar: number;
}

export interface ConnectionProfile {
  baseUrl: string;
  streamUrlOverride: string;
  accessToken: string;
  useUnifiedProxy: boolean;
}

export interface OnlineStationConfig {
  stationName: string;
  streamBaseUrl: string;
  streamUrlOverride: string;
  useUnifiedProxy: boolean;
  angleMode: CameraAngleMode;
  parkingDensity: ParkingDensityMode;
  previewScene: PreviewSceneId;
  usePreviewDemo: boolean;
  cameraStatus: OV5640Status;
  slots: ParkingSlot[];
  aiScanSummary: string;
  ownerUid: string;
  updatedAt?: string;
}

export interface SnapshotItem {
  id: string;
  dataUrl: string;
  timestamp: string;
  resolutionLabel: string;
  sourceLabel: string;
}

export interface BridgeLiveStatus {
  online: boolean;
  tunnelUrl: string;
  espLocalIp: string;
  stationName: string;
  lastHeartbeatAt: number | null;
  lastSeenAgoSec: number | null;
  secretConfigured: boolean;
  secretSource: 'env' | 'claimed' | 'none';
  cloudPushOnline?: boolean;
  cloudLastFrameAgoSec?: number | null;
  cloudEspIp?: string;
  cloudFrameCount?: number;
}

export interface ExportConfig {
  uploadMode?: 'cloud_push' | 'tunnel_bridge';
  tunnelUrl: string;
  espLocalIp: string;
  bridgePort: number;
  wifiSsid: string;
  wifiPassword: string;
  secondaryWifiSsid?: string;
  secondaryWifiPassword?: string;
  webPin: string;
  webPinHash: string;
  apiToken: string;
  webServiceUrl: string;
  bridgeSyncSecret: string;
  boardPreset: 'esp32s3_wroom_cam' | 'freenove_s3_wroom' | 'xiao_s3_sense';
  cameraTitle: string;
  presetSlots?: ParkingSlot[];
  angleMode?: CameraAngleMode;
  parkingDensity?: ParkingDensityMode;
}

export interface AnnotatedLine {
  code: string;
  explain: string;
  section?: string;
}

export interface GuideStep {
  id: string;
  phase: number;
  title: string;
  summary: string;
  duration: string;
  steps: {
    id: string;
    label: string;
    detail: string;
    command?: string;
    warning?: string;
  }[];
}
