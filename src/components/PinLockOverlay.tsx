import React, { useState } from 'react';
import { Lock, KeyRound, X, ShieldCheck } from 'lucide-react';
import { sha256Hex } from '../utils/crypto';

interface PinLockOverlayProps {
  isLocked: boolean;
  storedPinHash: string;
  showSetupModal: boolean;
  onUnlock: () => void;
  onCloseSetupModal: () => void;
  onSavePinHash: (newHash: string, rawPinForExport: string) => void;
  onLockNow: () => void;
}

export function PinLockOverlay({
  isLocked,
  storedPinHash,
  showSetupModal,
  onUnlock,
  onCloseSetupModal,
  onSavePinHash,
  onLockNow,
}: PinLockOverlayProps) {
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState('');

  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [setupError, setSetupError] = useState('');

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const digest = await sha256Hex(unlockInput);
    if (digest === storedPinHash) {
      setUnlockInput('');
      setUnlockError('');
      onUnlock();
    } else {
      setUnlockError('รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPin.trim().length < 4) {
      setSetupError('กรุณาตั้งรหัส PIN อย่างน้อย 4 ตัวอักษรหรือตัวเลข');
      return;
    }
    if (newPin !== confirmPin) {
      setSetupError('รหัส PIN ทั้งสองช่องไม่ตรงกัน');
      return;
    }
    const digest = await sha256Hex(newPin);
    onSavePinHash(digest, newPin.trim());
    setNewPin('');
    setConfirmPin('');
    setSetupError('');
    onCloseSetupModal();
  };

  if (isLocked && storedPinHash) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090F]/95 backdrop-blur-sm p-4">
        <div className="w-full max-w-sm rounded-xl border border-slate-800 bg-[#121826] p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 text-sky-400">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-100">
                Console Locked
              </h2>
              <p className="text-xs text-slate-400">
                กรอกรหัส PIN เพื่อเข้าดูกล้อง OV5640
              </p>
            </div>
          </div>

          <form onSubmit={handleUnlockSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="console-unlock-pin"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                รหัสผ่าน PIN
              </label>
              <input
                id="console-unlock-pin"
                type="password"
                value={unlockInput}
                onChange={(e) => setUnlockInput(e.target.value)}
                placeholder="กรอกรหัส PIN ที่ตั้งไว้"
                autoFocus
                className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>

            {unlockError && (
              <p className="text-xs text-red-400" role="alert">
                {unlockError}
              </p>
            )}

            <button
              type="submit"
              className="w-full rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
            >
              ปลดล็อกหน้าจอ
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!showSetupModal) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#06090F]/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#121826] p-6">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/80 text-sky-400">
              <KeyRound className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-100">
                ตั้งค่ารหัสผ่าน PIN หน้าเว็บ
              </h2>
              <p className="text-xs text-slate-400">
                ใช้ล็อกหน้าจอมอนิเตอร์และฝังในไฟล์ Export HTML (เข้ารหัส SHA-256)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseSetupModal}
            aria-label="ปิดหน้าต่าง"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {storedPinHash && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B0F17] p-3.5">
            <div className="flex items-center gap-2.5 text-xs text-slate-300">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>เปิดใช้งานรหัส PIN อยู่แล้ว</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onCloseSetupModal();
                  onLockNow();
                }}
                className="rounded-md bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
              >
                ล็อกทันที
              </button>
              <button
                type="button"
                onClick={() => {
                  onSavePinHash('', '');
                  onCloseSetupModal();
                }}
                className="rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                ปิดรหัสผ่าน
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSetupSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="new-pin-input"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              {storedPinHash ? 'ตั้งรหัส PIN ใหม่' : 'กำหนดรหัส PIN (ขั้นต่ำ 4 ตัว)'}
            </label>
            <input
              id="new-pin-input"
              type="password"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="เช่น 1984 หรือ mycam2026"
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="confirm-pin-input"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              ยืนยันรหัส PIN อีกครั้ง
            </label>
            <input
              id="confirm-pin-input"
              type="password"
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
              placeholder="กรอกรหัสเดิมอีกครั้ง"
              className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {setupError && (
            <p className="text-xs text-red-400" role="alert">
              {setupError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onCloseSetupModal}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
            >
              บันทึกรหัส PIN
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
