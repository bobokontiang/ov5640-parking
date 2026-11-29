import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  RotateCcw,
} from 'lucide-react';
import {
  CameraAngleProfile,
  DetectedVehicle,
  NormalizedPoint,
  ParkingSlot,
  VehicleClass,
} from '../types/camera';
import { pointInPolygon, VEHICLE_LABELS_TH } from '../utils/parkingDetector';

interface Parking3DMapViewProps {
  slots: ParkingSlot[];
  vehicles: DetectedVehicle[];
  angleProfile: CameraAngleProfile;
}

const CAR_COLORS = [0x38bdf8, 0xe2e8f0, 0x94a3b8, 0xf59e0b, 0x60a5fa, 0xcbd5e1];

function mapNormToWorld(
  pt: NormalizedPoint,
  angleProfile: CameraAngleProfile
): { x: number; z: number } {
  // Perspective compensation so upper rows in angled/eye-level views distribute nicely in 3D depth
  const yAdj =
    angleProfile === 'top-down'
      ? pt.y
      : Math.pow(Math.max(0, Math.min(1, pt.y)), 0.85);
  return {
    x: (pt.x - 0.5) * 18,
    z: (yAdj - 0.5) * 13,
  };
}

function createTextSprite(text: string, bgColor: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(8, 8, 240, 48, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 24px "Plus Jakarta Sans", "Noto Sans Thai", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 33);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.75, 0.44, 1);
  return sprite;
}

/**
 * Builds composite multi-part 3D vehicle models (never single bare primitive boxes)
 */
function createVehicleModel(
  vehicleClass: VehicleClass,
  bodyColorHex: number
): THREE.Group {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: bodyColorHex,
    metalness: 0.55,
    roughness: 0.32,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.1,
    roughness: 0.08,
    clearcoat: 1.0,
    opacity: 0.9,
    transparent: true,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.88,
    metalness: 0.08,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.28,
    metalness: 0.85,
  });

  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfef08a,
    emissiveIntensity: 1.1,
  });

  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.0,
  });

  const addWheel = (x: number, y: number, z: number, radius = 0.22, width = 0.14) => {
    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, width, 16),
      tireMat
    );
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.015, 12),
      rimMat
    );
    rim.rotation.z = Math.PI / 2;

    wheelGroup.add(tire, rim);
    wheelGroup.position.set(x, y, z);
    group.add(wheelGroup);
  };

  if (vehicleClass === 'motorcycle') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 1.18), bodyMat);
    frame.position.set(0, 0.38, 0);
    frame.castShadow = true;

    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.42), bodyMat);
    tank.position.set(0, 0.58, 0.14);
    tank.castShadow = true;

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.48), tireMat);
    seat.position.set(0, 0.54, -0.24);

    const handleBar = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.08), rimMat);
    handleBar.position.set(0, 0.72, 0.38);

    const headlamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.08), headLightMat);
    headlamp.position.set(0, 0.62, 0.54);

    addWheel(0, 0.22, 0.46, 0.22, 0.1);
    addWheel(0, 0.22, -0.46, 0.22, 0.11);
    group.add(frame, tank, seat, handleBar, headlamp);
    return group;
  }

  if (vehicleClass === 'bus') {
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.55, 2.95), bodyMat);
    lower.position.set(0, 0.48, 0);
    lower.castShadow = true;

    const upperWindows = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.5, 2.86), glassMat);
    upperWindows.position.set(0, 0.96, 0);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 2.92), bodyMat);
    roof.position.set(0, 1.24, 0);
    roof.castShadow = true;

    const acPod = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.12, 0.8), rimMat);
    acPod.position.set(0, 1.34, -0.2);

    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.06), headLightMat);
    hlL.position.set(-0.38, 0.4, 1.48);
    const hlR = hlL.clone();
    hlR.position.x = 0.38;

    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.06), tailLightMat);
    tlL.position.set(-0.38, 0.45, -1.48);
    const tlR = tlL.clone();
    tlR.position.x = 0.38;

    addWheel(-0.56, 0.25, 0.95, 0.25, 0.16);
    addWheel(0.56, 0.25, 0.95, 0.25, 0.16);
    addWheel(-0.56, 0.25, -0.95, 0.25, 0.16);
    addWheel(0.56, 0.25, -0.95, 0.25, 0.16);

    group.add(lower, upperWindows, roof, acPod, hlL, hlR, tlL, tlR);
    return group;
  }

  if (vehicleClass === 'truck') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.38, 2.45), bodyMat);
    chassis.position.set(0, 0.42, 0);
    chassis.castShadow = true;

    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.45, 0.96), bodyMat);
    cab.position.set(0, 0.78, 0.32);
    cab.castShadow = true;

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.34, 0.75), glassMat);
    windshield.position.set(0, 0.8, 0.42);

    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.14, 1.08), tireMat);
    bedFloor.position.set(0, 0.58, -0.66);

    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.06), headLightMat);
    hlL.position.set(-0.36, 0.44, 1.23);
    const hlR = hlL.clone();
    hlR.position.x = 0.36;

    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.06), tailLightMat);
    tlL.position.set(-0.38, 0.45, -1.23);
    const tlR = tlL.clone();
    tlR.position.x = 0.38;

    addWheel(-0.54, 0.24, 0.74, 0.24, 0.16);
    addWheel(0.54, 0.24, 0.74, 0.24, 0.16);
    addWheel(-0.54, 0.24, -0.74, 0.24, 0.16);
    addWheel(0.54, 0.24, -0.74, 0.24, 0.16);

    group.add(chassis, cab, windshield, bedFloor, hlL, hlR, tlL, tlR);
    return group;
  }

  // Default: 'car' (sedan/SUV composite)
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.36, 2.15), bodyMat);
  lowerBody.position.set(0, 0.34, 0);
  lowerBody.castShadow = true;

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.36, 1.18), glassMat);
  cabin.position.set(0, 0.66, -0.06);
  cabin.castShadow = true;

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.07, 1.02), bodyMat);
  roofCap.position.set(0, 0.85, -0.08);
  roofCap.castShadow = true;

  const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.06), headLightMat);
  hlL.position.set(-0.34, 0.38, 1.08);
  const hlR = hlL.clone();
  hlR.position.x = 0.34;

  const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.06), tailLightMat);
  tlL.position.set(-0.34, 0.38, -1.08);
  const tlR = tlL.clone();
  tlR.position.x = 0.34;

  addWheel(-0.5, 0.2, 0.65, 0.2, 0.13);
  addWheel(0.5, 0.2, 0.65, 0.2, 0.13);
  addWheel(-0.5, 0.2, -0.65, 0.2, 0.13);
  addWheel(0.5, 0.2, -0.65, 0.2, 0.13);

  group.add(lowerBody, cabin, roofCap, hlL, hlR, tlL, tlR);
  return group;
}

export function Parking3DMapView({
  slots,
  vehicles,
  angleProfile,
}: Parking3DMapViewProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglError, setWebglError] = useState(false);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const dynamicGroupRef = useRef<THREE.Group | null>(null);
  const clickableMeshesRef = useRef<THREE.Object3D[]>([]);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  // One-time WebGL & Three.js initialization
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const gl = renderer.getContext();
    let isSoftwareGl = false;
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const rendererStr = String(
          gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || ''
        );
        isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(rendererStr);
      }
    } catch {
      // Ignore WebGL debug query failure
    }

    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 360);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b12);
    scene.fog = new THREE.Fog(0x070b12, 22, 48);
    sceneRef.current = scene;

    // Studio IBL environment for realistic metallic/glass vehicle materials
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || 640) / (container.clientHeight || 360),
      0.1,
      120
    );
    camera.position.set(0, 12.5, 13.5);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2.1;
    controls.minDistance = 5;
    controls.maxDistance = 32;
    controls.target.set(0, 0, 0);
    controlsRef.current = controls;

    // Studio Lighting
    const hemi = new THREE.HemisphereLight(0x7dd3fc, 0x0f172a, 0.65);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.4);
    dirLight.position.set(8, 16, 10);
    dirLight.castShadow = !isSoftwareGl;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.left = -12;
    dirLight.shadow.camera.right = 12;
    dirLight.shadow.camera.top = 12;
    dirLight.shadow.camera.bottom = -12;
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);

    // Base Asphalt Lot Plane & Reference Grid
    const asphaltGeo = new THREE.PlaneGeometry(24, 18);
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0x0f1623,
      roughness: 0.88,
      metalness: 0.06,
    });
    const asphalt = new THREE.Mesh(asphaltGeo, asphaltMat);
    asphalt.rotation.x = -Math.PI / 2;
    asphalt.receiveShadow = true;
    scene.add(asphalt);

    const grid = new THREE.GridHelper(24, 24, 0x1e293b, 0x162032);
    grid.position.y = 0.006;
    scene.add(grid);

    // Subtle Perimeter Border
    const curbGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(20, 0.08, 14.5));
    const curbMat = new THREE.LineBasicMaterial({ color: 0x334155 });
    const curb = new THREE.LineSegments(curbGeo, curbMat);
    curb.position.y = 0.04;
    scene.add(curb);

    // Dynamic group holding slots + vehicles
    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);
    dynamicGroupRef.current = dynamicGroup;

    // Raycasting on pointer tap (distinguishing click vs orbit drag)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshesRef.current, false);
      if (hits.length > 0 && hits[0].object.userData.slotId) {
        setSelectedSlotId(String(hits[0].object.userData.slotId));
      } else {
        setSelectedSlotId(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      envTarget.dispose();
      pmrem.dispose();
      asphaltGeo.dispose();
      asphaltMat.dispose();
      curbGeo.dispose();
      curbMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild dynamic 3D slots & live vehicles whenever slots/vehicles/selection change
  useEffect(() => {
    const group = dynamicGroupRef.current;
    if (!group) return;

    // Cleanly dispose previous dynamic meshes
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => m.dispose());
        } else if (mat) {
          if ((mat as THREE.SpriteMaterial).map) {
            (mat as THREE.SpriteMaterial).map?.dispose();
          }
          mat.dispose();
        }
      });
    }
    clickableMeshesRef.current = [];

    // 1. Render every parking bay + occupied 3D vehicle
    slots.forEach((slot, idx) => {
      if (slot.points.length < 3) return;
      const worldPts = slot.points.map((p) => mapNormToWorld(p, angleProfile));

      // Shape lies on X-Y plane, rotated -PI/2 around X to sit flat on X-Z ground
      const shape = new THREE.Shape();
      shape.moveTo(worldPts[0].x, -worldPts[0].z);
      for (let i = 1; i < worldPts.length; i++) {
        shape.lineTo(worldPts[i].x, -worldPts[i].z);
      }
      shape.closePath();

      const isSelected = slot.id === selectedSlotId;
      const isDouble = slot.zoneType === 'double';
      const padColor = slot.occupied
        ? 0xef4444
        : isDouble
          ? 0xf59e0b
          : 0x22c55e;

      const padGeo = new THREE.ShapeGeometry(shape);
      const padMat = new THREE.MeshStandardMaterial({
        color: padColor,
        transparent: true,
        opacity: isSelected ? 0.55 : slot.occupied ? 0.34 : 0.24,
        roughness: 0.7,
        side: THREE.DoubleSide,
      });
      const padMesh = new THREE.Mesh(padGeo, padMat);
      padMesh.rotation.x = -Math.PI / 2;
      padMesh.position.y = 0.015;
      padMesh.receiveShadow = true;
      padMesh.userData.slotId = slot.id;
      group.add(padMesh);
      clickableMeshesRef.current.push(padMesh);

      // Glowing Slot Outline
      const linePts = worldPts.map((p) => new THREE.Vector3(p.x, 0.03, p.z));
      linePts.push(new THREE.Vector3(worldPts[0].x, 0.03, worldPts[0].z));
      const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
      const lineMat = new THREE.LineBasicMaterial({
        color: isSelected ? 0xffffff : padColor,
      });
      const border = new THREE.Line(lineGeo, lineMat);
      group.add(border);

      // Compute center & orientation of the slot
      const cx =
        worldPts.reduce((acc, p) => acc + p.x, 0) / worldPts.length;
      const cz =
        worldPts.reduce((acc, p) => acc + p.z, 0) / worldPts.length;

      // Estimate longest axis angle for realistic vehicle parking direction
      let bestLenSq = 0;
      let yaw = 0;
      for (let i = 0; i < worldPts.length; i++) {
        const a = worldPts[i];
        const b = worldPts[(i + 1) % worldPts.length];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const lenSq = dx * dx + dz * dz;
        if (lenSq > bestLenSq) {
          bestLenSq = lenSq;
          yaw = Math.atan2(dx, dz);
        }
      }

      // Compute slot world dimensions to scale car neatly inside bay
      const minWx = Math.min(...worldPts.map((p) => p.x));
      const maxWx = Math.max(...worldPts.map((p) => p.x));
      const minWz = Math.min(...worldPts.map((p) => p.z));
      const maxWz = Math.max(...worldPts.map((p) => p.z));
      const slotSpan = Math.max(1.2, Math.hypot(maxWx - minWx, maxWz - minWz));
      const fitScale = Math.max(0.62, Math.min(1.18, slotSpan / 3.1));

      if (slot.occupied) {
        const vehClass: VehicleClass = slot.matchedVehicleClass || 'car';
        const carModel = createVehicleModel(
          vehClass,
          CAR_COLORS[idx % CAR_COLORS.length]
        );
        carModel.position.set(cx, 0.02, cz);
        carModel.rotation.y = yaw;
        carModel.scale.setScalar(fitScale);
        group.add(carModel);
      }

      // Floating Label Sprite
      const badgeColor = slot.occupied
        ? 'rgba(185, 28, 28, 0.92)'
        : isDouble
          ? 'rgba(180, 83, 9, 0.92)'
          : 'rgba(21, 128, 61, 0.92)';
      const badgeText = slot.occupied
        ? `${slot.label} · ไม่ว่าง`
        : `${slot.label} · ว่าง`;
      const sprite = createTextSprite(badgeText, badgeColor);
      sprite.position.set(cx, slot.occupied ? 1.45 * fitScale : 0.48, cz);
      group.add(sprite);
    });

    // 2. Render vehicles detected OUTSIDE any slot (moving traffic / double-parked outside bays)
    vehicles.forEach((v, idx) => {
      const [fx, fy, fw, fh] = v.footprint;
      const centerPt = { x: fx + fw / 2, y: fy + fh / 2 };
      const insideOccupiedSlot = slots.some(
        (s) => s.occupied && pointInPolygon(centerPt, s.points)
      );
      if (insideOccupiedSlot) return;

      const worldCenter = mapNormToWorld(centerPt, angleProfile);
      const freeVehicle = createVehicleModel(v.className, 0x0ea5e9);
      freeVehicle.position.set(worldCenter.x, 0.02, worldCenter.z);
      freeVehicle.scale.setScalar(0.85);
      freeVehicle.rotation.y = ((idx % 2 === 0 ? 1 : -1) * Math.PI) / 6;
      group.add(freeVehicle);
    });
  }, [slots, vehicles, angleProfile, selectedSlotId]);

  const setCameraPreset = (preset: 'orbit' | 'top' | 'reset') => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    if (preset === 'top') {
      camera.position.set(0, 18.5, 0.01);
      controls.target.set(0, 0, 0);
    } else if (preset === 'orbit') {
      camera.position.set(9.5, 10.5, 11.5);
      controls.target.set(0, 0, 0);
    } else {
      camera.position.set(0, 12.5, 13.5);
      controls.target.set(0, 0, 0);
    }
    controls.update();
  };

  const selectedSlot = slots.find((s) => s.id === selectedSlotId) || null;

  if (webglError) {
    return (
      <div className="w-full h-full min-h-[300px] flex flex-col items-center justify-center bg-[#06090F] p-6 text-center space-y-2">
        <Compass className="w-8 h-8 text-amber-400" aria-hidden="true" />
        <p className="text-sm font-semibold text-slate-200">
          อุปกรณ์นี้ไม่รองรับการแสดงผล 3 มิติ (WebGL)
        </p>
        <p className="text-xs text-slate-400">
          คุณยังสามารถใช้งานมุมมองภาพกล้องสด 2 มิติและตัวนับที่จอดได้ตามปกติ
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full min-h-[300px] bg-[#070B12] overflow-hidden select-none">
      {/* Isolated Three.js WebGL Viewport */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Top-Left Legend Overlay (Solid surface, no backdrop-filter over WebGL) */}
      <div className="absolute top-3 left-3 rounded-lg border border-slate-700/90 bg-[#0F1522]/95 px-3 py-2 text-[11px] text-slate-200 space-y-1 pointer-events-none">
        <div className="font-semibold text-slate-100">
          แผนผังที่จอดรถ 3 มิติ (ลากหมุน · เลื่อนซูมได้)
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-emerald-400">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
            ว่าง ({slots.filter((s) => !s.occupied).length})
          </span>
          <span className="inline-flex items-center gap-1.5 text-red-400">
            <span className="w-2.5 h-2.5 rounded-sm bg-red-500 inline-block" />
            ไม่ว่าง ({slots.filter((s) => s.occupied).length})
          </span>
          <span className="inline-flex items-center gap-1.5 text-sky-400">
            <span className="w-2.5 h-2.5 rounded-sm bg-sky-500 inline-block" />
            รถนอกช่อง ({Math.max(0, vehicles.length - slots.filter((s) => s.occupied).length)})
          </span>
        </div>
      </div>

      {/* Selected Slot Detail Card */}
      {selectedSlot && (
        <div className="absolute top-3 right-3 rounded-lg border border-sky-500/50 bg-[#0F1522]/95 px-3.5 py-2.5 text-xs text-slate-100 max-w-[230px] space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-sky-400">{selectedSlot.label}</span>
            <span
              className={`font-semibold ${
                selectedSlot.occupied ? 'text-red-400' : 'text-emerald-400'
              }`}
            >
              {selectedSlot.occupied ? 'ไม่ว่าง' : 'ว่าง'}
            </span>
          </div>
          <div className="text-[11px] text-slate-300">
            ประเภท:{' '}
            {selectedSlot.zoneType === 'double' ? 'จุดจอดซ้อนคัน' : 'ซองจอดปกติ'}
          </div>
          {selectedSlot.occupied && (
            <div className="text-[11px] text-slate-400">
              รถที่ตรวจพบ:{' '}
              {selectedSlot.matchedVehicle ||
                (selectedSlot.matchedVehicleClass
                  ? VEHICLE_LABELS_TH[selectedSlot.matchedVehicleClass]
                  : 'รถยนต์')}
            </div>
          )}
        </div>
      )}

      {/* Unified Collapsible Bottom Camera Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center">
        <div className="rounded-xl border border-slate-700 bg-[#0F1522]/95 px-2.5 py-1.5 flex items-center gap-1.5 shadow-lg">
          <button
            type="button"
            onClick={() => setDockExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
            title="ย่อ/ขยายแผงควบคุม 3D"
          >
            <Camera className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span>มุมกล้อง 3D</span>
            {dockExpanded ? (
              <ChevronDown className="w-3 h-3" />
            ) : (
              <ChevronUp className="w-3 h-3" />
            )}
          </button>

          {dockExpanded && (
            <>
              <span className="h-4 w-px bg-slate-700" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setCameraPreset('orbit')}
                className="rounded-md px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                มุมเฉียง 3 มิติ
              </button>
              <button
                type="button"
                onClick={() => setCameraPreset('top')}
                className="rounded-md px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                มองจากด้านบน
              </button>
              <button
                type="button"
                onClick={() => setCameraPreset('reset')}
                className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 border border-sky-500/40 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/25 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>รีเซ็ต</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
