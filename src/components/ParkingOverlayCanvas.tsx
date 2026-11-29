import React, { useEffect, useRef, useState } from 'react';
import {
  DetectedVehicle,
  NormalizedPoint,
  ParkingSlot,
} from '../types/camera';
import { VEHICLE_LABELS_TH } from '../utils/parkingDetector';

export type DrawToolMode = 'off' | 'rect' | 'poly';

interface ParkingOverlayCanvasProps {
  imgRef: React.RefObject<HTMLImageElement | null>;
  objectFit: 'contain' | 'cover';
  slots: ParkingSlot[];
  vehicles: DetectedVehicle[];
  drawMode: DrawToolMode;
  readOnly?: boolean;
  showVehicleBoxes: boolean;
  showFootprints: boolean;
  onAddSlot: (points: NormalizedPoint[]) => void;
}

interface ImageRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function computeRenderedImageRect(
  containerW: number,
  containerH: number,
  naturalW: number,
  naturalH: number,
  objectFit: 'contain' | 'cover'
): ImageRect {
  if (!naturalW || !naturalH || !containerW || !containerH) {
    return { x: 0, y: 0, w: containerW, h: containerH };
  }
  const scale =
    objectFit === 'contain'
      ? Math.min(containerW / naturalW, containerH / naturalH)
      : Math.max(containerW / naturalW, containerH / naturalH);
  const w = naturalW * scale;
  const h = naturalH * scale;
  const x = (containerW - w) / 2;
  const y = (containerH - h) / 2;
  return { x, y, w, h };
}

export function ParkingOverlayCanvas({
  imgRef,
  objectFit,
  slots,
  vehicles,
  drawMode,
  readOnly = false,
  showVehicleBoxes,
  showFootprints,
  onAddSlot,
}: ParkingOverlayCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dragStart, setDragStart] = useState<NormalizedPoint | null>(null);
  const [dragCurrent, setDragCurrent] = useState<NormalizedPoint | null>(null);
  const [polyPoints, setPolyPoints] = useState<NormalizedPoint[]>([]);
  const [hoverPoint, setHoverPoint] = useState<NormalizedPoint | null>(null);

  // Reset unfinished shapes when draw mode changes or readOnly locks
  useEffect(() => {
    setDragStart(null);
    setDragCurrent(null);
    setPolyPoints([]);
    setHoverPoint(null);
  }, [drawMode, readOnly]);

  const getNormalizedPoint = (
    e: React.PointerEvent<HTMLCanvasElement>
  ): NormalizedPoint | null => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return null;

    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;

    const imgRect = computeRenderedImageRect(
      rect.width,
      rect.height,
      img.naturalWidth || 1280,
      img.naturalHeight || 720,
      objectFit
    );

    const nx = Math.max(0, Math.min(1, (px - imgRect.x) / imgRect.w));
    const ny = Math.max(0, Math.min(1, (py - imgRect.y) / imgRect.h));
    return { x: nx, y: ny };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (readOnly || drawMode === 'off') return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;

    if (drawMode === 'rect') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragStart(pt);
      setDragCurrent(pt);
    } else if (drawMode === 'poly') {
      const next = [...polyPoints, pt];
      if (next.length === 4) {
        onAddSlot(next);
        setPolyPoints([]);
      } else {
        setPolyPoints(next);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (readOnly || drawMode === 'off') return;
    const pt = getNormalizedPoint(e);
    if (!pt) return;
    if (drawMode === 'rect' && dragStart) {
      setDragCurrent(pt);
    } else if (drawMode === 'poly') {
      setHoverPoint(pt);
    }
  };

  const handlePointerUp = () => {
    if (readOnly) return;
    if (drawMode === 'rect' && dragStart && dragCurrent) {
      const minX = Math.min(dragStart.x, dragCurrent.x);
      const maxX = Math.max(dragStart.x, dragCurrent.x);
      const minY = Math.min(dragStart.y, dragCurrent.y);
      const maxY = Math.max(dragStart.y, dragCurrent.y);

      if (maxX - minX > 0.025 && maxY - minY > 0.025) {
        onAddSlot([
          { x: minX, y: minY },
          { x: maxX, y: minY },
          { x: maxX, y: maxY },
          { x: minX, y: maxY },
        ]);
      }
      setDragStart(null);
      setDragCurrent(null);
    }
  };

  // Render overlay at container resolution
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const draw = () => {
      const cw = parent.clientWidth;
      const ch = parent.clientHeight;
      if (cw === 0 || ch === 0) return;

      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cw, ch);

      const img = imgRef.current;
      const imgRect = computeRenderedImageRect(
        cw,
        ch,
        img?.naturalWidth || 1280,
        img?.naturalHeight || 720,
        objectFit
      );

      const toPx = (pt: NormalizedPoint) => ({
        x: imgRect.x + pt.x * imgRect.w,
        y: imgRect.y + pt.y * imgRect.h,
      });

      // 1. Draw saved parking slots
      for (const slot of slots) {
        if (slot.points.length < 3) continue;
        const pts = slot.points.map(toPx);

        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.closePath();

        const isDouble = slot.zoneType === 'double';
        if (slot.occupied) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
          ctx.strokeStyle = '#EF4444';
        } else if (isDouble) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
          ctx.strokeStyle = '#F59E0B';
        } else {
          ctx.fillStyle = 'rgba(34, 197, 94, 0.18)';
          ctx.strokeStyle = '#22C55E';
        }
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();

        // Slot label badge at top-left vertex
        const anchor = pts[0];
        const statusWord = slot.occupied ? 'ไม่ว่าง' : 'ว่าง';
        const tag = `${slot.label} · ${statusWord}`;
        ctx.font = '600 11px "Plus Jakarta Sans", "Noto Sans Thai", sans-serif';
        const textW = ctx.measureText(tag).width;
        ctx.fillStyle = slot.occupied
          ? '#DC2626'
          : isDouble
            ? '#D97706'
            : '#16A34A';
        ctx.fillRect(anchor.x, Math.max(0, anchor.y - 20), textW + 10, 19);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(tag, anchor.x + 5, Math.max(13, anchor.y - 6));
      }

      // 2. Draw detected vehicles
      if (showVehicleBoxes) {
        for (const v of vehicles) {
          const [bx, by, bw, bh] = v.bbox;
          const x = imgRect.x + bx * imgRect.w;
          const y = imgRect.y + by * imgRect.h;
          const w = bw * imgRect.w;
          const h = bh * imgRect.h;

          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 2;
          ctx.strokeRect(x, y, w, h);

          // Ground-plane footprint indicator
          if (showFootprints) {
            const [fx, fy, fw, fh] = v.footprint;
            ctx.save();
            ctx.setLineDash([4, 3]);
            ctx.strokeStyle = '#F59E0B';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(
              imgRect.x + fx * imgRect.w,
              imgRect.y + fy * imgRect.h,
              fw * imgRect.w,
              fh * imgRect.h
            );
            ctx.restore();
          }

          const label = `${VEHICLE_LABELS_TH[v.className]} ${Math.round(v.score * 100)}%`;
          ctx.font = '600 11px "Plus Jakarta Sans", "Noto Sans Thai", sans-serif';
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(14, 165, 233, 0.92)';
          ctx.fillRect(x, Math.max(0, y - 19), tw + 10, 18);
          ctx.fillStyle = '#03111A';
          ctx.fillText(label, x + 5, Math.max(13, y - 6));
        }
      }

      // 3. Draw active rectangle drag preview
      if (drawMode === 'rect' && dragStart && dragCurrent) {
        const p1 = toPx(dragStart);
        const p2 = toPx(dragCurrent);
        const rx = Math.min(p1.x, p2.x);
        const ry = Math.min(p1.y, p2.y);
        const rw = Math.abs(p2.x - p1.x);
        const rh = Math.abs(p2.y - p1.y);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
      }

      // 4. Draw active 4-point polygon preview
      if (drawMode === 'poly' && polyPoints.length > 0) {
        const pts = polyPoints.map(toPx);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        if (hoverPoint) {
          const hp = toPx(hoverPoint);
          ctx.lineTo(hp.x, hp.y);
        }
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2;
        ctx.stroke();

        for (const p of pts) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = '#F59E0B';
          ctx.fill();
        }
      }

      ctx.restore();
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [
    imgRef,
    objectFit,
    slots,
    vehicles,
    drawMode,
    showVehicleBoxes,
    showFootprints,
    dragStart,
    dragCurrent,
    polyPoints,
    hoverPoint,
  ]);

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className={`absolute inset-0 w-full h-full ${
        readOnly || drawMode === 'off'
          ? 'pointer-events-none'
          : 'pointer-events-auto cursor-crosshair touch-none'
      }`}
    />
  );
}
