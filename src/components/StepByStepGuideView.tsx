import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileCode2,
  MousePointerClick,
  Server,
  Wifi,
} from 'lucide-react';

interface StepByStepGuideViewProps {
  completedIds: string[];
  onToggleStep: (stepId: string) => void;
  onGoToExport: () => void;
}

interface ClickStep {
  id: string;
  actionTitle: string;
  whereToClick: string[];
  note?: string;
  command?: string;
  commandLabel?: string;
}

interface WizardPhase {
  stepNum: number;
  shortTitle: string;
  title: string;
  goal: string;
  items: ClickStep[];
}

const WIZARD_PHASES: WizardPhase[] = [
  {
    stepNum: 1,
    shortTitle: '1. บอร์ดย้าย Wi-Fi ด้วยมือถือ',
    title: 'ขั้นตอนที่ 1: ทำให้บอร์ด ESP32-S3 เปลี่ยน Wi-Fi ได้ตลอด (ไม่ต้องแก้โค้ด)',
    goal: 'แฟลชโค้ดรุ่นใหม่ที่มี WiFiManager ลงบอร์ดเพียงครั้งเดียว เวลาย้ายไปโรงเรียน (PSUWIT WIFI) หรือใช้ Hotspot มือถือ ก็เลือก Wi-Fi ใหม่จากมือถือได้เลยภายใน 15 วินาที',
    items: [
      {
        id: 'w1-1',
        actionTitle: 'ลงไลบรารี WiFiManager และอัปโหลดโค้ดรุ่นใหม่ (ทำครั้งเดียว)',
        whereToClick: [
          '1. เปิด Arduino IDE -> กดไอคอนรูปหนังสือ (Library Manager) ด้านซ้าย -> ค้นหาคำว่า "WiFiManager" ของผู้เขียน tzapu แล้วกด Install',
          '2. กดไปที่แท็บ "Export & Code" ในหน้าเว็บนี้ แล้วโหลดไฟล์ esp32s3_ov5640_remote.ino กับ app_httpd_remote.h มาวางในโฟลเดอร์เดียวกัน',
          '3. เปิดไฟล์ .ino แล้วกด Upload ลงบอร์ด ESP32-S3 (เช็ก Tools -> PSRAM: OPI PSRAM ให้เรียบร้อย)',
        ],
        note: 'หลังอัปโหลดรอบนี้ คุณไม่จำเป็นต้องเปิด Arduino IDE แก้ชื่อ Wi-Fi อีกเลย ไม่ว่าจะย้ายไปบ้าน โรงเรียน หรือหอพัก!',
      },
      {
        id: 'w1-2',
        actionTitle: 'วิธีกดเลือก Wi-Fi ใหม่ผ่านมือถือเวลาย้ายสถานที่ (เช่น PSUWIT WIFI)',
        whereToClick: [
          '1. เมื่อเสียบไฟบอร์ดในสถานที่ใหม่ (หรือกดปุ่ม BOOT บนบอร์ดค้างไว้ 3 วินาทีเพื่อล้างค่า Wi-Fi เดิม) บอร์ดจะปล่อยสัญญาณ Wi-Fi ชื่อ "OV5640-Setup" รหัส 12345678',
          '2. ใช้มือถือเชื่อมต่อ Wi-Fi ชื่อ OV5640-Setup -> หน้าเว็บตั้งค่าจะเด้งขึ้นมาเอง (หรือเปิดเว็บไปที่ http://192.168.4.1)',
          '3. กด "Configure WiFi" -> เลือกชื่อ Wi-Fi 2.4GHz ที่ต้องการ (เช่น PSUWIT WIFI หรือ Hotspot มือถือ) -> ใส่รหัสผ่าน -> กด Save',
        ],
        note: 'ข้อควรรู้สำหรับ PSUWIT WIFI / Wi-Fi โรงเรียน: หากเครือข่ายโรงเรียนมีหน้าจอ Login ผ่านเว็บ (Captive Portal) หรือบล็อกเครื่องในวงเดียวกัน ไม่ให้คอมคุยกับ ESP32 ได้ ให้เปิด "Hotspot มือถือ 2.4GHz" แล้วเชื่อมทั้งบอร์ดและคอมเข้า Hotspot แทน ใช้ได้ทันที 100%!',
      },
    ],
  },
  {
    stepNum: 2,
    shortTitle: '2. ไม่ต้องเปิดคอม (ส่งภาพตรง)',
    title: 'ขั้นตอนที่ 2: ให้ ESP32-S3 ส่งภาพตรงเข้าเว็บ (ไม่ต้องเปิดคอม / ไม่ต้องเปิด CMD)',
    goal: 'เพียงกรอกลิงก์เว็บหลัก + รหัสจับคู่ (BRIDGE_SYNC_SECRET) + ชื่อ Wi-Fi ในแท็บ Export & Code แล้วแฟลชลงบอร์ดครั้งเดียว หลังจากนั้นเสียบแค่พาวเวอร์แบงก์ ภาพก็จะเข้าเว็บอัตโนมัติ (ใช้ได้ทั้งที่บ้านและ PSUWIT WIFI)',
    items: [
      {
        id: 'w2-1',
        actionTitle: 'กรอก Web Service URL + รหัสจับคู่ + Wi-Fi แล้วโหลดโค้ดไปแฟลช',
        whereToClick: [
          '1. ไปที่แท็บ "Export & Code" ด้านบน -> เลือก "วิธีที่ 1: บอร์ดส่งภาพเข้าเว็บตรง (แนะนำ)"',
          '2. ช่องที่ 1: ใส่ลิงก์เว็บ Render ของคุณ (เช่น https://ชื่อเว็บของคุณ.onrender.com)',
          '3. ช่องที่ 2: ตั้งรหัสจับคู่ 8 ตัวขึ้นไปให้ตรงกับ BRIDGE_SYNC_SECRET บน Render',
          '4. ช่องที่ 3 และ 4: ใส่ชื่อ Wi-Fi บ้าน และ Wi-Fi โรงเรียน (PSUWIT WIFI เว้นช่องรหัสว่างไว้)',
          '5. กดปุ่มสีเขียว "ดาวน์โหลดโค้ดบอร์ดส่งตรงเข้าเว็บ (.ino + .h)" แล้วอัปโหลดลง ESP32-S3 ใน Arduino IDE',
        ],
        note: 'หลังอัปโหลดรอบนี้ ถอดสายจากคอมแล้วเสียบหัวชาร์จหรือพาวเวอร์แบงก์ได้เลย ไม่ต้องเปิดโปรแกรมหรือหน้าจอดำ CMD บนคอมอีกต่อไปครับ!',
      },
      {
        id: 'w2-2',
        actionTitle: '(ทางเลือกเสริม) กรณีอยากได้ภาพวิดีโอลื่น 25fps ผ่านคอม',
        whereToClick: [
          '1. หากวันไหนอยากเปิดสตรีมลื่น 25fps ค่อยสลับไปเลือก "วิธีที่ 2: สตรีมภาพลื่นผ่านคอม" ในแท็บ Export & Code',
          '2. ลง Node.js + รันคำสั่งติดตั้ง cloudflared ด้านล่าง แล้วดับเบิลคลิกไฟล์ start_tunnel.bat บนคอมค้างไว้',
        ],
        command: 'winget install --id Cloudflare.cloudflared',
        commandLabel: 'คำสั่งติดตั้ง cloudflared บน Windows (ใช้เฉพาะวิธีที่ 2)',
        note: 'สำหรับการใช้งานทั่วไป (วิธีที่ 1) ไม่ต้องติดตั้ง Node.js หรือ cloudflared บนคอมเลยครับ',
      },
    ],
  },
  {
    stepNum: 3,
    shortTitle: '3. ลง Render Web Service',
    title: 'ขั้นตอนที่ 3: นำโปรเจกต์ขึ้น Render Web Service (ไม่ใช่ Static Site แล้ว)',
    goal: 'เพราะตอนนี้เว็บเรามีทั้ง Gemini AI สแกนพื้นที่ 15 วินาที และ API รับลิงก์กล้องอัตโนมัติจากตัว Bridge จึงต้องเลือกแบบ Web Service บน Render.com (ฟรี 100%)',
    items: [
      {
        id: 'w3-1',
        actionTitle: 'อัปโหลดซอร์สโค้ดทั้งหมดขึ้น GitHub (รวมไฟล์ render.yaml)',
        whereToClick: [
          '1. นำโค้ดโปรเจกต์ทั้งหมด (หรือกด Export/Download โปรเจกต์ พร้อมไฟล์ render.yaml จากหน้า Export) อัปโหลดขึ้น GitHub Repository ของคุณ',
          '2. ตรวจสอบว่าใน Repository มีไฟล์ server.ts, package.json และ render.yaml อยู่ในโฟลเดอร์หลักครบถ้วน',
        ],
      },
      {
        id: 'w3-2',
        actionTitle: 'สร้าง Web Service ฟรีบน Render.com และตั้ง Environment Variables',
        whereToClick: [
          '1. เข้า render.com -> กดปุ่ม "+ New" มุมขวาบน -> เลือก "Web Service" (เปลี่ยนจาก Static Site มาใช้ตัวนี้)',
          '2. เชื่อมต่อ Repository GitHub ของคุณแล้วตั้งค่าตามนี้:',
          '   • Runtime: Node (แพ็กเกจ Free $0/month)',
          '   • Build Command: npm install --include=dev --legacy-peer-deps && npm run build',
          '   • Start Command: npm start',
          '3. เลื่อนลงที่หัวข้อ "Environment Variables" แล้วเพิ่ม 3 ค่านี้:',
          '   • NODE_ENV = production',
          '   • GEMINI_API_KEY = (คีย์ Gemini API จาก Google AI Studio)',
          '   • BRIDGE_SYNC_SECRET = (รหัสจับคู่เดียวกับที่คุณตั้งในขั้นตอนที่ 2)',
          '4. กด "Deploy Web Service" และรอประมาณ 2 นาทีจนขึ้นสถานะ Live สีเขียว',
        ],
        note: 'ข้อสังเกตแผนฟรี Render Web Service: ถ้าไม่มีคนเปิดเว็บนาน 15 นาที เครื่องจะพักตัวเอง (Sleep) และตอนมีคนเปิดเว็บใหม่ครั้งแรกจะรอตื่นราว 30-50 วินาที ซึ่งตัว Bridge จะยิงลิงก์ซ้ำให้อัตโนมัติทุก 30 วินาทีอยู่แล้วครับ',
      },
    ],
  },
  {
    stepNum: 4,
    shortTitle: '4. ผู้ชมเปิดเว็บดูได้เลย',
    title: 'ขั้นตอนที่ 4: ทดสอบเปิดเว็บจากมือถือเครื่องอื่น (ไม่ต้องกรอก URL ใดๆ!)',
    goal: 'ผู้เยี่ยมชมเพียงเปิดลิงก์เว็บ Render ของคุณ ก็จะเห็นภาพสดจากกล้อง + AI นับช่องว่างทันทีโดยไม่ต้องล็อกอินและไม่ต้องกรอก URL Cloudflare',
    items: [
      {
        id: 'w4-1',
        actionTitle: 'ตั้งค่าผังช่องจอด 1 ครั้ง (สำหรับแอดมิน) แล้วบันทึกขึ้นออนไลน์',
        whereToClick: [
          '1. เปิดเว็บ Render ของคุณด้วยบัญชีแอดมิน (Sign in with Google)',
          '2. เมื่อตัว Bridge เปิดอยู่ ภาพกล้องปัจจุบันจะเด้งขึ้นมาเองอัตโนมัติ',
          '3. กดปุ่ม "AI สแกนพื้นที่ (15 วิ)" หรือวาดกรอบช่องจอดบนภาพให้เรียบร้อย แล้วกดปุ่มสีเขียว "บันทึกขึ้นออนไลน์"',
        ],
      },
      {
        id: 'w4-2',
        actionTitle: 'เปิดดูจากเครื่องผู้เยี่ยมชม (Visitor Mode)',
        whereToClick: [
          '1. หยิบมือถือเครื่องอื่น (ไม่ต้องล็อกอินแอดมิน) เปิดลิงก์ https://ชื่อเว็บของคุณ.onrender.com',
          '2. หน้าเว็บจะดึงลิงก์กล้องล่าสุดจาก Bridge คู่กับกรอบช่องจอดจากออนไลน์มาแสดงทันที!',
          '3. ผู้เยี่ยมชมสามารถดูภาพสดและสรุปจำนวนช่องว่างแบบเรียลไทม์ได้ตลอดเวลา โดยไม่สามารถกดแก้ไขค่าของแอดมินได้',
        ],
      },
    ],
  },
];

export function StepByStepGuideView({
  completedIds,
  onToggleStep,
  onGoToExport,
}: StepByStepGuideViewProps) {
  const [activePhase, setActivePhase] = useState(1);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [showArduinoExtra, setShowArduinoExtra] = useState(false);

  const currentPhase =
    WIZARD_PHASES.find((p) => p.stepNum === activePhase) || WIZARD_PHASES[0];

  const handleCopy = (cmd: string) => {
    navigator.clipboard.writeText(cmd).then(() => {
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 1800);
    });
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Friendly Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold text-slate-100">
            คู่มือ Render Web Service &amp; ย้าย Wi-Fi ไปโรงเรียน (PSUWIT WIFI)
          </h1>
          <p className="text-sm text-slate-400">
            สรุปทุกขั้นตอนให้ย้ายสถานที่ใช้งานได้คล่องตัว และให้ผู้เยี่ยมชมเปิดเว็บเห็นภาพกล้องปัจจุบันทันทีโดยไม่ต้องกรอก URL
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToExport}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 transition-colors shrink-0 cursor-pointer"
        >
          <FileCode2 className="w-4 h-4" aria-hidden="true" />
          <span>ไปหน้าดาวน์โหลดไฟล์</span>
        </button>
      </div>

      {/* Direct Answers Summary Banner */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-4 space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-sky-300">
            <Server className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>ทำไมต้องเปลี่ยนเป็น Render Web Service?</span>
          </div>
          <p className="text-slate-300 leading-relaxed">
            เวอร์ชันใหม่มีระบบ AI สแกนพื้นที่ 15 วิ (Gemini Vision) และ API รับลิงก์กล้องอัตโนมัติ จึงต้องรันเป็น{' '}
            <span className="text-white font-semibold">Web Service (ฟรี)</span> แทน Static Site เดิมครับ
          </p>
        </div>

        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-emerald-300">
            <Wifi className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>ย้ายไป PSUWIT WIFI ต้องเปิดคอมไหม?</span>
          </div>
          <p className="text-slate-300 leading-relaxed">
            ไม่ต้องเปิดคอม! เพียงใช้โค้ดโหมดส่งภาพตรง (.ino + .h) บอร์ดจะต่อ{' '}
            <span className="font-mono text-white">PSUWIT WIFI</span> หรือเลือกผ่าน{' '}
            <span className="font-mono text-white">OV5640-Setup</span> แล้วยิงภาพขึ้นเว็บเองทันที
          </p>
        </div>
      </div>

      {/* Big Clickable 4-Step Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {WIZARD_PHASES.map((phase) => {
          const isCurrent = phase.stepNum === activePhase;
          const allDone = phase.items.every((item) =>
            completedIds.includes(item.id)
          );
          return (
            <button
              key={phase.stepNum}
              type="button"
              onClick={() => setActivePhase(phase.stepNum)}
              className={`rounded-xl border px-3.5 py-3 text-left transition-colors cursor-pointer ${
                isCurrent
                  ? 'border-sky-500 bg-sky-500/10 text-slate-100'
                  : 'border-slate-800 bg-[#121826] text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span
                  className={`font-mono text-xs font-semibold ${
                    isCurrent ? 'text-sky-400' : 'text-slate-500'
                  }`}
                >
                  Step {phase.stepNum}
                </span>
                {allDone && (
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                )}
              </div>
              <div className="text-xs font-semibold truncate">
                {phase.shortTitle}
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Phase Content Card */}
      <section className="rounded-xl border border-slate-800 bg-[#121826] overflow-hidden">
        <div className="border-b border-slate-800 px-5 py-4 space-y-1.5">
          <h2 className="font-display text-lg font-semibold text-slate-100">
            {currentPhase.title}
          </h2>
          <p className="text-xs sm:text-sm text-sky-300/90 leading-relaxed">
            {currentPhase.goal}
          </p>
        </div>

        <div className="divide-y divide-slate-800">
          {currentPhase.items.map((item) => {
            const done = completedIds.includes(item.id);
            return (
              <div key={item.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <MousePointerClick
                      className="w-5 h-5 text-sky-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <h3 className="text-sm sm:text-base font-semibold text-slate-100">
                      {item.actionTitle}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleStep(item.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                      done
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'border border-slate-700 bg-[#0B0F17] text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {done ? 'ทำข้อนี้แล้ว' : 'ติ๊กว่าทำแล้ว'}
                  </button>
                </div>

                {/* Click-by-click list */}
                <div className="rounded-lg border border-slate-800 bg-[#0B0F17] p-4 space-y-2">
                  {item.whereToClick.map((line, i) => (
                    <p
                      key={i}
                      className="text-xs sm:text-sm text-slate-200 leading-relaxed"
                    >
                      {line}
                    </p>
                  ))}
                </div>

                {item.command && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-slate-400">
                      {item.commandLabel}
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-sky-500/30 bg-[#0B0F17] px-3.5 py-2.5">
                      <code className="font-mono text-xs text-sky-300 overflow-x-auto">
                        {item.command}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(item.command!)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 shrink-0 cursor-pointer"
                      >
                        {copiedCmd === item.command ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>คัดลอกแล้ว</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy คำสั่ง</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {item.note && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/25 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{item.note}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Wizard Footer Navigation */}
        <div className="border-t border-slate-800 bg-[#0F1522] px-5 py-4 flex items-center justify-between gap-4">
          <button
            type="button"
            disabled={activePhase === 1}
            onClick={() => setActivePhase((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>ย้อนกลับ</span>
          </button>

          {activePhase < 4 ? (
            <button
              type="button"
              onClick={() => setActivePhase((p) => Math.min(4, p + 1))}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
            >
              <span>ไปขั้นตอนที่ {activePhase + 1}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoToExport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              <span>เสร็จแล้ว ไปหน้าดาวน์โหลดไฟล์เลย!</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* Arduino IDE Tools Settings */}
      <section className="rounded-xl border border-slate-800 bg-[#121826] p-5 space-y-3">
        <button
          type="button"
          onClick={() => setShowArduinoExtra(!showArduinoExtra)}
          className="flex w-full items-center justify-between text-left cursor-pointer"
        >
          <div>
            <h3 className="text-sm font-semibold text-slate-200">
              ค่าตั้งใน Arduino IDE สำหรับ ESP32-S3 N16R8 (เปิดดูตอนแฟลชโค้ด WiFiManager)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              กดเปิดดูรายการเมนู Tools ที่ต้องเลือกให้ตรงกันเพื่อไม่ให้กล้อง OV5640 Error
            </p>
          </div>
          <span className="text-xs font-medium text-sky-400 shrink-0 ml-4">
            {showArduinoExtra ? 'ซ่อน' : 'กดดูวิธีตั้งค่า'}
          </span>
        </button>

        {showArduinoExtra && (
          <div className="pt-3 border-t border-slate-800 text-xs text-slate-300 space-y-2">
            <p>
              ในโปรแกรม Arduino IDE ให้ติดตั้งไลบรารี{' '}
              <span className="font-mono text-sky-400">WiFiManager by tzapu</span>{' '}
              แล้วกดเมนู <span className="font-mono text-sky-400">Tools</span> เลือกให้ตรงตามนี้:
            </p>
            <ul className="space-y-1.5 pl-4 list-disc">
              <li><span className="text-slate-100 font-medium">Board:</span> ESP32S3 Dev Module</li>
              <li><span className="text-slate-100 font-medium">USB CDC On Boot:</span> Enabled</li>
              <li><span className="text-slate-100 font-medium">Flash Size:</span> 16MB (128Mb)</li>
              <li><span className="text-slate-100 font-medium">Partition Scheme:</span> 16M Flash (3MB APP/9.9MB FATFS) หรือ Huge APP</li>
              <li><span className="text-slate-100 font-medium">PSRAM:</span> <span className="text-amber-300 font-semibold">OPI PSRAM</span> (ห้ามลืมจุดนี้เด็ดขาด ไม่งั้นกล้อง OV5640 จะ Error)</li>
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
