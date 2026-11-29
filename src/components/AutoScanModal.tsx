import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Loader2,
  ScanSearch,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CameraAngleProfile,
  DetectedVehicle,
  ParkingDensityMode,
  ParkingSlot,
  VehicleTrackCluster,
} from '../types/camera';

interface AutoScanModalProps {
  isOpen: boolean;
  imgRef: React.RefObject<HTMLImageElement | null>;
  vehicles: DetectedVehicle[];
  detectedAngle: CameraAngleProfile;
  currentDensity: ParkingDensityMode;
  onClose: () => void;
  onApplyScanResult: (result: {
    slots: ParkingSlot[];
    detectedAngle: CameraAngleProfile;
    parkingDensity: ParkingDensityMode;
    summaryTh: string;
  }) => void;
}

type ScanPhase = 'choose' | 'scanning' | 'analyzing' | 'done' | 'error';

const SCAN_DURATION_SEC = 15;

export function AutoScanModal({
  isOpen,
  imgRef,
  vehicles,
  detectedAngle,
  currentDensity,
  onClose,
  onApplyScanResult,
}: AutoScanModalProps) {
  const [phase, setPhase] = useState<ScanPhase>('choose');
  const [density, setDensity] = useState<ParkingDensityMode>(currentDensity);
  const [hintMaxSlots, setHintMaxSlots] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState(SCAN_DURATION_SEC);
  const [capturedFrames, setCapturedFrames] = useState<string[]>([]);
  const [clusterCount, setClusterCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [scanResult, setScanResult] = useState<{
    slots: ParkingSlot[];
    detectedAngle: CameraAngleProfile;
    summaryTh: string;
  } | null>(null);

  const framesRef = useRef<string[]>([]);
  const clustersRef = useRef<VehicleTrackCluster[]>([]);
  const vehiclesRef = useRef<DetectedVehicle[]>(vehicles);
  const detectedAngleRef = useRef<CameraAngleProfile>(detectedAngle);

  vehiclesRef.current = vehicles;
  detectedAngleRef.current = detectedAngle;

  // Reset modal state on open
  useEffect(() => {
    if (isOpen) {
      setPhase('choose');
      setDensity(currentDensity);
      setSecondsLeft(SCAN_DURATION_SEC);
      setCapturedFrames([]);
      setClusterCount(0);
      setErrorMsg('');
      setScanResult(null);
      framesRef.current = [];
      clustersRef.current = [];
    }
  }, [isOpen, currentDensity]);

  const captureCurrentFrameDataUrl = (): string | null => {
    const img = imgRef.current;
    if (!img || !img.complete || img.naturalWidth <= 0) return null;
    try {
      const maxW = 960;
      const scale = Math.min(1, maxW / img.naturalWidth);
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL('image/jpeg', 0.82);
    } catch {
      return null;
    }
  };

  const mergeVehiclesIntoClusters = (currentVehicles: DetectedVehicle[]) => {
    for (const v of currentVehicles) {
      const [bx, by, bw, bh] = v.bbox;
      const cx = bx + bw / 2;
      const cy = by + bh / 2;
      const existing = clustersRef.current.find(
        (c) => Math.hypot(c.cx - cx, c.cy - cy) < 0.065
      );
      if (existing) {
        const nextCount = existing.count + 1;
        existing.cx = (existing.cx * existing.count + cx) / nextCount;
        existing.cy = (existing.cy * existing.count + cy) / nextCount;
        existing.w = (existing.w * existing.count + bw) / nextCount;
        existing.h = (existing.h * existing.count + bh) / nextCount;
        existing.count = nextCount;
      } else if (clustersRef.current.length < 40) {
        clustersRef.current.push({
          cx,
          cy,
          w: bw,
          h: bh,
          count: 1,
          dominantClass: v.className,
        });
      }
    }
    setClusterCount(clustersRef.current.length);
  };

  const runServerVisionAnalysis = async () => {
    setPhase('analyzing');
    setErrorMsg('');

    // Ensure at least one fresh frame if stream wasn't ready on t=0
    if (framesRef.current.length === 0) {
      const fallbackFrame = captureCurrentFrameDataUrl();
      if (fallbackFrame) {
        framesRef.current = [fallbackFrame];
      }
    }

    if (framesRef.current.length === 0) {
      setPhase('error');
      setErrorMsg(
        'ไม่สามารถจับภาพจากกล้องเพื่อสแกนได้ (ตรวจสอบว่าภาพกล้องเปิดอยู่และมี CORS ถูกต้อง)'
      );
      return;
    }

    try {
      const parsedHint = Number(hintMaxSlots);
      const res = await fetch('/api/scan-parking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          frames: framesRef.current.slice(0, 3),
          parkingDensity: density,
          angleProfile: detectedAngleRef.current,
          vehicleClusters: clustersRef.current,
          hintMaxSlots:
            Number.isFinite(parsedHint) && parsedHint >= 1 && parsedHint <= 40
              ? parsedHint
              : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }

      const slots = Array.isArray(data?.slots) ? (data.slots as ParkingSlot[]) : [];
      if (slots.length === 0) {
        throw new Error(
          'AI ไม่พบพื้นที่จอดรถชัดเจนในมุมกล้องนี้ ลองปรับมุมกล้องหรือวาดกรอบด้วยตนเอง'
        );
      }

      setScanResult({
        slots,
        detectedAngle: data.detectedAngle || detectedAngleRef.current,
        summaryTh:
          data.summaryTh ||
          `AI สแกนพบพื้นที่จอดรถทั้งหมด ${slots.length} ช่องเรียบร้อยแล้ว`,
      });
      setPhase('done');
    } catch (err) {
      setPhase('error');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างส่งภาพให้ AI วิเคราะห์'
      );
    }
  };

  // 60-Second Sampling Loop
  useEffect(() => {
    if (!isOpen || phase !== 'scanning') return;

    // Immediate frame + cluster at t=0
    const first = captureCurrentFrameDataUrl();
    if (first) {
      framesRef.current = [first];
      setCapturedFrames([first]);
    }
    mergeVehiclesIntoClusters(vehiclesRef.current);

    let remaining = SCAN_DURATION_SEC;
    setSecondsLeft(remaining);

    const interval = window.setInterval(() => {
      remaining -= 1;
      setSecondsLeft(Math.max(0, remaining));
      mergeVehiclesIntoClusters(vehiclesRef.current);

      // Capture mid-scan & end-of-scan keyframes within 15s window
      if ((remaining === 8 || remaining === 2) && framesRef.current.length < 3) {
        const snap = captureCurrentFrameDataUrl();
        if (snap) {
          framesRef.current = [...framesRef.current, snap];
          setCapturedFrames([...framesRef.current]);
        }
      }

      if (remaining <= 0) {
        window.clearInterval(interval);
        void runServerVisionAnalysis();
      }
    }, 1000);

    return () => window.clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, phase]);

  if (!isOpen) return null;

  const elapsed = SCAN_DURATION_SEC - secondsLeft;
  const progressPct = Math.round((elapsed / SCAN_DURATION_SEC) * 100);

  return (
    <div className="fixed inset-0 z-50 bg-[#05080E]/80 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#121826] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ScanSearch className="w-5 h-5 text-sky-400" aria-hidden="true" />
            <h2 className="font-display text-base font-semibold text-slate-100">
              AI สแกนพื้นที่จอดรถอัตโนมัติ (15 วินาที)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {phase === 'choose' && (
            <>
              <p className="text-xs text-slate-300 leading-relaxed">
                ระบบจะใช้เวลาสแกนภาพจากกล้องไม่เกิน 15 วินาที โดยผสานการจับรถของ{' '}
                <span className="text-sky-400 font-medium">TensorFlow.js</span>{' '}
                เข้ากับการวิเคราะห์มุมมองถนนด้วย{' '}
                <span className="text-sky-400 font-medium">Gemini Vision</span>{' '}
                เพื่อสร้างกรอบช่องจอดให้อัตโนมัติ
              </p>

              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-slate-200">
                  เลือกรูปแบบกติกาการจอดของพื้นที่นี้:
                </div>

                <button
                  type="button"
                  onClick={() => setDensity('normal')}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                    density === 'normal'
                      ? 'border-sky-500 bg-sky-500/10'
                      : 'border-slate-700 bg-[#0B0F17] hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-100">
                      จอดปกติ (ไม่ซ้อนคัน) — แนะนำ
                    </span>
                    {density === 'normal' && (
                      <CheckCircle2 className="w-4 h-4 text-sky-400" />
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400 leading-relaxed">
                    แบ่งเฉพาะซองจอดมาตรฐานและเว้นช่องทางเดินรถ ห้ามจอดซ้อนขวางหน้าคันอื่น
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setDensity('double-parking')}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                    density === 'double-parking'
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-slate-700 bg-[#0B0F17] hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-100">
                      จอดอัด / จอดซ้อนคันได้
                    </span>
                    {density === 'double-parking' && (
                      <CheckCircle2 className="w-4 h-4 text-amber-400" />
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400 leading-relaxed">
                    ตรวจหาซองจอดหลักพร้อมเพิ่มโซนจอดซ้อนคันตามแนวด้านหน้าหรือไหล่ทางที่ใช้งานได้
                  </p>
                </button>
              </div>

              <div>
                <label
                  htmlFor="scan-max-slots"
                  className="block text-[11px] text-slate-400 mb-1"
                >
                  จำนวนช่องจอดโดยประมาณ (ไม่บังคับ — เว้นว่างให้ AI กะเอง)
                </label>
                <input
                  id="scan-max-slots"
                  type="number"
                  min={1}
                  max={40}
                  value={hintMaxSlots}
                  onChange={(e) => setHintMaxSlots(e.target.value)}
                  placeholder="เช่น 6 หรือเว้นว่าง"
                  className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={() => setPhase('scanning')}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>เริ่มสแกนพื้นที่ (15 วินาที)</span>
                </button>
              </div>
            </>
          )}

          {phase === 'scanning' && (
            <div className="space-y-4 py-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-sky-400">
                  กำลังเก็บภาพและเรียนรู้ตำแหน่งรถ...
                </span>
                <span className="font-mono tabular-nums text-base font-bold text-slate-100">
                  {secondsLeft} วินาที
                </span>
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-sky-500 transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                  <div className="text-slate-400 text-[11px]">ภาพตัวอย่างที่เก็บได้</div>
                  <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-100">
                    {capturedFrames.length} / 3 เฟรม
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-3">
                  <div className="text-slate-400 text-[11px]">จุดรถที่ TensorFlow พบ</div>
                  <div className="mt-1 font-mono tabular-nums text-base font-semibold text-emerald-400 flex items-center gap-1.5">
                    <Car className="w-4 h-4" aria-hidden="true" />
                    <span>{clusterCount} จุด</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={elapsed < 2}
                  onClick={() => void runServerVisionAnalysis()}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/25 disabled:opacity-40 cursor-pointer"
                >
                  วิเคราะห์ผลทันที (ข้ามเวลาที่เหลือ)
                </button>
              </div>
            </div>
          )}

          {phase === 'analyzing' && (
            <div className="py-8 flex flex-col items-center text-center space-y-3">
              <Loader2 className="w-8 h-8 text-sky-400 animate-spin" />
              <div className="text-sm font-semibold text-slate-100">
                Gemini Vision กำลังวิเคราะห์มุมกล้องและตีกรอบช่องจอด...
              </div>
              <p className="text-xs text-slate-400 max-w-sm">
                กำลังผสานภาพจากกล้องเข้ากับสถิติจุดจอดรถตลอดช่วงเวลาสแกน โปรดรอสักครู่
              </p>
            </div>
          )}

          {phase === 'error' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-4 flex items-start gap-3 text-xs text-red-200">
                <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold">การสแกนไม่สำเร็จ</div>
                  <p className="leading-relaxed">{errorMsg}</p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  ปิด
                </button>
                <button
                  type="button"
                  onClick={() => setPhase('choose')}
                  className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
                >
                  ลองใหม่อีกครั้ง
                </button>
              </div>
            </div>
          )}

          {phase === 'done' && scanResult && (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 space-y-2">
                <div className="flex items-center gap-2 text-emerald-400 text-sm font-semibold">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>
                    สแกนสำเร็จ! พบพื้นที่จอดรถ {scanResult.slots.length} ช่อง
                  </span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  {scanResult.summaryTh}
                </p>
                <div className="flex flex-wrap gap-3 pt-1 text-[11px] font-mono text-slate-400">
                  <span>มุมกล้อง: {scanResult.detectedAngle}</span>
                  <span>
                    ช่องปกติ:{' '}
                    {scanResult.slots.filter((s) => s.zoneType !== 'double').length}
                  </span>
                  {density === 'double-parking' && (
                    <span className="text-amber-300">
                      ซ้อนคัน:{' '}
                      {scanResult.slots.filter((s) => s.zoneType === 'double').length}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setPhase('choose')}
                  className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  สแกนใหม่
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyScanResult({
                      slots: scanResult.slots,
                      detectedAngle: scanResult.detectedAngle,
                      parkingDensity: density,
                      summaryTh: scanResult.summaryTh,
                    });
                    onClose();
                  }}
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                >
                  วางช่องจอดนี้บนกล้องเลย
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
