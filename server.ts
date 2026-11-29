import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const BRIDGE_TTL_MS = 180_000;
const BRIDGE_RUNTIME_FILE = '/tmp/ov5640_bridge_runtime.json';

interface LiveBridgeState {
  tunnelUrl: string;
  espLocalIp: string;
  stationName: string;
  lastHeartbeatAt: number;
}

interface ClaimedSecretRecord {
  salt: string;
  hash: string;
}

interface PersistedBridgeRuntime {
  liveBridge: LiveBridgeState | null;
  claimedSecret: ClaimedSecretRecord | null;
}

let liveBridgeState: LiveBridgeState | null = null;
let claimedSecretRecord: ClaimedSecretRecord | null = null;

function loadBridgeRuntime(): void {
  try {
    if (!fs.existsSync(BRIDGE_RUNTIME_FILE)) return;
    const raw = fs.readFileSync(BRIDGE_RUNTIME_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedBridgeRuntime>;
    if (
      parsed.liveBridge &&
      typeof parsed.liveBridge.tunnelUrl === 'string' &&
      typeof parsed.liveBridge.lastHeartbeatAt === 'number'
    ) {
      liveBridgeState = {
        tunnelUrl: parsed.liveBridge.tunnelUrl,
        espLocalIp: typeof parsed.liveBridge.espLocalIp === 'string' ? parsed.liveBridge.espLocalIp : '',
        stationName: typeof parsed.liveBridge.stationName === 'string' ? parsed.liveBridge.stationName : '',
        lastHeartbeatAt: parsed.liveBridge.lastHeartbeatAt,
      };
    }
    if (
      parsed.claimedSecret &&
      typeof parsed.claimedSecret.salt === 'string' &&
      typeof parsed.claimedSecret.hash === 'string'
    ) {
      claimedSecretRecord = {
        salt: parsed.claimedSecret.salt,
        hash: parsed.claimedSecret.hash,
      };
    }
  } catch {
    // Ignore corrupted runtime cache
  }
}

function persistBridgeRuntime(): void {
  try {
    const payload: PersistedBridgeRuntime = {
      liveBridge: liveBridgeState,
      claimedSecret: claimedSecretRecord,
    };
    fs.writeFileSync(BRIDGE_RUNTIME_FILE, JSON.stringify(payload), { mode: 0o600 });
  } catch {
    // Ignore ephemeral filesystem errors
  }
}

loadBridgeRuntime();

function getConfiguredEnvSecret(): string {
  return (process.env.BRIDGE_SYNC_SECRET || '').trim();
}

function hashSecretScrypt(secret: string, saltHex: string): Buffer {
  return crypto.scryptSync(secret, saltHex, 64);
}

function verifyBridgeSecret(candidate: string): boolean {
  const cleanCandidate = candidate.trim();
  if (!cleanCandidate) return false;

  const envSecret = getConfiguredEnvSecret();
  if (envSecret) {
    const a = crypto.createHash('sha256').update(cleanCandidate).digest();
    const b = crypto.createHash('sha256').update(envSecret).digest();
    return crypto.timingSafeEqual(a, b);
  }

  if (claimedSecretRecord) {
    const expected = Buffer.from(claimedSecretRecord.hash, 'hex');
    const actual = hashSecretScrypt(cleanCandidate, claimedSecretRecord.salt);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  }

  return false;
}

function isDisallowedTunnelHost(hostname: string): boolean {
  const host = hostname.toLowerCase().trim();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  if (host.includes(':')) return true; // Block raw IPv6 literals
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split('.').map(Number);
    if (parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return true;
    // Block 127.0.0.0/8, 10.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 0.0.0.0/8
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    return true; // Require domain hostname for HTTPS tunnel
  }
  if (!host.includes('.')) return true;
  return false;
}

function validateTunnelUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 300) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (isDisallowedTunnelHost(parsed.hostname)) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function isBridgeAlive(): boolean {
  if (!liveBridgeState) return false;
  return Date.now() - liveBridgeState.lastHeartbeatAt <= BRIDGE_TTL_MS;
}

const CLOUD_CAM_TTL_MS = 35_000;
const ADMIN_EMAIL = 'bobokontiang@gmail.com';
const CAM_CONTROL_BOUNDS: Record<string, [number, number]> = {
  framesize: [0, 21],
  quality: [4, 63],
  brightness: [-3, 3],
  contrast: [-3, 3],
  saturation: [-4, 4],
  sharpness: [-3, 3],
  denoise: [0, 8],
  ae_level: [-5, 5],
  gainceiling: [0, 6],
  special_effect: [0, 6],
  awb: [0, 1],
  awb_gain: [0, 1],
  wb_mode: [0, 4],
  aec: [0, 1],
  aec2: [0, 1],
  agc: [0, 1],
  raw_gma: [0, 1],
  lenc: [0, 1],
  hmirror: [0, 1],
  vflip: [0, 1],
  bpc: [0, 1],
  wpc: [0, 1],
  colorbar: [0, 1],
  xclk: [5, 24],
};

let cloudCamFrame: Buffer | null = null;
let cloudCamFrameAt = 0;
let cloudCamEspIp = '';
let cloudCamStation = '';
let cloudCamFrameCount = 0;
const cloudStreamClients = new Set<Response>();
const pendingCamCommands = new Map<string, number>();
const cloudCameraStatusSnapshot: Record<string, number> = {
  xclk: 20,
  framesize: 8,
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

const verifiedAdminTokenCache = new Map<string, { email: string; expiresAt: number }>();

function getFirebaseWebApiKey(): string {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return '';
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: unknown };
    return typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
  } catch {
    return '';
  }
}

async function verifyAdminBearerToken(authHeader: unknown): Promise<boolean> {
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return false;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) return false;

  const tokenHash = crypto.createHash('sha256').update(idToken).digest('hex');
  const cached = verifiedAdminTokenCache.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.email === ADMIN_EMAIL;
  }

  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) return false;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return false;
    const data = (await res.json()) as {
      users?: Array<{ email?: unknown; emailVerified?: unknown }>;
    };
    const user = Array.isArray(data.users) ? data.users[0] : null;
    const email = typeof user?.email === 'string' ? user.email.toLowerCase().trim() : '';
    const verified = Boolean(user?.emailVerified);
    if (verified && email === ADMIN_EMAIL) {
      verifiedAdminTokenCache.set(tokenHash, {
        email,
        expiresAt: Date.now() + 5 * 60_000,
      });
      if (verifiedAdminTokenCache.size > 100) {
        verifiedAdminTokenCache.clear();
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isCloudCamAlive(): boolean {
  if (!cloudCamFrame || cloudCamFrameAt === 0) return false;
  return Date.now() - cloudCamFrameAt <= CLOUD_CAM_TTL_MS;
}

function writeCloudStreamFrame(res: Response, frame: Buffer): boolean {
  if (res.destroyed || res.writableEnded) return false;
  if (res.writableLength > 512 * 1024) return true;
  const header = Buffer.from(
    `\r\n--ov5640cloud\r\nContent-Type: image/jpeg\r\nContent-Length: ${frame.length}\r\n\r\n`
  );
  try {
    res.write(header);
    res.write(frame);
    return true;
  } catch {
    return false;
  }
}

interface VehicleClusterInput {
  cx: number;
  cy: number;
  w: number;
  h: number;
  count: number;
  dominantClass: string;
}

interface ScanParkingBody {
  frames?: unknown;
  parkingDensity?: unknown;
  angleProfile?: unknown;
  vehicleClusters?: unknown;
  hintMaxSlots?: unknown;
}

interface RawGeminiSlot {
  label?: unknown;
  zoneType?: unknown;
  points?: unknown;
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0.5;
  return Number(Math.max(0.01, Math.min(0.99, val)).toFixed(4));
}

function parseDataUrlImage(dataUrl: string): { mimeType: string; data: string } | null {
  if (typeof dataUrl !== 'string' || dataUrl.length > 3_000_000) {
    return null;
  }
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  return { mimeType, data: match[2] };
}

function sanitizeClusters(input: unknown): VehicleClusterInput[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 40).map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      cx: clamp01(Number(obj.cx)),
      cy: clamp01(Number(obj.cy)),
      w: clamp01(Number(obj.w)),
      h: clamp01(Number(obj.h)),
      count: Math.max(1, Math.min(1000, Math.round(Number(obj.count) || 1))),
      dominantClass:
        typeof obj.dominantClass === 'string' && ['car', 'truck', 'bus', 'motorcycle'].includes(obj.dominantClass)
          ? obj.dominantClass
          : 'car',
    };
  });
}

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'ov5640-parking-studio' });
  });

  app.get('/api/bridge/status', (_req: Request, res: Response) => {
    const online = isBridgeAlive();
    const cloudPushOnline = isCloudCamAlive();
    const envSet = Boolean(getConfiguredEnvSecret());
    const claimedSet = Boolean(claimedSecretRecord);
    const lastHeartbeatAt = liveBridgeState?.lastHeartbeatAt ?? null;
    res.json({
      bridgeOnline: online,
      tunnelUrl: online && liveBridgeState ? liveBridgeState.tunnelUrl : '',
      espLocalIp: liveBridgeState?.espLocalIp || '',
      stationName: liveBridgeState?.stationName || cloudCamStation || '',
      lastHeartbeatAt,
      lastSeenAgoSec:
        lastHeartbeatAt !== null ? Math.max(0, Math.round((Date.now() - lastHeartbeatAt) / 1000)) : null,
      secretConfigured: envSet || claimedSet,
      secretSource: envSet ? 'env' : claimedSet ? 'claimed' : 'none',
      cloudPushOnline,
      cloudLastFrameAgoSec:
        cloudCamFrameAt > 0 ? Math.max(0, Math.round((Date.now() - cloudCamFrameAt) / 1000)) : null,
      cloudEspIp: cloudCamEspIp,
      cloudFrameCount: cloudCamFrameCount,
    });
  });

  app.get('/api/bridge/live-url', (_req: Request, res: Response) => {
    const online = isBridgeAlive();
    const cloudPushOnline = isCloudCamAlive();
    const lastHeartbeatAt = liveBridgeState?.lastHeartbeatAt ?? null;
    res.json({
      online,
      tunnelUrl: online && liveBridgeState ? liveBridgeState.tunnelUrl : '',
      espLocalIp: online && liveBridgeState ? liveBridgeState.espLocalIp : cloudCamEspIp,
      stationName: online && liveBridgeState ? liveBridgeState.stationName : cloudCamStation,
      lastHeartbeatAt,
      lastSeenAgoSec:
        lastHeartbeatAt !== null ? Math.max(0, Math.round((Date.now() - lastHeartbeatAt) / 1000)) : null,
      cloudPushOnline,
      cloudStreamPath: cloudPushOnline ? '/api/cam/stream' : '',
    });
  });

  // Direct ESP32-S3 Cloud Push Endpoints (no laptop/CMD required)
  app.post(
    '/api/cam/frame',
    express.raw({ type: ['image/jpeg', 'application/octet-stream'], limit: '1500kb' }),
    (req: Request, res: Response) => {
      if (!getConfiguredEnvSecret() && !claimedSecretRecord) {
        res.status(503).json({
          error: 'ยังไม่ได้ตั้งค่ารหัสจับคู่บนเซิร์ฟเวอร์ (BRIDGE_SYNC_SECRET)',
        });
        return;
      }

      const headerSecret = req.headers['x-bridge-secret'];
      const providedSecret = typeof headerSecret === 'string' ? headerSecret : '';
      if (!verifyBridgeSecret(providedSecret)) {
        res.status(401).json({ error: 'Bridge Sync Key ไม่ถูกต้อง' });
        return;
      }

      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length < 200 || buf[0] !== 0xff || buf[1] !== 0xd8) {
        res.status(400).json({ error: 'Invalid JPEG payload' });
        return;
      }

      cloudCamFrame = Buffer.from(buf);
      cloudCamFrameAt = Date.now();
      cloudCamFrameCount += 1;

      const rawIp = typeof req.headers['x-camera-ip'] === 'string' ? req.headers['x-camera-ip'].trim() : '';
      if (/^[a-zA-Z0-9.:-]{1,64}$/.test(rawIp)) {
        cloudCamEspIp = rawIp;
      }
      const rawStation =
        typeof req.headers['x-station-name'] === 'string' ? req.headers['x-station-name'].trim() : '';
      if (rawStation) {
        cloudCamStation = rawStation.slice(0, 120);
      }

      for (const client of cloudStreamClients) {
        if (!writeCloudStreamFrame(client, cloudCamFrame)) {
          cloudStreamClients.delete(client);
        }
      }

      const commands = Array.from(pendingCamCommands.entries()).map(([varName, val]) => ({
        var: varName,
        val,
      }));
      pendingCamCommands.clear();

      res.json({
        ok: true,
        frameCount: cloudCamFrameCount,
        commands,
      });
    }
  );

  app.get('/api/cam/stream', (req: Request, res: Response) => {
    res.writeHead(200, {
      'Content-Type': 'multipart/x-mixed-replace; boundary=ov5640cloud',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      Pragma: 'no-cache',
      Connection: 'close',
    });

    cloudStreamClients.add(res);

    if (cloudCamFrame && Date.now() - cloudCamFrameAt < 45_000) {
      writeCloudStreamFrame(res, cloudCamFrame);
    }

    const keepaliveTimer = setInterval(() => {
      if (res.destroyed || res.writableEnded) {
        clearInterval(keepaliveTimer);
        cloudStreamClients.delete(res);
        return;
      }
      if (cloudCamFrame && Date.now() - cloudCamFrameAt >= 8000 && Date.now() - cloudCamFrameAt < 45_000) {
        writeCloudStreamFrame(res, cloudCamFrame);
      }
    }, 10_000);

    req.on('close', () => {
      clearInterval(keepaliveTimer);
      cloudStreamClients.delete(res);
    });
  });

  const handleLatestCloudJpeg = (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');
    if (!cloudCamFrame || Date.now() - cloudCamFrameAt > 45_000) {
      res.status(404).json({ error: 'ยังไม่ได้รับภาพจากบอร์ด ESP32-S3' });
      return;
    }
    res.setHeader('Content-Type', 'image/jpeg');
    res.send(cloudCamFrame);
  };

  app.get('/api/cam/latest.jpg', handleLatestCloudJpeg);
  app.get('/api/cam/capture', handleLatestCloudJpeg);

  app.get('/api/cam/status', (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const online = isCloudCamAlive();
    res.json({
      ...cloudCameraStatusSnapshot,
      online,
      espLocalIp: cloudCamEspIp,
      stationName: cloudCamStation,
      lastFrameAt: cloudCamFrameAt || null,
      lastFrameAgoSec:
        cloudCamFrameAt > 0 ? Math.max(0, Math.round((Date.now() - cloudCamFrameAt) / 1000)) : null,
      frameCount: cloudCamFrameCount,
    });
  });

  app.post('/api/cam/control', async (req: Request, res: Response) => {
    const headerSecret = req.headers['x-bridge-secret'];
    const secretOk =
      typeof headerSecret === 'string' && verifyBridgeSecret(headerSecret);
    const adminOk = secretOk
      ? true
      : await verifyAdminBearerToken(req.headers.authorization);

    if (!adminOk) {
      res.status(401).json({ error: 'กรุณาเข้าสู่ระบบแอดมินก่อนปรับค่ากล้อง' });
      return;
    }

    const body = (req.body || {}) as { var?: unknown; val?: unknown };
    const varName = typeof body.var === 'string' ? body.var.trim() : '';
    const bounds = CAM_CONTROL_BOUNDS[varName];
    if (!bounds) {
      res.status(400).json({ error: 'คำสั่งปรับค่ากล้องไม่ถูกต้อง' });
      return;
    }

    const numVal = Number(body.val);
    if (!Number.isFinite(numVal)) {
      res.status(400).json({ error: 'ค่าที่ส่งมาต้องเป็นตัวเลข' });
      return;
    }
    const clampedVal = Math.max(bounds[0], Math.min(bounds[1], Math.round(numVal)));

    cloudCameraStatusSnapshot[varName] = clampedVal;
    if (pendingCamCommands.size >= 30 && !pendingCamCommands.has(varName)) {
      const oldestKey = pendingCamCommands.keys().next().value;
      if (oldestKey) pendingCamCommands.delete(oldestKey);
    }
    pendingCamCommands.set(varName, clampedVal);

    res.json({ ok: true, var: varName, val: clampedVal });
  });

  app.post('/api/bridge/claim-secret', (req: Request, res: Response) => {
    if (getConfiguredEnvSecret() || claimedSecretRecord) {
      res.status(409).json({
        error: 'ตั้งค่ารหัสจับคู่ Bridge แล้ว (หากต้องการเปลี่ยนให้แก้ค่า BRIDGE_SYNC_SECRET บนเซิร์ฟเวอร์)',
      });
      return;
    }

    const body = (req.body || {}) as { secret?: unknown };
    const candidate = typeof body.secret === 'string' ? body.secret.trim() : '';
    if (candidate.length < 8 || candidate.length > 128) {
      res.status(400).json({
        error: 'รหัสจับคู่ Bridge (Bridge Sync Key) ต้องมีความยาว 8–128 ตัวอักษร',
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashSecretScrypt(candidate, salt).toString('hex');
    claimedSecretRecord = { salt, hash };
    persistBridgeRuntime();

    res.json({ ok: true, secretSource: 'claimed' });
  });

  app.post('/api/bridge/register', (req: Request, res: Response) => {
    if (!getConfiguredEnvSecret() && !claimedSecretRecord) {
      res.status(503).json({
        error: 'ยังไม่ได้ตั้งค่ารหัสจับคู่ Bridge บนเซิร์ฟเวอร์ กรุณาตั้งค่า BRIDGE_SYNC_SECRET หรือกดตั้งรหัสในหน้า Export',
      });
      return;
    }

    const headerSecret = req.headers['x-bridge-secret'];
    const providedSecret = typeof headerSecret === 'string' ? headerSecret : '';
    if (!verifyBridgeSecret(providedSecret)) {
      res.status(401).json({ error: 'Bridge Sync Key ไม่ถูกต้อง' });
      return;
    }

    const body = (req.body || {}) as {
      tunnelUrl?: unknown;
      espLocalIp?: unknown;
      stationName?: unknown;
    };

    const validTunnelUrl = validateTunnelUrl(body.tunnelUrl);
    if (!validTunnelUrl) {
      res.status(400).json({
        error: 'Tunnel URL ไม่ถูกต้อง (ต้องเป็นลิงก์ HTTPS สาธารณะ เช่น https://xxxx.trycloudflare.com)',
      });
      return;
    }

    const rawIp = typeof body.espLocalIp === 'string' ? body.espLocalIp.trim() : '';
    const espLocalIp = /^[a-zA-Z0-9.:-]{1,64}$/.test(rawIp) ? rawIp : '';
    const stationName =
      typeof body.stationName === 'string' ? body.stationName.trim().slice(0, 120) : '';

    liveBridgeState = {
      tunnelUrl: validTunnelUrl,
      espLocalIp,
      stationName,
      lastHeartbeatAt: Date.now(),
    };
    persistBridgeRuntime();

    res.json({
      ok: true,
      tunnelUrl: liveBridgeState.tunnelUrl,
      espLocalIp: liveBridgeState.espLocalIp,
      lastHeartbeatAt: liveBridgeState.lastHeartbeatAt,
    });
  });

  app.post('/api/scan-parking', async (req: Request, res: Response) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(503).json({
          error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์ (Settings > Secrets)',
        });
        return;
      }

      const body = (req.body || {}) as ScanParkingBody;
      const rawFrames = Array.isArray(body.frames) ? body.frames : [];
      if (rawFrames.length === 0 || rawFrames.length > 4) {
        res.status(400).json({ error: 'ต้องส่งภาพตัวอย่าง 1 ถึง 4 เฟรมสำหรับการสแกน' });
        return;
      }

      const parsedImages = rawFrames
        .map((f) => parseDataUrlImage(typeof f === 'string' ? f : ''))
        .filter((img): img is { mimeType: string; data: string } => img !== null);

      if (parsedImages.length === 0) {
        res.status(400).json({ error: 'รูปแบบไฟล์ภาพไม่ถูกต้อง (ต้องเป็น Base64 JPEG/PNG)' });
        return;
      }

      const parkingDensity =
        body.parkingDensity === 'double-parking' ? 'double-parking' : 'normal';
      const angleProfile =
        body.angleProfile === 'top-down' || body.angleProfile === 'eye-level'
          ? body.angleProfile
          : 'angled';
      const clusters = sanitizeClusters(body.vehicleClusters);
      const hintMaxSlots =
        typeof body.hintMaxSlots === 'number' && body.hintMaxSlots >= 1 && body.hintMaxSlots <= 40
          ? Math.round(body.hintMaxSlots)
          : null;

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const densityInstruction =
        parkingDensity === 'double-parking'
          ? 'โหมด "จอดอัด / จอดซ้อนคันได้ (double-parking)": ให้ตรวจหาช่องจอดหลักทั้งหมดก่อน (zoneType="standard") และให้เพิ่มช่องจอดซ้อนคัน/จอดชิดตามแนวหน้าช่องจอดหรือไหล่ทางที่รถสามารถจอดซ้อนได้จริง (zoneType="double", label เช่น "ซ้อน 1", "ซ้อน 2") โดยไม่ทับซ้อนกันเองมั่ว'
          : 'โหมด "จอดปกติ ไม่ซ้อนคัน (normal)": ให้ระบุเฉพาะช่องจอดรถมาตรฐานที่มีเส้นช่องหรือพื้นที่จอดชัดเจนและเว้นทางเดินรถไว้เท่านั้น (zoneType="standard" ทั้งหมด ห้ามสร้างช่องซ้อนคันขวางทางออก)';

      const clusterSummaryText =
        clusters.length > 0
          ? `ผลตรวจจับรถสะสมจาก TensorFlow.js (พิกัดศูนย์กลาง [cx, cy], ขนาด [w, h], จำนวนเฟรมที่พบ, ประเภทรถ):\n${JSON.stringify(clusters)}`
          : 'ยังไม่มีรถเคลื่อนที่ชัดเจนในช่วงสแกน ให้วิเคราะห์จากเส้นตีช่องจอดและรถที่จอดอยู่ในภาพโดยตรง';

      const promptText = `วิเคราะห์ภาพจากกล้อง CCTV/ESP32-S3 เหล่านี้ (ส่งมา ${parsedImages.length} ช่วงเวลาในรอบ ~15 วินาที) ร่วมกับข้อมูลจาก TensorFlow.js เพื่อระบุตำแหน่งช่องจอดรถทั้งหมดในภาพ

ข้อมูลประกอบ:
- มุมกล้องเบื้องต้นที่วัดได้: ${angleProfile}
- เงื่อนไขพื้นที่จอด: ${densityInstruction}
${hintMaxSlots ? `- จำนวนช่องจอดเป้าหมายโดยประมาณ: ไม่เกิน ${hintMaxSlots} ช่อง` : ''}
- ${clusterSummaryText}

กติกาการวางพิกัด (สำคัญมาก):
1. ทุกช่องจอดต้องส่งเป็นรูปสี่เหลี่ยม 4 มุม (points) เรียงตามเข็มนาฬิกา: มุมบนซ้าย, มุมบนขวา, มุมล่างขวา, มุมล่างซ้าย โดยใช้พิกัด Normalized ตั้งแต่ 0.00 ถึง 1.00 (x=ซ้าย->ขวา, y=บน->ล่าง)
2. ให้ดัดรูปสี่เหลี่ยมเอียงตามมุมมอง Perspective ของพื้นถนนจริง (ถ้ากล้องเอียง กรอบช่องจอดต้องเอียงเป็นสี่เหลี่ยมคางหมู/ด้านขนานตามพื้น ไม่ใช่กรอบตรงๆ ทื่อๆ)
3. ครอบคลุมพื้นที่ล้อและพื้นช่องจอดที่รถวางตัวอยู่ (Ground Plane)
4. ตั้งชื่อ label สั้นกระชับ เช่น "A1", "A2", ... (และ "ซ้อน 1", ... ถ้าเป็นช่องจอดซ้อนคัน)
5. สรุปผลการวิเคราะห์เป็นภาษาไทยเข้าใจง่ายสำหรับเจ้าของลานจอดรถในช่อง summaryTh`;

      const imageParts = parsedImages.map((img) => ({
        inlineData: {
          mimeType: img.mimeType,
          data: img.data,
        },
      }));

      const schemaConfig = {
        type: Type.OBJECT,
        properties: {
          detectedAngle: {
            type: Type.STRING,
            description: 'Must be one of: top-down, angled, eye-level',
          },
          summaryTh: {
            type: Type.STRING,
            description: 'Plain Thai summary explaining detected bays and parking layout (under 350 chars)',
          },
          slots: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                zoneType: {
                  type: Type.STRING,
                  description: 'standard or double',
                },
                points: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      x: { type: Type.NUMBER },
                      y: { type: Type.NUMBER },
                    },
                    required: ['x', 'y'],
                  },
                },
              },
              required: ['label', 'zoneType', 'points'],
            },
          },
        },
        required: ['detectedAngle', 'summaryTh', 'slots'],
      };

      const attemptConfigs: { model: string; useThinkingMedium: boolean }[] = [
        { model: 'gemini-4-hydrogen', useThinkingMedium: true },
        { model: 'gemini-4-hydrogen', useThinkingMedium: true },
        { model: 'gemini-3.1-flash-lite', useThinkingMedium: false },
      ];

      let responseText = '';
      let lastError: unknown = null;

      for (let i = 0; i < attemptConfigs.length; i++) {
        const attempt = attemptConfigs[i];
        try {
          const response = await ai.models.generateContent({
            model: attempt.model,
            contents: {
              parts: [...imageParts, { text: promptText }],
            },
            config: {
              systemInstruction:
                'You are an expert computer vision parking space geometry analyzer. Always output valid JSON matching the schema with normalized [0..1] 4-corner polygon coordinates aligned to the ground plane perspective.',
              responseMimeType: 'application/json',
              ...(attempt.useThinkingMedium
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM } }
                : {}),
              responseSchema: schemaConfig,
            },
          });
          responseText = response.text || '{}';
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
          const errStr = err instanceof Error ? err.message : String(err);
          const isTransient =
            errStr.includes('503') ||
            errStr.includes('UNAVAILABLE') ||
            errStr.includes('429') ||
            errStr.includes('high demand') ||
            errStr.includes('RESOURCE_EXHAUSTED');
          if (!isTransient) {
            throw err;
          }
          if (i < attemptConfigs.length - 1) {
            await new Promise((resolve) => setTimeout(resolve, 1000 * (i + 1)));
          }
        }
      }

      if (lastError) {
        throw lastError;
      }

      const rawText = responseText || '{}';
      const parsed = JSON.parse(rawText) as {
        detectedAngle?: unknown;
        summaryTh?: unknown;
        slots?: unknown;
      };

      const detectedAngle =
        parsed.detectedAngle === 'top-down' ||
        parsed.detectedAngle === 'angled' ||
        parsed.detectedAngle === 'eye-level'
          ? parsed.detectedAngle
          : angleProfile;

      const summaryTh =
        typeof parsed.summaryTh === 'string' && parsed.summaryTh.trim()
          ? parsed.summaryTh.trim().slice(0, 500)
          : `AI สแกนพบช่องจอดอัตโนมัติในโหมด${parkingDensity === 'double-parking' ? 'จอดซ้อนคันได้' : 'จอดปกติ'}`;

      const rawSlots = Array.isArray(parsed.slots) ? (parsed.slots as RawGeminiSlot[]) : [];
      const timestampBase = Date.now();

      const sanitizedSlots = rawSlots
        .slice(0, 40)
        .map((slot, idx) => {
          const pts = Array.isArray(slot.points) ? slot.points : [];
          if (pts.length !== 4) return null;
          const cleanPoints = pts.map((pt) => {
            const pObj = (pt && typeof pt === 'object' ? pt : {}) as Record<string, unknown>;
            return {
              x: clamp01(Number(pObj.x)),
              y: clamp01(Number(pObj.y)),
            };
          });

          const zoneType =
            parkingDensity === 'double-parking' && slot.zoneType === 'double'
              ? 'double'
              : 'standard';

          const cleanLabel =
            typeof slot.label === 'string' && slot.label.trim()
              ? slot.label.trim().slice(0, 24)
              : zoneType === 'double'
                ? `ซ้อน ${idx + 1}`
                : `A${idx + 1}`;

          return {
            id: `ai-${timestampBase}-${idx + 1}`,
            label: cleanLabel,
            zoneType,
            points: cleanPoints,
            occupied: false,
            stabilityFrames: 0,
          };
        })
        .filter((s): s is NonNullable<typeof s> => s !== null);

      res.json({
        detectedAngle,
        summaryTh,
        slots: sanitizedSlots,
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการสแกนด้วย Gemini Vision';
      if (rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('high demand')) {
        res.status(503).json({
          error: 'เซิร์ฟเวอร์ Gemini มีผู้ใช้งานหนาแน่นชั่วคราว (503) ระบบลองเปลี่ยนโมเดลสำรองแล้วยังไม่ว่าง กรุณารอ 5–10 วินาทีแล้วกดลองใหม่อีกครั้ง',
        });
        return;
      }
      if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'ใช้งาน Gemini API เกินโควตาชั่วคราว (429) กรุณารอสักครู่แล้วลองใหม่ หรือตรวจสอบโควตาใน Google AI Studio',
        });
        return;
      }
      if (rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('403')) {
        res.status(403).json({
          error: 'GEMINI_API_KEY ไม่ถูกต้องหรือไม่มีสิทธิ์ใช้งาน กรุณาตรวจสอบคีย์ใน Settings > Secrets หรือ Render Environment Variables',
        });
        return;
      }
      res.status(500).json({ error: rawMsg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OV5640 Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
