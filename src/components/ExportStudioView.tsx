import { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  KeyRound,
  ListTree,
  Radio,
} from 'lucide-react';
import { BOARD_PRESETS } from '../data/ov5640Config';
import {
  AnnotatedLine,
  BridgeLiveStatus,
  ExportConfig,
} from '../types/camera';
import { sha256Hex } from '../utils/crypto';
import {
  generateArduinoSketchLines,
  generateBridgeScriptLines,
  generateHttpdHeaderLines,
  generateLinuxScriptLines,
  generateRenderYamlLines,
  generateStandaloneHtml,
  generateStandaloneHtmlLines,
  generateWindowsScriptLines,
} from '../utils/exportGenerators';

interface ExportStudioViewProps {
  config: ExportConfig;
  onChangeConfig: (next: ExportConfig) => void;
  bridgeStatus?: BridgeLiveStatus | null;
  onRefreshBridgeStatus?: () => void;
}

type ExportFileId =
  | 'bridge'
  | 'win_bat'
  | 'linux_sh'
  | 'render_yaml'
  | 'ino'
  | 'httpd'
  | 'html';

interface ExportFileMeta {
  id: ExportFileId;
  filename: string;
  label: string;
  purpose: string;
  mimeType: string;
  group: 'beginner' | 'arduino';
}

const EXPORT_FILES: ExportFileMeta[] = [
  {
    id: 'bridge',
    filename: 'tunnel_bridge.mjs',
    label: 'ตัว Bridge อัจฉริยะ',
    purpose: 'สแกนหา IP กล้อง + เปิด cloudflared + ส่งลิงก์เข้าเว็บอัตโนมัติ',
    mimeType: 'text/javascript;charset=utf-8',
    group: 'beginner',
  },
  {
    id: 'win_bat',
    filename: 'start_tunnel.bat',
    label: 'ตัวเปิด (Windows)',
    purpose: 'ดับเบิลคลิกไฟล์นี้บน Windows ทีเดียวจบครบทุกขั้นตอน',
    mimeType: 'text/plain;charset=utf-8',
    group: 'beginner',
  },
  {
    id: 'linux_sh',
    filename: 'start_tunnel.sh',
    label: 'ตัวเปิด (Pi/Mac)',
    purpose: 'สำหรับรันบน Raspberry Pi, Linux หรือ macOS',
    mimeType: 'text/x-shellscript;charset=utf-8',
    group: 'beginner',
  },
  {
    id: 'render_yaml',
    filename: 'render.yaml',
    label: 'ตั้งค่า Render Web Service',
    purpose: 'วางในโฟลเดอร์หลักบน GitHub เพื่อ Deploy เป็น Web Service ฟรีบน Render',
    mimeType: 'text/yaml;charset=utf-8',
    group: 'beginner',
  },
  {
    id: 'ino',
    filename: 'esp32s3_ov5640_remote.ino',
    label: 'โค้ดบอร์ด (WiFiManager)',
    purpose: 'รองรับย้าย Wi-Fi ด้วยมือถือ (OV5640-Setup) + mDNS + รีเซ็ตด้วยปุ่ม BOOT',
    mimeType: 'text/plain;charset=utf-8',
    group: 'arduino',
  },
  {
    id: 'httpd',
    filename: 'app_httpd_remote.h',
    label: 'ไฟล์เสริม Arduino',
    purpose: 'วางคู่กับไฟล์ .ino (เพิ่มระบบ CORS + Token บนบอร์ด)',
    mimeType: 'text/plain;charset=utf-8',
    group: 'arduino',
  },
  {
    id: 'html',
    filename: 'index.html',
    label: 'หน้าเว็บเดี่ยวสำรอง',
    purpose: 'ไฟล์ HTML เดี่ยวแบบเรียบง่าย (กรณีไม่ได้รันโหมด Render Web Service)',
    mimeType: 'text/html;charset=utf-8',
    group: 'arduino',
  },
];

export function ExportStudioView({
  config,
  onChangeConfig,
  bridgeStatus,
  onRefreshBridgeStatus,
}: ExportStudioViewProps) {
  const isCloudPushMode = config.uploadMode !== 'tunnel_bridge';
  const [selectedFile, setSelectedFile] = useState<ExportFileId>(
    isCloudPushMode ? 'ino' : 'bridge'
  );
  const [viewMode, setViewMode] = useState<'annotated' | 'raw'>('annotated');
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [pinDraft, setPinDraft] = useState(config.webPin);
  const [showExtraConfig, setShowExtraConfig] = useState(false);
  const [claimingSecret, setClaimingSecret] = useState(false);
  const [claimMessage, setClaimMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const annotatedLines: AnnotatedLine[] = useMemo(() => {
    switch (selectedFile) {
      case 'bridge':
        return generateBridgeScriptLines(config);
      case 'win_bat':
        return generateWindowsScriptLines(config);
      case 'linux_sh':
        return generateLinuxScriptLines(config);
      case 'render_yaml':
        return generateRenderYamlLines();
      case 'ino':
        return generateArduinoSketchLines(config);
      case 'httpd':
        return generateHttpdHeaderLines(config);
      case 'html':
        return generateStandaloneHtmlLines(config);
    }
  }, [selectedFile, config]);

  const rawContentById = (id: ExportFileId): string => {
    if (id === 'html') return generateStandaloneHtml(config);
    if (id === 'render_yaml') {
      return generateRenderYamlLines()
        .map((l) => l.code)
        .join('\n');
    }
    if (id === 'ino') {
      return generateArduinoSketchLines(config)
        .map((l) => l.code)
        .join('\n');
    }
    if (id === 'httpd') {
      return generateHttpdHeaderLines(config)
        .map((l) => l.code)
        .join('\n');
    }
    if (id === 'bridge') {
      return generateBridgeScriptLines(config)
        .map((l) => l.code)
        .join('\n');
    }
    if (id === 'win_bat') {
      return generateWindowsScriptLines(config)
        .map((l) => l.code)
        .join('\n');
    }
    return generateLinuxScriptLines(config)
      .map((l) => l.code)
      .join('\n');
  };

  const currentMeta = EXPORT_FILES.find((f) => f.id === selectedFile)!;
  const currentRawText = useMemo(
    () => rawContentById(selectedFile),
    [selectedFile, config]
  );

  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBridgePack = () => {
    const packIds: ExportFileId[] = ['bridge', 'win_bat', 'render_yaml'];
    packIds.forEach((id, idx) => {
      const meta = EXPORT_FILES.find((f) => f.id === id)!;
      setTimeout(() => {
        triggerDownload(meta.filename, rawContentById(id), meta.mimeType);
      }, idx * 200);
    });
  };

  const handleDownloadArduinoPack = () => {
    const packIds: ExportFileId[] = ['ino', 'httpd'];
    packIds.forEach((id, idx) => {
      const meta = EXPORT_FILES.find((f) => f.id === id)!;
      setTimeout(() => {
        triggerDownload(meta.filename, rawContentById(id), meta.mimeType);
      }, idx * 200);
    });
  };

  const handlePinChange = async (val: string) => {
    setPinDraft(val);
    const hash = val.trim() ? await sha256Hex(val.trim()) : '';
    onChangeConfig({
      ...config,
      webPin: val.trim(),
      webPinHash: hash,
    });
  };

  const handleClaimBridgeSecret = async () => {
    const trimmed = config.bridgeSyncSecret.trim();
    if (trimmed.length < 8) {
      setClaimMessage({
        type: 'err',
        text: 'กรุณาตั้งรหัสจับคู่ Bridge อย่างน้อย 8 ตัวอักษร',
      });
      return;
    }
    setClaimingSecret(true);
    setClaimMessage(null);
    try {
      const res = await fetch('/api/bridge/claim-secret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: trimmed }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'ตั้งรหัสบนเซิร์ฟเวอร์ไม่สำเร็จ');
      }
      setClaimMessage({
        type: 'ok',
        text: 'บันทึกรหัสจับคู่บนเซิร์ฟเวอร์สำเร็จแล้ว! ตอนนี้โหลดชุดไฟล์ Bridge ไปรันได้เลย',
      });
      onRefreshBridgeStatus?.();
    } catch (err) {
      setClaimMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
      });
    } finally {
      setClaimingSecret(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(currentRawText).then(() => {
      setCopiedFile(currentMeta.filename);
      setTimeout(() => setCopiedFile(null), 1800);
    });
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header */}
      <div className="space-y-1.5 border-b border-slate-800 pb-5">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-100">
          {isCloudPushMode
            ? 'โหมดส่งภาพตรงจาก ESP32-S3 (ไม่ต้องเปิดคอม / ไม่ต้องเปิด CMD)'
            : 'ดาวน์โหลด Bridge อัจฉริยะ, โค้ด WiFiManager & ไฟล์ Render Web Service'}
        </h1>
        <p className="text-sm text-slate-400">
          {isCloudPushMode
            ? 'กรอกลิงก์เว็บ + รหัสจับคู่ + ชื่อ Wi-Fi ด้านล่าง แล้วกดดาวน์โหลดไฟล์ .ino + .h อัปโหลดลงบอร์ดครั้งเดียว — หลังจากนั้นเสียบแค่พาวเวอร์แบงก์หรือหัวชาร์จ ภาพก็ขึ้นเว็บให้ทุกคนดูได้ทันที'
            : 'ตั้งค่าเชื่อมเว็บหลักกับรหัสจับคู่ Bridge ด้านล่าง จากนั้นกดดาวน์โหลดไฟล์ไปรันผ่านคอม — เหมาะสำหรับตอนต้องการภาพลื่น 25fps'}
        </p>
      </div>

      {/* Upload Mode Switcher */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <button
          type="button"
          onClick={() => {
            onChangeConfig({ ...config, uploadMode: 'cloud_push' });
            setSelectedFile('ino');
          }}
          className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
            isCloudPushMode
              ? 'border-emerald-500 bg-emerald-950/25 text-slate-100'
              : 'border-slate-800 bg-[#121826] text-slate-400 hover:border-slate-700 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-sm font-semibold text-emerald-300">
              วิธีที่ 1: บอร์ดส่งภาพเข้าเว็บตรง (แนะนำ)
            </span>
            {isCloudPushMode && (
              <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                กำลังเลือก
              </span>
            )}
          </div>
          <p className="leading-relaxed text-slate-300">
            ไม่ต้องเปิดคอม ไม่ต้องเปิด CMD ใช้ได้บน PSUWIT WIFI และดูพร้อมกันได้ไม่จำกัดจอ (~1–2 ภาพ/วินาที)
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            onChangeConfig({ ...config, uploadMode: 'tunnel_bridge' });
            setSelectedFile('bridge');
          }}
          className={`rounded-xl border p-4 text-left transition-colors cursor-pointer ${
            !isCloudPushMode
              ? 'border-sky-500 bg-sky-950/25 text-slate-100'
              : 'border-slate-800 bg-[#121826] text-slate-400 hover:border-slate-700 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-sm font-semibold text-sky-300">
              วิธีที่ 2: สตรีมภาพลื่นผ่านคอม (Bridge + Tunnel)
            </span>
            {!isCloudPushMode && (
              <span className="rounded bg-sky-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                กำลังเลือก
              </span>
            )}
          </div>
          <p className="leading-relaxed text-slate-300">
            ได้ภาพวิดีโอลื่น 25fps แต่ต้องเปิดไฟล์ start_tunnel.bat บนคอมค้างไว้ระหว่างใช้งาน
          </p>
        </button>
      </div>

      {/* Live Camera / Bridge Status Strip */}
      <div className="rounded-xl border border-slate-800 bg-[#121826] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <Radio
            className={`w-4 h-4 ${
              bridgeStatus?.cloudPushOnline || bridgeStatus?.online
                ? 'text-emerald-400'
                : 'text-slate-500'
            }`}
            aria-hidden="true"
          />
          {bridgeStatus?.cloudPushOnline ? (
            <span className="text-emerald-300 font-medium">
              บอร์ดส่งภาพตรงเข้าเว็บออนไลน์อยู่ · IP {bridgeStatus.cloudEspIp || 'LAN'} · รับแล้ว {bridgeStatus.cloudFrameCount || 0} เฟรม (ล่าสุด {bridgeStatus.cloudLastFrameAgoSec ?? 0} วิก่อน)
            </span>
          ) : bridgeStatus?.online ? (
            <span className="text-sky-300 font-medium">
              Bridge ผ่านคอมออนไลน์อยู่ · IP กล้อง {bridgeStatus.espLocalIp || 'LAN'} · ลิงก์ {bridgeStatus.tunnelUrl}
            </span>
          ) : (
            <span className="text-slate-400">
              สถานะกล้อง: ยังไม่พบสัญญาณ (เมื่อแฟลชโค้ดแล้วเสียบไฟบอร์ด หรือเปิด start_tunnel.bat ระบบจะเชื่อมต่อเองอัตโนมัติ)
            </span>
          )}
        </div>
        <div className="font-mono text-[11px]">
          {bridgeStatus?.secretConfigured ? (
            <span className="text-emerald-400">
              รหัสจับคู่บนเว็บ: ตั้งค่าแล้ว ({bridgeStatus.secretSource === 'env' ? 'Env Var' : 'Claimed'})
            </span>
          ) : (
            <span className="text-amber-300">
              รหัสจับคู่บนเว็บ: ยังไม่ได้ตั้งค่า
            </span>
          )}
        </div>
      </div>

      {/* Setup Box */}
      <section className="rounded-xl border border-slate-800 bg-[#121826] p-5 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label
              htmlFor="exp-web-url"
              className="block font-semibold text-slate-200 mb-1.5"
            >
              1. ลิงก์เว็บหลักของคุณ (Web Service URL)
            </label>
            <input
              id="exp-web-url"
              type="text"
              value={config.webServiceUrl}
              onChange={(e) =>
                onChangeConfig({ ...config, webServiceUrl: e.target.value })
              }
              placeholder="https://my-cam.onrender.com"
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2.5 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              ใส่ลิงก์ https:// ของเว็บ Render ที่เปิดให้ทุกคนดู (บอร์ดจะยิงภาพเข้ามาที่ลิงก์นี้ตรงๆ)
            </p>
          </div>

          <div>
            <label
              htmlFor="exp-bridge-secret"
              className="block font-semibold text-slate-200 mb-1.5"
            >
              2. รหัสจับคู่ (BRIDGE_SYNC_SECRET)
            </label>
            <div className="flex gap-2">
              <input
                id="exp-bridge-secret"
                type="text"
                value={config.bridgeSyncSecret}
                onChange={(e) =>
                  onChangeConfig({ ...config, bridgeSyncSecret: e.target.value })
                }
                placeholder="ตั้งรหัส 8+ ตัว เช่น mycam-2026"
                className="flex-1 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2.5 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              {bridgeStatus && !bridgeStatus.secretConfigured && (
                <button
                  type="button"
                  disabled={claimingSecret}
                  onClick={handleClaimBridgeSecret}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-2 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{claimingSecret ? 'กำลังตั้ง...' : 'ตั้งรหัสบนเว็บ'}</span>
                </button>
              )}
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              {bridgeStatus?.secretSource === 'env'
                ? 'กรอกรหัสให้ตรงกับค่า BRIDGE_SYNC_SECRET ที่ตั้งไว้ใน Render'
                : 'ใส่รหัส 8 ตัวขึ้นไปให้ตรงกับใน Render (BRIDGE_SYNC_SECRET) เพื่อกันคนอื่นยิงภาพปลอม'}
            </p>
          </div>

          {isCloudPushMode ? (
            <div>
              <label
                htmlFor="exp-wifi1"
                className="block font-semibold text-slate-200 mb-1.5"
              >
                3. ชื่อ Wi-Fi หลัก + รหัส (เช่น Wi-Fi บ้าน)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  id="exp-wifi1"
                  type="text"
                  value={config.wifiSsid}
                  onChange={(e) =>
                    onChangeConfig({ ...config, wifiSsid: e.target.value })
                  }
                  placeholder="ชื่อ Wi-Fi บ้าน"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                />
                <input
                  type="password"
                  value={config.wifiPassword}
                  onChange={(e) =>
                    onChangeConfig({ ...config, wifiPassword: e.target.value })
                  }
                  placeholder="รหัสผ่าน"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                บอร์ดจะสลับเชื่อมให้อัตโนมัติเมื่ออยู่ที่บ้าน
              </p>
            </div>
          ) : (
            <div>
              <label
                htmlFor="exp-ip"
                className="block font-semibold text-slate-200 mb-1.5"
              >
                3. IP กล้องสำรอง (ระบบสแกนใหม่ให้อัตโนมัติ)
              </label>
              <input
                id="exp-ip"
                type="text"
                value={config.espLocalIp}
                onChange={(e) =>
                  onChangeConfig({ ...config, espLocalIp: e.target.value })
                }
                placeholder="192.168.1.137"
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2.5 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                เวลาย้าย Wi-Fi ตัว Bridge จะสแกนวงแลนหา IP ใหม่ให้เองอัตโนมัติ
              </p>
            </div>
          )}
        </div>

        {isCloudPushMode && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-3 border-t border-slate-800/80">
            <div>
              <label
                htmlFor="exp-wifi2"
                className="block font-semibold text-slate-200 mb-1.5"
              >
                4. ชื่อ Wi-Fi จุดที่ 2 (เช่น โรงเรียน PSUWIT WIFI)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  id="exp-wifi2"
                  type="text"
                  value={config.secondaryWifiSsid || ''}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      secondaryWifiSsid: e.target.value,
                    })
                  }
                  placeholder="เช่น PSUWIT WIFI"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                />
                <input
                  type="password"
                  value={config.secondaryWifiPassword || ''}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      secondaryWifiPassword: e.target.value,
                    })
                  }
                  placeholder="เว้นว่างถ้าเป็น Open Wi-Fi"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                ถ้าเป็น Wi-Fi ไม่มีรหัส (Open) ให้เว้นช่องรหัสผ่านว่างไว้ บอร์ดจะต่อให้เอง
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3 text-[11px] text-slate-300 space-y-1">
              <div className="font-semibold text-emerald-300">
                เช็กก่อนกดโหลดโค้ดไปแฟลชขึ้น ESP32-S3:
              </div>
              {(!config.webServiceUrl.trim() || !config.bridgeSyncSecret.trim()) ? (
                <div className="text-amber-300">
                  กรุณากรอกช่อง 1 (Web Service URL) และช่อง 2 (รหัสจับคู่) ให้ครบก่อนโหลด .ino ไม่อย่างนั้นบอร์ดจะยังไม่ส่งภาพขึ้นเว็บครับ
                </div>
              ) : (
                <div className="text-slate-300">
                  พร้อมแล้ว! โค้ด <span className="font-mono text-white">.ino</span> จะส่งภาพไปที่{' '}
                  <span className="font-mono text-emerald-300">{config.webServiceUrl.trim()}</span>{' '}
                  อัตโนมัติทุก ~0.75 วินาทีโดยไม่ต้องเปิดคอมเลย
                </div>
              )}
            </div>
          </div>
        )}

        {claimMessage && (
          <div
            className={`rounded-lg border px-3.5 py-2 text-xs ${
              claimMessage.type === 'ok'
                ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-200'
                : 'border-red-500/30 bg-red-950/30 text-red-200'
            }`}
          >
            {claimMessage.text}
          </div>
        )}

        {/* Download Actions */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800">
          {isCloudPushMode ? (
            <>
              <button
                type="button"
                onClick={handleDownloadArduinoPack}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>ดาวน์โหลดโค้ดบอร์ดส่งตรงเข้าเว็บ (.ino + .h)</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    'render.yaml',
                    rawContentById('render_yaml'),
                    'text/yaml;charset=utf-8'
                  )
                }
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-semibold text-slate-100 hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <span>โหลด render.yaml (สำหรับ Render)</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleDownloadBridgePack}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>ดาวน์โหลดชุด Auto-Bridge 3 ไฟล์ (Bridge + .bat + render.yaml)</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadArduinoPack}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-semibold text-slate-100 hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span>โหลดโค้ดบอร์ด WiFiManager (.ino + .h)</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    'start_tunnel.sh',
                    rawContentById('linux_sh'),
                    'text/x-shellscript;charset=utf-8'
                  )
                }
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0B0F17] px-4 py-3 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <span>โหลดตัวเปิด Mac/Pi (.sh)</span>
              </button>
            </>
          )}
        </div>

        {/* Optional Extra Config */}
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setShowExtraConfig(!showExtraConfig)}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            {showExtraConfig ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
            <span>
              ตั้งค่าเสริมความปลอดภัยและรุ่นขาบอร์ด (Token ลับ, PIN, รุ่นบอร์ด ESP32-S3)
            </span>
          </button>

          {showExtraConfig && (
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs pt-3 border-t border-slate-800">
              <div>
                <label className="block text-slate-400 mb-1">ชื่อจุดติดตั้งกล้อง</label>
                <input
                  type="text"
                  value={config.cameraTitle}
                  onChange={(e) =>
                    onChangeConfig({ ...config, cameraTitle: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  API Token กล้อง (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={config.apiToken}
                  onChange={(e) =>
                    onChangeConfig({ ...config, apiToken: e.target.value })
                  }
                  placeholder="เช่น cam999 (เว้นว่างได้)"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  PIN หน้าเว็บเดี่ยวสำรอง
                </label>
                <input
                  type="text"
                  value={pinDraft}
                  onChange={(e) => handlePinChange(e.target.value)}
                  placeholder="เว้นว่างได้"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  พอร์ต Bridge บนคอม
                </label>
                <input
                  type="number"
                  value={config.bridgePort}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      bridgePort: Number(e.target.value) || 8080,
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-slate-100"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  Wi-Fi บ้าน (สำหรับ .ino — ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={config.wifiSsid}
                  onChange={(e) =>
                    onChangeConfig({ ...config, wifiSsid: e.target.value })
                  }
                  placeholder="เช่น Sujiraporn_2.4GHz"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  รหัส Wi-Fi บ้าน (เว้นว่างถ้า Open)
                </label>
                <input
                  type="password"
                  value={config.wifiPassword}
                  onChange={(e) =>
                    onChangeConfig({ ...config, wifiPassword: e.target.value })
                  }
                  placeholder="รหัสผ่าน Wi-Fi บ้าน"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  Wi-Fi โรงเรียน/จุดที่ 2 (สำหรับ .ino)
                </label>
                <input
                  type="text"
                  value={config.secondaryWifiSsid || ''}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      secondaryWifiSsid: e.target.value,
                    })
                  }
                  placeholder="เช่น PSUWIT WIFI"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  รหัส Wi-Fi จุดที่ 2 (Open ให้เว้นว่าง)
                </label>
                <input
                  type="password"
                  value={config.secondaryWifiPassword || ''}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      secondaryWifiPassword: e.target.value,
                    })
                  }
                  placeholder="เว้นว่างสำหรับ Open Wi-Fi"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-slate-100"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-2 pt-1">
                <span className="text-slate-400">รุ่นขา Pinout ESP32-S3:</span>
                {(
                  Object.keys(BOARD_PRESETS) as ExportConfig['boardPreset'][]
                ).map((presetKey) => {
                  const preset = BOARD_PRESETS[presetKey];
                  const active = config.boardPreset === presetKey;
                  return (
                    <button
                      key={presetKey}
                      type="button"
                      onClick={() =>
                        onChangeConfig({ ...config, boardPreset: presetKey })
                      }
                      className={`rounded-md px-3 py-1.5 font-medium cursor-pointer ${
                        active
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'border border-slate-700 bg-[#0B0F17] text-slate-300'
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Code Inspector & Line-by-Line Teaching */}
      <section className="rounded-xl border border-slate-800 bg-[#121826] overflow-hidden">
        <div className="border-b border-slate-800 bg-[#0F1522] p-2.5 flex flex-wrap gap-1.5">
          {EXPORT_FILES.map((file) => {
            const active = selectedFile === file.id;
            return (
              <button
                key={file.id}
                type="button"
                onClick={() => setSelectedFile(file.id)}
                className={`rounded-lg px-3 py-2 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-800 text-slate-100 border border-slate-700'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40 border border-transparent'
                }`}
              >
                <div className="text-xs font-semibold whitespace-nowrap">
                  {file.label}
                </div>
                <div className="font-mono text-[11px] text-sky-400 whitespace-nowrap">
                  {file.filename}
                </div>
              </button>
            );
          })}
        </div>

        <div className="border-b border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="font-mono text-sm font-semibold text-slate-100">
              {currentMeta.filename}
            </div>
            <p className="text-xs text-slate-400">{currentMeta.purpose}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center rounded-lg border border-slate-700 bg-[#0B0F17] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('annotated')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer ${
                  viewMode === 'annotated'
                    ? 'bg-slate-800 text-sky-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ListTree className="w-3.5 h-3.5" aria-hidden="true" />
                <span>อ่านคำอธิบายทีละบรรทัด</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('raw')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors cursor-pointer ${
                  viewMode === 'raw'
                    ? 'bg-slate-800 text-sky-400'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>โค้ดล้วน</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
            >
              {copiedFile === currentMeta.filename ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>คัดลอกแล้ว</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  currentMeta.filename,
                  currentRawText,
                  currentMeta.mimeType
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>โหลด {currentMeta.filename}</span>
            </button>
          </div>
        </div>

        {viewMode === 'annotated' ? (
          <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-800/60 bg-[#0B0F17]">
            {annotatedLines.map((line, index) => (
              <div key={index}>
                {line.section && (
                  <div className="bg-[#121826] border-y border-slate-800 px-4 py-2 text-xs font-semibold text-sky-400">
                    {line.section}
                  </div>
                )}
                <div className="grid grid-cols-1 lg:grid-cols-12 hover:bg-slate-900/50 transition-colors">
                  <div className="lg:col-span-6 flex items-start gap-3 px-4 py-2 border-b lg:border-b-0 lg:border-r border-slate-800/60 overflow-x-auto">
                    <span className="font-mono text-[11px] tabular-nums text-slate-600 select-none w-7 shrink-0 text-right pt-0.5">
                      {index + 1}
                    </span>
                    <code className="font-mono text-xs text-slate-100 whitespace-pre">
                      {line.code || ' '}
                    </code>
                  </div>
                  <div className="lg:col-span-6 px-4 py-2 text-xs leading-relaxed text-slate-300 flex items-center">
                    {line.explain}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="max-h-[60vh] overflow-auto bg-[#0B0F17] p-4">
            <pre className="font-mono text-xs leading-relaxed text-slate-200">
              <code>{currentRawText}</code>
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
