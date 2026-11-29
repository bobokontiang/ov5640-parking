import { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronRight,
  Eye,
  Play,
  Plug,
  RotateCcw,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import { OV5640_EFFECTS, OV5640_RESOLUTIONS } from '../data/ov5640Config';
import {
  ConnectionProfile,
  ConnectionState,
  OV5640Status,
} from '../types/camera';

interface CameraSidebarProps {
  profile: ConnectionProfile;
  onChangeProfile: (next: ConnectionProfile) => void;
  connectionState: ConnectionState;
  isStreaming: boolean;
  status: OV5640Status;
  onConnectAndSync: () => void;
  onTogglePreviewDemo: () => void;
  onToggleStream: () => void;
  onGetStill: () => void;
  onSetXclk: (mhz: number) => void;
  onUpdateControl: (key: keyof OV5640Status, value: number) => void;
  onResetDefaults: () => void;
  onReadRegister: (regHex: string, maskHex: string) => Promise<string>;
  onWriteRegister: (
    regHex: string,
    maskHex: string,
    valHex: string
  ) => Promise<boolean>;
}

interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  zeroLabel?: string;
  onChange: (value: number) => void;
}

function SliderControl({
  label,
  value,
  min,
  max,
  zeroLabel,
  onChange,
}: SliderControlProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-300">{label}</span>
        <span className="font-mono tabular-nums text-sky-400">
          {zeroLabel && value === 0 ? zeroLabel : value}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className="font-mono text-[10px] tabular-nums text-slate-500 w-7 text-left">
          {zeroLabel && min === 0 ? zeroLabel : min}
        </span>
        <input
          type="range"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="studio-slider flex-1"
          aria-label={label}
        />
        <span className="font-mono text-[10px] tabular-nums text-slate-500 w-7 text-right">
          {max}
        </span>
      </div>
    </div>
  );
}

interface ToggleControlProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleControl({ label, checked, onChange }: ToggleControlProps) {
  return (
    <label className="flex items-center justify-between py-1 cursor-pointer select-none">
      <span className="text-xs text-slate-300">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
          checked
            ? 'border-sky-500 bg-sky-500'
            : 'border-slate-700 bg-slate-800'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </button>
    </label>
  );
}

export function CameraSidebar({
  profile,
  onChangeProfile,
  connectionState,
  isStreaming,
  status,
  onConnectAndSync,
  onTogglePreviewDemo,
  onToggleStream,
  onGetStill,
  onSetXclk,
  onUpdateControl,
  onResetDefaults,
  onReadRegister,
  onWriteRegister,
}: CameraSidebarProps) {
  const [xclkDraft, setXclkDraft] = useState<number>(status.xclk || 20);
  const [showImageTuning, setShowImageTuning] = useState(true);
  const [showSensorToggles, setShowSensorToggles] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showSplitStream, setShowSplitStream] = useState(!profile.useUnifiedProxy);

  const [regAddr, setRegAddr] = useState('0x3008');
  const [regMask, setRegMask] = useState('0xFF');
  const [regVal, setRegVal] = useState('0x02');
  const [regResult, setRegResult] = useState('');

  return (
    <aside className="w-full lg:w-[300px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#0F1522] flex flex-col lg:h-[calc(100vh-3.5rem)] lg:overflow-y-auto">
      {/* Simple Connection Box */}
      <div className="p-4 space-y-3 border-b border-slate-800">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-100">
            1. เชื่อมต่อกล้องของคุณ
          </h2>
          <button
            type="button"
            onClick={() => onTogglePreviewDemo()}
            className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
              connectionState === 'preview'
                ? 'text-sky-400'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Eye className="w-3 h-3" aria-hidden="true" />
            <span>{connectionState === 'preview' ? 'ปิดภาพตัวอย่าง' : 'ลองกดดูตัวอย่าง'}</span>
          </button>
        </div>

        <div className="space-y-2.5">
          <div>
            <label
              htmlFor="cam-base-url"
              className="block text-[11px] text-slate-400 mb-1"
            >
              วางลิงก์ Cloudflare Tunnel ที่ได้มาตรงนี้
            </label>
            <input
              id="cam-base-url"
              type="text"
              value={profile.baseUrl}
              onChange={(e) =>
                onChangeProfile({ ...profile, baseUrl: e.target.value })
              }
              placeholder="https://xxxx.trycloudflare.com"
              className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
            />
            <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-500">
              <span>ใช้ในบ้าน:</span>
              <button
                type="button"
                onClick={() =>
                  onChangeProfile({
                    ...profile,
                    baseUrl: 'http://192.168.1.137',
                    streamUrlOverride: 'http://192.168.1.137:81/stream',
                    useUnifiedProxy: false,
                  })
                }
                className="text-sky-400 hover:underline cursor-pointer"
              >
                ใส่ IP 192.168.1.137
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="cam-token"
              className="block text-[11px] text-slate-400 mb-1"
            >
              รหัส Token (ถ้าตั้งไว้ — ไม่ตั้งให้เว้นว่าง)
            </label>
            <input
              id="cam-token"
              type="password"
              value={profile.accessToken}
              onChange={(e) =>
                onChangeProfile({ ...profile, accessToken: e.target.value })
              }
              placeholder="เว้นว่างได้"
              className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <label className="flex items-center justify-between text-[11px] text-slate-500 cursor-pointer">
            <span>ต่อสายตรงในบ้าน (แยกพอร์ต 81)</span>
            <input
              type="checkbox"
              checked={showSplitStream}
              onChange={(e) => {
                const split = e.target.checked;
                setShowSplitStream(split);
                onChangeProfile({
                  ...profile,
                  useUnifiedProxy: !split,
                });
              }}
              className="accent-sky-500 cursor-pointer"
            />
          </label>

          {showSplitStream && (
            <div>
              <label
                htmlFor="cam-stream-url"
                className="block text-[11px] text-slate-400 mb-1"
              >
                ลิงก์ Stream พอร์ต 81
              </label>
              <input
                id="cam-stream-url"
                type="text"
                value={profile.streamUrlOverride}
                onChange={(e) =>
                  onChangeProfile({
                    ...profile,
                    streamUrlOverride: e.target.value,
                  })
                }
                placeholder="http://192.168.1.137:81/stream"
                className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onConnectAndSync}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-sky-500 px-3 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
        >
          <Plug className="w-4 h-4" aria-hidden="true" />
          <span>เปิดภาพจากกล้อง</span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleStream}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              isStreaming
                ? 'bg-red-600 text-white hover:bg-red-500'
                : 'border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            {isStreaming ? (
              <>
                <Square className="w-3 h-3" aria-hidden="true" />
                <span>หยุดสตรีม</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3" aria-hidden="true" />
                <span>เริ่มสตรีม</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onGetStill}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ถ่ายภาพนิ่ง</span>
          </button>
        </div>
      </div>

      {/* Essential Image Settings */}
      <div className="p-4 space-y-3 border-b border-slate-800">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-slate-200">
            2. ความละเอียด &amp; กลับด้านภาพ
          </h3>
          <button
            type="button"
            onClick={onResetDefaults}
            className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>คืนค่าเดิม</span>
          </button>
        </div>

        <div>
          <label
            htmlFor="resolution-select"
            className="block text-xs text-slate-300 mb-1"
          >
            Resolution (ขนาดภาพ)
          </label>
          <select
            id="resolution-select"
            value={status.framesize}
            onChange={(e) =>
              onUpdateControl('framesize', Number(e.target.value))
            }
            className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            {OV5640_RESOLUTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <SliderControl
          label="Quality (4=ชัดสุด / 63=ลื่นสุด)"
          value={status.quality}
          min={4}
          max={63}
          onChange={(v) => onUpdateControl('quality', v)}
        />

        <ToggleControl
          label="H-Mirror (กลับซ้าย-ขวา)"
          checked={status.hmirror === 1}
          onChange={(c) => onUpdateControl('hmirror', c ? 1 : 0)}
        />
        <ToggleControl
          label="V-Flip (กลับหัวบน-ล่าง)"
          checked={status.vflip === 1}
          onChange={(c) => onUpdateControl('vflip', c ? 1 : 0)}
        />
        <ToggleControl
          label="Night Mode (โหมดกลางคืน)"
          checked={status.aec2 === 1}
          onChange={(c) => onUpdateControl('aec2', c ? 1 : 0)}
        />
      </div>

      {/* Collapsible Color & Exposure Tuning */}
      <div className="p-4 border-b border-slate-800">
        <button
          type="button"
          onClick={() => setShowImageTuning(!showImageTuning)}
          className="flex w-full items-center justify-between text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
            <span>3. ปรับแสง สี ความคมชัด</span>
          </span>
          {showImageTuning ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
        </button>

        {showImageTuning && (
          <div className="mt-3 space-y-3">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label
                  htmlFor="xclk-input"
                  className="block text-xs text-slate-300 mb-1"
                >
                  XCLK MHz
                </label>
                <input
                  id="xclk-input"
                  type="number"
                  min={5}
                  max={24}
                  value={xclkDraft}
                  onChange={(e) => setXclkDraft(Number(e.target.value))}
                  className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => onSetXclk(xclkDraft)}
                className="rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 transition-colors cursor-pointer"
              >
                Set
              </button>
            </div>

            <SliderControl
              label="Brightness (ความสว่าง)"
              value={status.brightness}
              min={-3}
              max={3}
              onChange={(v) => onUpdateControl('brightness', v)}
            />
            <SliderControl
              label="Contrast (ความต่างสี)"
              value={status.contrast}
              min={-3}
              max={3}
              onChange={(v) => onUpdateControl('contrast', v)}
            />
            <SliderControl
              label="Saturation (ความสดสี)"
              value={status.saturation}
              min={-4}
              max={4}
              onChange={(v) => onUpdateControl('saturation', v)}
            />
            <SliderControl
              label="Sharpness (ความคม)"
              value={status.sharpness}
              min={-3}
              max={3}
              onChange={(v) => onUpdateControl('sharpness', v)}
            />
            <SliderControl
              label="De-Noise (ลดนอยส์)"
              value={status.denoise}
              min={0}
              max={8}
              zeroLabel="Auto"
              onChange={(v) => onUpdateControl('denoise', v)}
            />
            <SliderControl
              label="Exposure Level"
              value={status.ae_level}
              min={-5}
              max={5}
              onChange={(v) => onUpdateControl('ae_level', v)}
            />
            <SliderControl
              label="Gainceiling"
              value={status.gainceiling}
              min={0}
              max={511}
              onChange={(v) => onUpdateControl('gainceiling', v)}
            />

            <div>
              <label
                htmlFor="special-effect-select"
                className="block text-xs text-slate-300 mb-1"
              >
                Special Effect (ฟิลเตอร์)
              </label>
              <select
                id="special-effect-select"
                value={status.special_effect}
                onChange={(e) =>
                  onUpdateControl('special_effect', Number(e.target.value))
                }
                className="w-full rounded-md border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                {OV5640_EFFECTS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Sensor Toggles */}
      <div className="p-4 border-b border-slate-800">
        <button
          type="button"
          onClick={() => setShowSensorToggles(!showSensorToggles)}
          className="flex w-full items-center justify-between text-xs font-semibold text-slate-300 hover:text-slate-100 cursor-pointer"
        >
          <span>4. สวิตช์เซนเซอร์กล้องเพิ่มเติม</span>
          {showSensorToggles ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
        </button>

        {showSensorToggles && (
          <div className="mt-3 space-y-1">
            <ToggleControl
              label="AWB Enable"
              checked={status.awb === 1}
              onChange={(c) => onUpdateControl('awb', c ? 1 : 0)}
            />
            <ToggleControl
              label="Advanced AWB"
              checked={status.awb_gain === 1}
              onChange={(c) => onUpdateControl('awb_gain', c ? 1 : 0)}
            />
            <ToggleControl
              label="Manual AWB"
              checked={status.wb_mode === 1}
              onChange={(c) => onUpdateControl('wb_mode', c ? 1 : 0)}
            />
            <ToggleControl
              label="AEC Enable"
              checked={status.aec === 1}
              onChange={(c) => onUpdateControl('aec', c ? 1 : 0)}
            />
            <ToggleControl
              label="AGC"
              checked={status.agc === 1}
              onChange={(c) => onUpdateControl('agc', c ? 1 : 0)}
            />
            <ToggleControl
              label="GMA Enable"
              checked={status.raw_gma === 1}
              onChange={(c) => onUpdateControl('raw_gma', c ? 1 : 0)}
            />
            <ToggleControl
              label="Lens Correction"
              checked={status.lenc === 1}
              onChange={(c) => onUpdateControl('lenc', c ? 1 : 0)}
            />
            <ToggleControl
              label="BPC"
              checked={status.bpc === 1}
              onChange={(c) => onUpdateControl('bpc', c ? 1 : 0)}
            />
            <ToggleControl
              label="WPC"
              checked={status.wpc === 1}
              onChange={(c) => onUpdateControl('wpc', c ? 1 : 0)}
            />
            <ToggleControl
              label="Color Bar"
              checked={status.colorbar === 1}
              onChange={(c) => onUpdateControl('colorbar', c ? 1 : 0)}
            />
          </div>
        )}
      </div>

      {/* Advanced Settings: Register Get/Set */}
      <div className="p-4">
        <button
          type="button"
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="flex w-full items-center justify-between text-xs font-semibold text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          <span>Advanced Settings (Register Get/Set)</span>
          {showAdvanced ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
        </button>

        {showAdvanced && (
          <div className="mt-3 space-y-2.5 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  Reg
                </label>
                <input
                  type="text"
                  value={regAddr}
                  onChange={(e) => setRegAddr(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-[11px] text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  Mask
                </label>
                <input
                  type="text"
                  value={regMask}
                  onChange={(e) => setRegMask(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-[11px] text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  Val
                </label>
                <input
                  type="text"
                  value={regVal}
                  onChange={(e) => setRegVal(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-[#0B0F17] px-2 py-1 font-mono text-[11px] text-slate-100"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={async () => {
                  const res = await onReadRegister(regAddr, regMask);
                  setRegResult(`Read: ${res}`);
                }}
                className="rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Get Reg
              </button>
              <button
                type="button"
                onClick={async () => {
                  const ok = await onWriteRegister(regAddr, regMask, regVal);
                  setRegResult(ok ? 'Write: OK' : 'Write: Failed');
                }}
                className="rounded bg-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-slate-600 cursor-pointer"
              >
                Set Reg
              </button>
            </div>
            {regResult && (
              <p className="font-mono text-[11px] text-sky-400">{regResult}</p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
