import {
  CloudUpload,
  Eye,
  Lock,
  LogIn,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { ActiveTab } from '../types/camera';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  isAdmin: boolean;
  userEmail: string | null;
  authLoading: boolean;
  hasUnsavedCloudChanges: boolean;
  isSavingCloud: boolean;
  hasPinConfigured: boolean;
  onSignInAdmin: () => void;
  onSignOut: () => void;
  onSaveOnline: () => void;
  onOpenSecurityAction: () => void;
}

export function TopBar({
  activeTab,
  onSelectTab,
  isAdmin,
  userEmail,
  authLoading,
  hasUnsavedCloudChanges,
  isSavingCloud,
  hasPinConfigured,
  onSignInAdmin,
  onSignOut,
  onSaveOnline,
  onOpenSecurityAction,
}: TopBarProps) {
  const navItems: { id: ActiveTab; label: string; adminOnly?: boolean }[] = [
    { id: 'monitor', label: 'Live Monitor' },
    { id: 'guide', label: 'Step-by-Step Guide', adminOnly: true },
    { id: 'export', label: 'Export & Code', adminOnly: true },
  ];

  const visibleNavItems = isAdmin
    ? navItems
    : navItems.filter((item) => !item.adminOnly);

  return (
    <header className="h-14 shrink-0 border-b border-slate-800 bg-[#0F1522] px-4 sm:px-6 flex items-center justify-between gap-4">
      <a
        href="#monitor"
        onClick={(e) => {
          e.preventDefault();
          onSelectTab('monitor');
        }}
        className="font-display text-base sm:text-lg font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
      >
        OV5640 Remote Studio
      </a>

      <nav
        aria-label="Primary navigation"
        className="flex items-center gap-5 sm:gap-7 overflow-x-auto"
      >
        {visibleNavItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                isActive
                  ? 'text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-sky-500"
                />
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2 shrink-0">
        {isAdmin ? (
          <>
            <button
              type="button"
              disabled={isSavingCloud}
              onClick={onSaveOnline}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                hasUnsavedCloudChanges
                  ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  : 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
              }`}
            >
              <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {isSavingCloud
                  ? 'กำลังบันทึก...'
                  : hasUnsavedCloudChanges
                    ? 'บันทึกขึ้นออนไลน์ *'
                    : 'ซิงค์ออนไลน์แล้ว'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenSecurityAction}
              className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700/80 transition-colors whitespace-nowrap cursor-pointer"
            >
              {hasPinConfigured ? (
                <Lock className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              )}
              <span>{hasPinConfigured ? 'Lock' : 'Web PIN'}</span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              title={userEmail || 'ออกจากระบบแอดมิน'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <span className="hidden sm:inline">แอดมิน · ออก</span>
            </button>
          </>
        ) : (
          <>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 mr-1 whitespace-nowrap">
              <Eye className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              <span>โหมดผู้เยี่ยมชม (อ่านอย่างเดียว)</span>
            </span>

            {userEmail ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <span>ออกจากบัญชี</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={onSignInAdmin}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{authLoading ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบแอดมิน'}</span>
              </button>
            )}
          </>
        )}
      </div>
    </header>
  );
}
