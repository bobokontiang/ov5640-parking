import { useEffect, useRef, useState } from 'react';
import type * as cocoSsdTypes from '@tensorflow-models/coco-ssd';
import {
  AngleAnalysisResult,
  CameraAngleMode,
  DetectedVehicle,
  ParkingSlot,
  VehicleClass,
} from '../types/camera';
import {
  analyzeCameraAngle,
  evaluateParkingOccupancy,
  VEHICLE_CLASSES,
} from '../utils/parkingDetector';

export type ModelStatus = 'idle' | 'loading' | 'ready' | 'error';

interface UseVehicleDetectionOptions {
  enabled: boolean;
  imgRef: React.RefObject<HTMLImageElement | null>;
  slots: ParkingSlot[];
  angleMode: CameraAngleMode;
  sourceVersion: string;
  onSlotsEvaluated: (updatedSlots: ParkingSlot[]) => void;
}

export function useVehicleDetection({
  enabled,
  imgRef,
  slots,
  angleMode,
  sourceVersion,
  onSlotsEvaluated,
}: UseVehicleDetectionOptions) {
  const [modelStatus, setModelStatus] = useState<ModelStatus>('idle');
  const [modelError, setModelError] = useState('');
  const [corsError, setCorsError] = useState('');
  const [vehicles, setVehicles] = useState<DetectedVehicle[]>([]);
  const [inferenceMs, setInferenceMs] = useState(0);
  const [angleAnalysis, setAngleAnalysis] = useState<AngleAnalysisResult>({
    detectedAngle: 'angled',
    strategyName: 'จับฐานล้อช่วงล่าง 42% กันรถคันหน้าบังช่องด้านหลัง',
    reason: 'รอรับภาพจากกล้องเพื่อวิเคราะห์มุมภาพอัตโนมัติ',
    avgAspectRatio: 1.25,
    verticalGradient: 1.0,
  });

  const modelRef = useRef<cocoSsdTypes.ObjectDetection | null>(null);
  const hiddenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const slotsRef = useRef(slots);
  const angleModeRef = useRef(angleMode);
  const onSlotsEvaluatedRef = useRef(onSlotsEvaluated);

  slotsRef.current = slots;
  angleModeRef.current = angleMode;
  onSlotsEvaluatedRef.current = onSlotsEvaluated;

  // Load TensorFlow.js + COCO-SSD once when enabled
  useEffect(() => {
    if (!enabled) return;
    if (modelRef.current) {
      setModelStatus('ready');
      return;
    }

    let cancelled = false;

    async function loadModel() {
      setModelStatus('loading');
      setModelError('');
      try {
        const tf = await import('@tensorflow/tfjs');
        await tf.ready();
        const cocoSsd = await import('@tensorflow-models/coco-ssd');
        const loaded = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
        if (cancelled) return;
        modelRef.current = loaded;
        setModelStatus('ready');
      } catch (err) {
        if (cancelled) return;
        setModelStatus('error');
        setModelError(
          err instanceof Error
            ? err.message
            : 'โหลดโมเดล TensorFlow.js ไม่สำเร็จ'
        );
      }
    }

    loadModel();
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  // Inference loop
  useEffect(() => {
    if (!enabled || modelStatus !== 'ready') {
      if (!enabled) {
        setVehicles([]);
        setCorsError('');
      }
      return;
    }

    let stopped = false;
    let timerId: number | null = null;
    let unavailableTicks = 0;

    if (!hiddenCanvasRef.current) {
      hiddenCanvasRef.current = document.createElement('canvas');
    }

    const runStep = async () => {
      if (stopped || !modelRef.current) return;
      const img = imgRef.current;

      if (
        img &&
        img.naturalWidth > 0 &&
        img.naturalHeight > 0
      ) {
        unavailableTicks = 0;
        const start = performance.now();
        try {
          // Downscale slightly for fast, responsive real-time inference
          const maxW = 640;
          const scale = Math.min(1, maxW / img.naturalWidth);
          const cw = Math.max(1, Math.round(img.naturalWidth * scale));
          const ch = Math.max(1, Math.round(img.naturalHeight * scale));

          const canvas = hiddenCanvasRef.current!;
          if (canvas.width !== cw || canvas.height !== ch) {
            canvas.width = cw;
            canvas.height = ch;
          }

          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(img, 0, 0, cw, ch);
            // Reading 1 pixel forces early CORS taint check before TF tensor allocation
            ctx.getImageData(0, 0, 1, 1);
            setCorsError('');

            const predictions = await modelRef.current.detect(canvas, 20, 0.3);
            if (stopped) return;

            const rawVehicles = predictions
              .filter((p) =>
                VEHICLE_CLASSES.includes(p.class as VehicleClass)
              )
              .map((p) => ({
                className: p.class as VehicleClass,
                score: p.score,
                bbox: [
                  Math.max(0, p.bbox[0] / cw),
                  Math.max(0, p.bbox[1] / ch),
                  Math.min(1, p.bbox[2] / cw),
                  Math.min(1, p.bbox[3] / ch),
                ] as [number, number, number, number],
              }));

            const analysis = analyzeCameraAngle(
              rawVehicles,
              slotsRef.current,
              canvas
            );
            const { updatedSlots, vehicles: evaluatedVehicles } =
              evaluateParkingOccupancy(
                slotsRef.current,
                rawVehicles,
                angleModeRef.current,
                analysis
              );

            setAngleAnalysis(analysis);
            setVehicles(evaluatedVehicles);
            setInferenceMs(Math.round(performance.now() - start));

            // Only notify parent if slot occupancy/stability actually changed
            const currentSlots = slotsRef.current;
            const changed =
              updatedSlots.length === currentSlots.length &&
              updatedSlots.some(
                (s, i) =>
                  s.occupied !== currentSlots[i].occupied ||
                  s.stabilityFrames !== currentSlots[i].stabilityFrames ||
                  s.matchedVehicle !== currentSlots[i].matchedVehicle ||
                  s.matchedVehicleClass !== currentSlots[i].matchedVehicleClass
              );
            if (changed) {
              onSlotsEvaluatedRef.current(updatedSlots);
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (
            msg.toLowerCase().includes('tainted') ||
            msg.toLowerCase().includes('security') ||
            msg.toLowerCase().includes('cross-origin')
          ) {
            setCorsError(
              'สตรีมจากกล้องยังไม่มี CORS Header ทำให้ AI อ่านพิกเซลไม่ได้ — ให้รันผ่าน tunnel_bridge.mjs หรืออัปโหลดไฟล์ app_httpd_remote.h จากหน้า Export'
            );
          }
        }
      } else {
        unavailableTicks += 1;
        if (unavailableTicks >= 10) {
          setVehicles([]);
        }
      }

      if (!stopped) {
        timerId = window.setTimeout(runStep, 320);
      }
    };

    runStep();

    return () => {
      stopped = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [enabled, modelStatus, imgRef, sourceVersion]);

  return {
    modelStatus,
    modelError,
    corsError,
    vehicles,
    angleAnalysis,
    inferenceMs,
  };
}
