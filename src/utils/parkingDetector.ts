import {
  AngleAnalysisResult,
  CameraAngleMode,
  CameraAngleProfile,
  DetectedVehicle,
  NormalizedPoint,
  ParkingSlot,
  VehicleClass,
} from '../types/camera';

export const VEHICLE_CLASSES: VehicleClass[] = [
  'car',
  'truck',
  'bus',
  'motorcycle',
];

export const VEHICLE_LABELS_TH: Record<VehicleClass, string> = {
  car: 'รถยนต์',
  truck: 'รถกระบะ/บรรทุก',
  bus: 'รถตู้/บัส',
  motorcycle: 'มอเตอร์ไซค์',
};

export const ANGLE_PROFILE_INFO: Record<
  CameraAngleProfile,
  { label: string; strategy: string }
> = {
  'top-down': {
    label: 'มุมสูงกดลง (Top-Down)',
    strategy: 'ตรวจพื้นที่ทับซ้อนเต็มกรอบ + จุดกึ่งกลางตัวรถ',
  },
  angled: {
    label: 'มุมเฉียงสูง (Angled CCTV)',
    strategy: 'จับฐานล้อช่วงล่าง 42% กันรถคันหน้าบังช่องด้านหลัง',
  },
  'eye-level': {
    label: 'ระดับสายตา / ด้านข้าง (Eye-Level)',
    strategy: 'จับฐานล้อช่วงล่าง 35% + หน่วงเฟรมกันสั่น 3 จังหวะ',
  },
};

export function pointInPolygon(
  pt: NormalizedPoint,
  polygon: NormalizedPoint[]
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function polygonBounds(points: NormalizedPoint[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Inspects vehicle bounding boxes, slot perspective skew, and optional frame edge distribution
 * to automatically infer the camera mounting angle and pick the best calculation strategy.
 */
export function analyzeCameraAngle(
  rawVehicles: { className: VehicleClass; bbox: [number, number, number, number] }[],
  slots: ParkingSlot[],
  canvas?: HTMLCanvasElement | null
): AngleAnalysisResult {
  // 1. Analyze user-drawn slot geometry (skew & trapezoid taper)
  let slotSkewScore = 0;
  let avgSlotAspect = 1;
  if (slots.length > 0) {
    let aspectSum = 0;
    let taperSum = 0;
    for (const s of slots) {
      if (s.points.length === 4) {
        const sortedByY = [...s.points].sort((a, b) => a.y - b.y);
        const topW = Math.abs(sortedByY[1].x - sortedByY[0].x);
        const botW = Math.abs(sortedByY[3].x - sortedByY[2].x);
        const bounds = polygonBounds(s.points);
        const h = Math.max(0.01, bounds.maxY - bounds.minY);
        const w = Math.max(0.01, bounds.maxX - bounds.minX);
        aspectSum += w / h;
        const taperRatio = Math.min(topW, botW) / Math.max(0.01, Math.max(topW, botW));
        taperSum += 1 - taperRatio;
      }
    }
    avgSlotAspect = aspectSum / slots.length;
    slotSkewScore = taperSum / slots.length;
  }

  // 2. Analyze detected vehicle bounding boxes
  let avgAspect = 1.25;
  let verticalGradient = 1.0;

  if (rawVehicles.length >= 1) {
    avgAspect =
      rawVehicles.reduce((acc, v) => acc + v.bbox[2] / Math.max(0.01, v.bbox[3]), 0) /
      rawVehicles.length;

    if (rawVehicles.length >= 2) {
      const sortedByY = [...rawVehicles].sort(
        (a, b) => a.bbox[1] + a.bbox[3] - (b.bbox[1] + b.bbox[3])
      );
      const topArea = sortedByY[0].bbox[2] * sortedByY[0].bbox[3];
      const botArea =
        sortedByY[sortedByY.length - 1].bbox[2] *
        sortedByY[sortedByY.length - 1].bbox[3];
      verticalGradient = botArea / Math.max(0.002, topArea);
    }
  }

  // 3. Optional lightweight frame luminance contrast (upper sky/horizon vs lower ground)
  let upperBrightDelta = 0;
  if (canvas && canvas.width > 0 && canvas.height > 0) {
    try {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const sampleW = 32;
        const sampleH = 18;
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const stepX = Math.max(1, Math.floor(canvas.width / sampleW));
        const stepY = Math.max(1, Math.floor(canvas.height / sampleH));
        let topLum = 0;
        let topCount = 0;
        let botLum = 0;
        let botCount = 0;
        for (let y = 0; y < canvas.height; y += stepY) {
          for (let x = 0; x < canvas.width; x += stepX) {
            const idx = (y * canvas.width + x) * 4;
            const lum =
              0.299 * imgData.data[idx] +
              0.587 * imgData.data[idx + 1] +
              0.114 * imgData.data[idx + 2];
            if (y < canvas.height * 0.28) {
              topLum += lum;
              topCount++;
            } else if (y > canvas.height * 0.55) {
              botLum += lum;
              botCount++;
            }
          }
        }
        if (topCount > 0 && botCount > 0) {
          upperBrightDelta = topLum / topCount - botLum / botCount;
        }
      }
    } catch {
      // Ignore if canvas cannot be sampled
    }
  }

  // Decision Tree for Camera Perspective
  let detectedAngle: CameraAngleProfile = 'angled';
  let reason =
    'ตรวจพบสัดส่วนภาพแบบกล้องวงจรปิดมุมเฉียง จึงใช้จุดฐานล้อช่วงล่างคำนวณช่องจอด';

  if (
    (rawVehicles.length >= 2 && verticalGradient >= 1.85) ||
    (rawVehicles.length >= 1 && avgAspect >= 1.62 && slotSkewScore > 0.14) ||
    (avgSlotAspect > 1.85 && slotSkewScore > 0.18) ||
    (upperBrightDelta > 42 && avgAspect > 1.35)
  ) {
    detectedAngle = 'eye-level';
    reason =
      'พบความต่างขนาดรถตามระยะลึกหรือขอบภาพแนวนอนสูง (มุมระดับสายตา/ริมถนน) ระบบปรับเป็นโหมดฐานล้อแคบ + หน่วงเฟรมกันสั่น';
  } else if (
    rawVehicles.length >= 2 &&
    verticalGradient < 1.32 &&
    avgAspect < 1.45 &&
    slotSkewScore < 0.12
  ) {
    detectedAngle = 'top-down';
    reason =
      'ขนาดรถด้านบนและด้านล่างภาพใกล้เคียงกันและกรอบช่องจอดสมมาตร (มุมสูงกดลง) ระบบใช้การเทียบพื้นที่ตัวรถเต็มคัน';
  } else if (slots.length > 0 && slotSkewScore < 0.08 && rawVehicles.length === 0 && upperBrightDelta < 25) {
    detectedAngle = 'top-down';
    reason =
      'กรอบช่องจอดค่อนข้างเป็นสี่เหลี่ยมตรงและพื้นผิวภาพสม่ำเสมอ ระบบเลือกคำนวณแบบมุมสูงกดลง';
  } else {
    detectedAngle = 'angled';
    reason =
      'ตรวจพบมุมมองเฉียงมาตรฐานของกล้องวงจรปิด (30°–60°) ระบบใช้ฐานล้อ 42% ด้านล่างเพื่อป้องกันรถคันหน้าบังช่องด้านหลัง';
  }

  return {
    detectedAngle,
    strategyName: ANGLE_PROFILE_INFO[detectedAngle].strategy,
    reason,
    avgAspectRatio: Number(avgAspect.toFixed(2)),
    verticalGradient: Number(verticalGradient.toFixed(2)),
  };
}

/**
 * Computes ground-plane vehicle footprint box [x, y, w, h] based on camera angle profile.
 */
export function computeVehicleFootprint(
  bbox: [number, number, number, number],
  angleProfile: CameraAngleProfile
): [number, number, number, number] {
  const [x, y, w, h] = bbox;
  if (angleProfile === 'top-down') {
    return [x + w * 0.06, y + h * 0.06, w * 0.88, h * 0.88];
  }
  if (angleProfile === 'angled') {
    // Bottom 42% represents tires + chassis base on asphalt
    return [x + w * 0.08, y + h * 0.58, w * 0.84, h * 0.42];
  }
  // eye-level: bottom 35% ground contact
  return [x + w * 0.08, y + h * 0.65, w * 0.84, h * 0.35];
}

/**
 * Evaluates occupancy for each drawn 4-point parking slot using 7x7 grid sampling inside
 * each detected vehicle's ground-plane footprint + 3-frame temporal stability smoothing.
 */
export function evaluateParkingOccupancy(
  slots: ParkingSlot[],
  rawDetections: { className: VehicleClass; score: number; bbox: [number, number, number, number] }[],
  activeMode: CameraAngleMode,
  autoAnalysis: AngleAnalysisResult
): {
  updatedSlots: ParkingSlot[];
  vehicles: DetectedVehicle[];
} {
  const activeProfile: CameraAngleProfile =
    activeMode === 'auto' ? autoAnalysis.detectedAngle : activeMode;

  const minConfidence = activeProfile === 'eye-level' ? 0.35 : 0.42;

  const vehicles: DetectedVehicle[] = rawDetections
    .filter((d) => d.score >= minConfidence)
    .map((d, idx) => ({
      id: `veh-${idx}-${Math.round(d.bbox[0] * 1000)}`,
      className: d.className,
      score: d.score,
      bbox: d.bbox,
      footprint: computeVehicleFootprint(d.bbox, activeProfile),
    }));

  const gridSteps = 7;

  const updatedSlots = slots.map((slot) => {
    let bestHitRatio = 0;
    let bestVehicle: DetectedVehicle | null = null;
    let centerHit = false;

    const bounds = polygonBounds(slot.points);

    for (const v of vehicles) {
      const [fx, fy, fw, fh] = v.footprint;

      // Quick AABB reject
      if (
        fx + fw < bounds.minX ||
        fx > bounds.maxX ||
        fy + fh < bounds.minY ||
        fy > bounds.maxY
      ) {
        continue;
      }

      // Check footprint center inside slot polygon
      const fCenter: NormalizedPoint = {
        x: fx + fw / 2,
        y: fy + fh / 2,
      };
      const isCenterInside = pointInPolygon(fCenter, slot.points);

      // 7x7 grid sampling inside footprint box
      let hits = 0;
      const totalSamples = gridSteps * gridSteps;
      for (let gx = 0; gx < gridSteps; gx++) {
        for (let gy = 0; gy < gridSteps; gy++) {
          const px = fx + ((gx + 0.5) / gridSteps) * fw;
          const py = fy + ((gy + 0.5) / gridSteps) * fh;
          if (pointInPolygon({ x: px, y: py }, slot.points)) {
            hits++;
          }
        }
      }

      // Also check slot-grid coverage (how much of the slot is covered by vehicle footprint)
      let slotHits = 0;
      for (let sx = 0; sx < gridSteps; sx++) {
        for (let sy = 0; sy < gridSteps; sy++) {
          const spx =
            bounds.minX + ((sx + 0.5) / gridSteps) * (bounds.maxX - bounds.minX);
          const spy =
            bounds.minY + ((sy + 0.5) / gridSteps) * (bounds.maxY - bounds.minY);
          if (
            pointInPolygon({ x: spx, y: spy }, slot.points) &&
            spx >= fx &&
            spx <= fx + fw &&
            spy >= fy &&
            spy <= fy + fh
          ) {
            slotHits++;
          }
        }
      }

      const footprintRatio = hits / totalSamples;
      const slotCoverageRatio = slotHits / totalSamples;
      const combinedScore = Math.max(footprintRatio, slotCoverageRatio);

      if (combinedScore > bestHitRatio || isCenterInside) {
        if (combinedScore > bestHitRatio) {
          bestHitRatio = combinedScore;
          bestVehicle = v;
        }
        if (isCenterInside) {
          centerHit = true;
          bestVehicle = v;
        }
      }
    }

    const threshold =
      activeProfile === 'top-down'
        ? 0.26
        : activeProfile === 'angled'
          ? 0.22
          : 0.18;

    const detectedNow =
      bestHitRatio >= threshold || (centerHit && bestHitRatio >= 0.12);

    // Temporal smoothing (0..3) to prevent flickering in eye-level / noisy streams
    let nextStability = slot.stabilityFrames ?? (slot.occupied ? 3 : 0);
    if (detectedNow) {
      nextStability = Math.min(3, nextStability + 1);
    } else {
      nextStability = Math.max(0, nextStability - 1);
    }

    const nextOccupied =
      nextStability >= 2 ? true : nextStability === 0 ? false : slot.occupied;

    return {
      ...slot,
      occupied: nextOccupied,
      stabilityFrames: nextStability,
      matchedVehicle: nextOccupied && bestVehicle ? VEHICLE_LABELS_TH[bestVehicle.className] : undefined,
      matchedVehicleClass: nextOccupied && bestVehicle ? bestVehicle.className : undefined,
      confidence: nextOccupied && bestVehicle ? bestVehicle.score : undefined,
    };
  });

  return { updatedSlots, vehicles };
}

/**
 * Sample pre-drawn parking slots matching the 2 generated parking test images
 * so beginners can test auto-detection immediately with 1 click.
 */
export function getSampleSlotsForScene(
  scene: 'parking_angled' | 'parking_eye_level'
): ParkingSlot[] {
  if (scene === 'parking_angled') {
    return [
      {
        id: 'sample-a1',
        label: 'ช่อง #1',
        points: [
          { x: 0.135, y: 0.34 },
          { x: 0.255, y: 0.34 },
          { x: 0.175, y: 0.59 },
          { x: 0.055, y: 0.59 },
        ],
        occupied: false,
        stabilityFrames: 0,
      },
      {
        id: 'sample-a2',
        label: 'ช่อง #2',
        points: [
          { x: 0.265, y: 0.34 },
          { x: 0.385, y: 0.34 },
          { x: 0.325, y: 0.59 },
          { x: 0.19, y: 0.59 },
        ],
        occupied: false,
        stabilityFrames: 0,
      },
      {
        id: 'sample-a3',
        label: 'ช่อง #3',
        points: [
          { x: 0.395, y: 0.34 },
          { x: 0.505, y: 0.34 },
          { x: 0.505, y: 0.59 },
          { x: 0.34, y: 0.59 },
        ],
        occupied: false,
        stabilityFrames: 0,
      },
      {
        id: 'sample-a4',
        label: 'ช่อง #4',
        points: [
          { x: 0.515, y: 0.34 },
          { x: 0.635, y: 0.34 },
          { x: 0.68, y: 0.59 },
          { x: 0.525, y: 0.59 },
        ],
        occupied: false,
        stabilityFrames: 0,
      },
      {
        id: 'sample-a5',
        label: 'ช่อง #5',
        points: [
          { x: 0.645, y: 0.34 },
          { x: 0.76, y: 0.34 },
          { x: 0.84, y: 0.59 },
          { x: 0.695, y: 0.59 },
        ],
        occupied: false,
        stabilityFrames: 0,
      },
      {
        id: 'sample-a6',
        label: 'ช่อง #6',
        points: [
          { x: 0.77, y: 0.34 },
          { x: 0.885, y: 0.34 },
          { x: 0.965, y: 0.59 },
          { x: 0.855, y: 0.59 },
        ],
        occupied: false,
        stabilityFrames: 0,
      },
    ];
  }

  return [
    {
      id: 'sample-e12',
      label: 'ช่อง 12',
      points: [
        { x: 0.24, y: 0.45 },
        { x: 0.43, y: 0.45 },
        { x: 0.4, y: 0.79 },
        { x: 0.11, y: 0.79 },
      ],
      occupied: false,
      stabilityFrames: 0,
    },
    {
      id: 'sample-e13',
      label: 'ช่อง 13',
      points: [
        { x: 0.44, y: 0.42 },
        { x: 0.62, y: 0.37 },
        { x: 0.64, y: 0.64 },
        { x: 0.41, y: 0.69 },
      ],
      occupied: false,
      stabilityFrames: 0,
    },
    {
      id: 'sample-e14',
      label: 'ช่อง 14',
      points: [
        { x: 0.59, y: 0.33 },
        { x: 0.73, y: 0.31 },
        { x: 0.8, y: 0.51 },
        { x: 0.64, y: 0.56 },
      ],
      occupied: false,
      stabilityFrames: 0,
    },
    {
      id: 'sample-e15',
      label: 'ช่อง 15',
      points: [
        { x: 0.71, y: 0.29 },
        { x: 0.83, y: 0.28 },
        { x: 0.91, y: 0.43 },
        { x: 0.8, y: 0.47 },
      ],
      occupied: false,
      stabilityFrames: 0,
    },
  ];
}
