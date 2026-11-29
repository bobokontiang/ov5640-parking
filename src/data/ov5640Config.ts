import { ExportConfig, OV5640Status } from '../types/camera';

export const DEFAULT_OV5640_STATUS: OV5640Status = {
  xclk: 20,
  framesize: 8, // VGA (640x480)
  quality: 12,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  sharpness: 0,
  denoise: 0,
  ae_level: 0,
  gainceiling: 0,
  special_effect: 0,
  awb: 1,
  awb_gain: 1,
  wb_mode: 0,
  aec: 1,
  aec2: 0,
  agc: 1,
  raw_gma: 1,
  lenc: 1,
  hmirror: 1,
  vflip: 0,
  bpc: 1,
  wpc: 1,
  colorbar: 0,
};

export const OV5640_RESOLUTIONS: { value: number; label: string }[] = [
  { value: 0, label: '96x96 (QQVGA-Sq)' },
  { value: 1, label: 'QQVGA (160x120)' },
  { value: 2, label: 'QCIF (176x144)' },
  { value: 3, label: 'HQVGA (240x176)' },
  { value: 4, label: '240x240' },
  { value: 5, label: 'QVGA (320x240)' },
  { value: 6, label: 'CIF (400x296)' },
  { value: 7, label: 'HVGA (480x320)' },
  { value: 8, label: 'VGA (640x480)' },
  { value: 9, label: 'SVGA (800x600)' },
  { value: 10, label: 'XGA (1024x768)' },
  { value: 11, label: 'HD (1280x720)' },
  { value: 12, label: 'SXGA (1280x1024)' },
  { value: 13, label: 'UXGA (1600x1200)' },
  { value: 14, label: 'FHD (1920x1080)' },
  { value: 17, label: 'QXGA (2048x1536)' },
  { value: 18, label: 'QHD (2560x1440)' },
  { value: 21, label: 'QSXGA (2560x1920)' },
];

export const OV5640_EFFECTS: { value: number; label: string }[] = [
  { value: 0, label: 'No Effect' },
  { value: 1, label: 'Negative' },
  { value: 2, label: 'Grayscale' },
  { value: 3, label: 'Red Tint' },
  { value: 4, label: 'Green Tint' },
  { value: 5, label: 'Blue Tint' },
  { value: 6, label: 'Sepia' },
];

export interface BoardPresetInfo {
  id: ExportConfig['boardPreset'];
  name: string;
  subtitle: string;
  pins: {
    PWDN: number;
    RESET: number;
    XCLK: number;
    SIOD: number;
    SIOC: number;
    Y9: number;
    Y8: number;
    Y7: number;
    Y6: number;
    Y5: number;
    Y4: number;
    Y3: number;
    Y2: number;
    VSYNC: number;
    HREF: number;
    PCLK: number;
  };
}

export const BOARD_PRESETS: Record<ExportConfig['boardPreset'], BoardPresetInfo> = {
  esp32s3_wroom_cam: {
    id: 'esp32s3_wroom_cam',
    name: 'ESP32-S3-CAM / N16R8 Standard',
    subtitle: 'บอร์ด ESP32-S3 N16R8 (WROOM-1 Dual Type-C / Goouuu S3 CAM)',
    pins: {
      PWDN: -1,
      RESET: -1,
      XCLK: 15,
      SIOD: 4,
      SIOC: 5,
      Y9: 16,
      Y8: 17,
      Y7: 18,
      Y6: 12,
      Y5: 10,
      Y4: 8,
      Y3: 9,
      Y2: 11,
      VSYNC: 6,
      HREF: 7,
      PCLK: 13,
    },
  },
  freenove_s3_wroom: {
    id: 'freenove_s3_wroom',
    name: 'Freenove ESP32-S3 WROOM CAM',
    subtitle: 'พินมาตรฐาน Freenove S3 CAM (เหมือนกลุ่ม N16R8 ยอดนิยม)',
    pins: {
      PWDN: -1,
      RESET: -1,
      XCLK: 15,
      SIOD: 4,
      SIOC: 5,
      Y9: 16,
      Y8: 17,
      Y7: 18,
      Y6: 12,
      Y5: 10,
      Y4: 8,
      Y3: 9,
      Y2: 11,
      VSYNC: 6,
      HREF: 7,
      PCLK: 13,
    },
  },
  xiao_s3_sense: {
    id: 'xiao_s3_sense',
    name: 'Seeed XIAO ESP32S3 Sense',
    subtitle: 'สำหรับบอร์ด XIAO S3 Sense (OV5640 / OV2640)',
    pins: {
      PWDN: -1,
      RESET: -1,
      XCLK: 10,
      SIOD: 40,
      SIOC: 39,
      Y9: 48,
      Y8: 11,
      Y7: 12,
      Y6: 14,
      Y5: 16,
      Y4: 18,
      Y3: 17,
      Y2: 15,
      VSYNC: 38,
      HREF: 47,
      PCLK: 13,
    },
  },
};
