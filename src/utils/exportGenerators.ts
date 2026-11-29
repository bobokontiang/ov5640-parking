import { BOARD_PRESETS } from '../data/ov5640Config';
import { AnnotatedLine, ExportConfig } from '../types/camera';

function escapeJsString(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateArduinoSketchLines(config: ExportConfig): AnnotatedLine[] {
  const preset = BOARD_PRESETS[config.boardPreset];
  const p = preset.pins;
  const token = escapeJsString(config.apiToken || '');
  const homeSsid = escapeJsString((config.wifiSsid || '').trim());
  const homePass = escapeJsString(config.wifiPassword || '');
  const schoolSsid = escapeJsString((config.secondaryWifiSsid || '').trim());
  const schoolPass = escapeJsString(config.secondaryWifiPassword || '');
  const cloudUrl = escapeJsString((config.webServiceUrl || '').trim().replace(/\/+$/, ''));
  const cloudSecret = escapeJsString((config.bridgeSyncSecret || '').trim());
  const stationTitle = escapeJsString((config.cameraTitle || 'OV5640 Remote Camera').trim());
  const cloudPushEnabled =
    config.uploadMode !== 'tunnel_bridge' && Boolean(cloudUrl) && Boolean(cloudSecret) ? 1 : 0;

  return [
    {
      section: '1. นำเข้าไลบรารีที่จำเป็น (รองรับส่งภาพขึ้นเว็บตรงไม่ต้องเปิดคอม + WiFiMulti + WiFiManager)',
      code: '#include "esp_camera.h"',
      explain: 'เรียกใช้ไลบรารีหลักสำหรับควบคุมเซนเซอร์กล้อง OV5640 บนบอร์ด ESP32-S3',
    },
    {
      code: '#include <WiFi.h>',
      explain: 'เรียกใช้ไลบรารี Wi-Fi พื้นฐานของ ESP32',
    },
    {
      code: '#include <WiFiMulti.h>',
      explain: 'จำ Wi-Fi ประจำได้หลายที่พร้อมกัน (เช่น Wi-Fi บ้าน + PSUWIT WIFI) สลับให้อัตโนมัติเมื่อย้ายสถานที่',
    },
    {
      code: '#include <WiFiManager.h>',
      explain: 'ไลบรารีตั้งค่า Wi-Fi ผ่านมือถือ (ติดตั้งจาก Library Manager ชื่อ "WiFiManager by tzapu")',
    },
    {
      code: '#include <WiFiClientSecure.h>',
      explain: 'ตัวเชื่อม HTTPS ในตัว ESP32 สำหรับส่งภาพตรงขึ้นเว็บ Render (ไม่ต้องลงไลบรารีเพิ่ม)',
    },
    {
      code: '#include <HTTPClient.h>',
      explain: 'ตัวส่งคำขอ HTTP/HTTPS POST ภาพนิ่งขึ้นเซิร์ฟเวอร์ (ไม่ต้องเปิดคอม/CMD ค้างไว้!)',
    },
    {
      code: '#include <ESPmDNS.h>',
      explain: 'ไลบรารี mDNS ให้คอมค้นหากล้องเจอที่ชื่อ http://ov5640-cam.local แม้เลข IP จะเปลี่ยน',
    },
    {
      code: '#define WIFI_RESET_PIN 0',
      explain: 'ปุ่ม BOOT บนบอร์ด ESP32-S3 (GPIO 0) ใช้กดค้าง 3 วินาทีเพื่อล้างค่า Wi-Fi เดิมเวลาย้ายสถานที่',
    },
    {
      code: '#define API_SECRET_TOKEN "' + token + '"',
      explain:
        'กำหนดรหัส Token ลับ (ถ้าใส่ไว้ ระบบจะบังคับให้เว็บส่ง ?token=... มาด้วยทุกครั้งเพื่อกันคนนอกแอบดู)',
    },
    {
      code: `#define ENABLE_CLOUD_PUSH ${cloudPushEnabled}`,
      explain: '1 = บอร์ดส่งภาพขึ้นเว็บ Render เองโดยตรงไม่ต้องเปิดคอม, 0 = ใช้ผ่านโปรแกรม Bridge บนคอม',
    },
    {
      code: `#define CLOUD_SERVER_URL "${cloudUrl}"`,
      explain: 'URL ของเว็บ Render Web Service ที่จะรับภาพจากบอร์ดโดยตรง',
    },
    {
      code: `#define CLOUD_PUSH_SECRET "${cloudSecret}"`,
      explain: 'รหัสจับคู่ลับ (ต้องตรงกับ BRIDGE_SYNC_SECRET บน Render)',
    },
    {
      code: `#define CLOUD_STATION_NAME "${stationTitle}"`,
      explain: 'ชื่อจุดติดตั้งกล้องที่จะแสดงบนหน้าเว็บ',
    },
    {
      code: '#define CLOUD_PUSH_INTERVAL_MS 750',
      explain: 'ส่งภาพขึ้นเว็บทุก 0.75 วินาที (~1.3 ภาพ/วิ เพียงพอต่อ AI นับรถและประหยัดเน็ต)',
    },
    {
      code: '#include "app_httpd_remote.h"',
      explain: 'นำเข้าไฟล์เซิร์ฟเวอร์ที่เราสร้างคู่กัน (รองรับทั้งส่งตรงขึ้นเว็บ + สตรีมในวงแลน)',
    },
    {
      section: '2. ตัวจัดการ Wi-Fi และตัวส่งภาพขึ้นเว็บอัตโนมัติ (ไม่ต้องใช้คอม)',
      code: 'WiFiMulti wifiMulti;',
      explain: 'ตัวช่วยเชื่อมต่อ Wi-Fi ประจำอัตโนมัติ (รองรับทั้ง Wi-Fi มีรหัสและ Open Wi-Fi ไม่มีรหัส)',
    },
    {
      code: 'WiFiManager wm;',
      explain: 'ตัวสำรอง: ถ้าไม่อยู่ใน Wi-Fi ประจำ จะเปิด Hotspot "OV5640-Setup" ให้มือถือเลือก Wi-Fi ใหม่ได้ทันที',
    },
    {
      code: 'WiFiClientSecure cloudSecureClient;',
      explain: 'ท่อ HTTPS แบบเชื่อมต่อค้างไว้ (Keep-Alive) เพื่อส่งภาพได้เร็วโดยไม่ต้องจับมือ TLS ใหม่ทุกรอบ',
    },
    {
      code: 'WiFiClient cloudPlainClient;',
      explain: 'ท่อ HTTP สำรองกรณีทดสอบกับเซิร์ฟเวอร์ http:// ภายใน',
    },
    {
      code: 'unsigned long lastCloudPushAt = 0;',
      explain: 'เก็บเวลาล่าสุดที่ส่งภาพขึ้นเว็บ',
    },
    {
      section: `3. กำหนดขา GPIO สำหรับ ${preset.name}`,
      code: `#define PWDN_GPIO_NUM     ${p.PWDN}`,
      explain: 'ขา Power Down ของกล้อง (-1 หมายถึงต่อตรงไม่ใช้ขาควบคุมปิดเปิดไฟกล้อง)',
    },
    {
      code: `#define RESET_GPIO_NUM    ${p.RESET}`,
      explain: 'ขา Reset ฮาร์ดแวร์ของกล้อง (-1 หมายถึงใช้ซอฟต์แวร์รีเซ็ตแทน)',
    },
    {
      code: `#define XCLK_GPIO_NUM     ${p.XCLK}`,
      explain: 'ขาสร้างสัญญาณนาฬิกา (Clock) ป้อนให้กล้อง OV5640 ทำงาน',
    },
    {
      code: `#define SIOD_GPIO_NUM     ${p.SIOD}`,
      explain: 'ขาข้อมูล I2C (SDA) สำหรับส่งคำสั่งปรับแสง สี ความละเอียดไปยังชิป OV5640',
    },
    {
      code: `#define SIOC_GPIO_NUM     ${p.SIOC}`,
      explain: 'ขาสัญญาณนาฬิกา I2C (SCL) ทำงานคู่กับ SIOD',
    },
    {
      code: `#define Y9_GPIO_NUM       ${p.Y9}`,
      explain: 'ขารับข้อมูลภาพบิตที่ 7 (D7) จากโมดูลกล้อง',
    },
    {
      code: `#define Y8_GPIO_NUM       ${p.Y8}`,
      explain: 'ขารับข้อมูลภาพบิตที่ 6 (D6) จากโมดูลกล้อง',
    },
    {
      code: `#define Y7_GPIO_NUM       ${p.Y7}`,
      explain: 'ขารับข้อมูลภาพบิตที่ 5 (D5) จากโมดูลกล้อง',
    },
    {
      code: `#define Y6_GPIO_NUM       ${p.Y6}`,
      explain: 'ขารับข้อมูลภาพบิตที่ 4 (D4) จากโมดูลกล้อง',
    },
    {
      code: `#define Y5_GPIO_NUM       ${p.Y5}`,
      explain: 'ขารับข้อมูลภาพบิตที่ 3 (D3) จากโมดูลกล้อง',
    },
    {
      code: `#define Y4_GPIO_NUM       ${p.Y4}`,
      explain: 'ขารับข้อมูลภาพบิตที่ 2 (D2) จากโมดูลกล้อง',
    },
    {
      code: `#define Y3_GPIO_NUM       ${p.Y3}`,
      explain: 'ขารับข้อมูลภาพบิตที่ 1 (D1) จากโมดูลกล้อง',
    },
    {
      code: `#define Y2_GPIO_NUM       ${p.Y2}`,
      explain: 'ขารับข้อมูลภาพบิตที่ 0 (D0) จากโมดูลกล้อง',
    },
    {
      code: `#define VSYNC_GPIO_NUM    ${p.VSYNC}`,
      explain: 'ขาสัญญาณแจ้งจุดเริ่มต้นของแต่ละเฟรมภาพ (Vertical Sync)',
    },
    {
      code: `#define HREF_GPIO_NUM     ${p.HREF}`,
      explain: 'ขาสัญญาณแจ้งจุดเริ่มต้นของแต่ละบรรทัดพิกเซล (Horizontal Reference)',
    },
    {
      code: `#define PCLK_GPIO_NUM     ${p.PCLK}`,
      explain: 'ขาสัญญาณจังหวะอ่านข้อมูลพิกเซล (Pixel Clock)',
    },
    {
      section: '4. ฟังก์ชัน setup() เริ่มทำงานตอนเปิดไฟบอร์ด',
      code: 'void setup() {',
      explain: 'ฟังก์ชันหลักที่จะรัน 1 ครั้งทันทีเมื่อเสียบสาย USB หรือเปิดสวิตช์ไฟ',
    },
    {
      code: '  Serial.begin(115200);',
      explain: 'เปิดช่องสื่อสาร Serial ความเร็ว 115200 เพื่อดูค่า IP Address ในหน้าจอคอม',
    },
    {
      code: '  Serial.setDebugOutput(true);',
      explain: 'เปิดการแสดงข้อความแจ้งเตือนหากกล้องมีปัญหา',
    },
    {
      code: '  camera_config_t config;',
      explain: 'สร้างตัวแปรโครงสร้างเพื่อเก็บค่าตั้งค่าทั้งหมดของกล้อง OV5640',
    },
    {
      code: '  config.ledc_channel = LEDC_CHANNEL_0;',
      explain: 'เลือกใช้ช่องสัญญาณ PWM ช่อง 0 เพื่อสร้างความถี่ XCLK',
    },
    {
      code: '  config.ledc_timer = LEDC_TIMER_0;',
      explain: 'เลือกใช้ตัวจับเวลา Timer 0 คู่กับช่องสัญญาณ PWM',
    },
    {
      code: '  config.pin_d0 = Y2_GPIO_NUM; config.pin_d1 = Y3_GPIO_NUM;',
      explain: 'ผูกขาข้อมูลภาพ D0 และ D1 เข้ากับตัวแปรตั้งค่า',
    },
    {
      code: '  config.pin_d2 = Y4_GPIO_NUM; config.pin_d3 = Y5_GPIO_NUM;',
      explain: 'ผูกขาข้อมูลภาพ D2 และ D3 เข้ากับตัวแปรตั้งค่า',
    },
    {
      code: '  config.pin_d4 = Y6_GPIO_NUM; config.pin_d5 = Y7_GPIO_NUM;',
      explain: 'ผูกขาข้อมูลภาพ D4 และ D5 เข้ากับตัวแปรตั้งค่า',
    },
    {
      code: '  config.pin_d6 = Y8_GPIO_NUM; config.pin_d7 = Y9_GPIO_NUM;',
      explain: 'ผูกขาข้อมูลภาพ D6 และ D7 เข้ากับตัวแปรตั้งค่า',
    },
    {
      code: '  config.pin_xclk = XCLK_GPIO_NUM; config.pin_pclk = PCLK_GPIO_NUM;',
      explain: 'ผูกขาสัญญาณนาฬิกา XCLK และ PCLK',
    },
    {
      code: '  config.pin_vsync = VSYNC_GPIO_NUM; config.pin_href = HREF_GPIO_NUM;',
      explain: 'ผูกขาสัญญาณจับจังหวะเฟรม VSYNC และ HREF',
    },
    {
      code: '  config.pin_sccb_sda = SIOD_GPIO_NUM; config.pin_sccb_scl = SIOC_GPIO_NUM;',
      explain: 'ผูกขา I2C (SCCB) สำหรับตั้งค่าพารามิเตอร์กล้อง',
    },
    {
      code: '  config.pin_pwdn = PWDN_GPIO_NUM; config.pin_reset = RESET_GPIO_NUM;',
      explain: 'ผูกขาปิดเปิดไฟและรีเซ็ตกล้อง',
    },
    {
      code: '  config.xclk_freq_hz = 20000000;',
      explain: 'ตั้งความถี่ XCLK เริ่มต้นที่ 20MHz (ค่ามาตรฐานที่ภาพนิ่งและไม่กระตุก)',
    },
    {
      code: '  config.pixel_format = PIXFORMAT_JPEG;',
      explain: 'ให้กล้องบีบอัดเป็นไฟล์ JPEG ทันที ทำให้ส่งภาพสตรีมผ่านเน็ตได้เร็วมาก',
    },
    {
      code: '  config.frame_size = FRAMESIZE_VGA;',
      explain: 'ตั้งความละเอียดเริ่มต้นที่ VGA (640x480) เพื่อประหยัดแบนด์วิดท์เน็ตตอนเปิดเว็บ',
    },
    {
      code: '  config.jpeg_quality = 12;',
      explain: 'ตั้งคุณภาพ JPEG ที่ 12 (ค่ายิ่งน้อยภาพยิ่งชัด แต่กินเน็ตเยอะ แนะนำ 10-16)',
    },
    {
      code: '  config.grab_mode = CAMERA_GRAB_LATEST;',
      explain: 'บังคับดึงเฉพาะเฟรมล่าสุดเสมอ ลดอาการภาพดีเลย์เวลาดูผ่าน Cloudflare Tunnel',
    },
    {
      code: '  if (psramFound()) {',
      explain: 'ตรวจสอบว่าบอร์ด N16R8 เปิดใช้งาน OPI PSRAM 8MB สำเร็จหรือไม่',
    },
    {
      code: '    config.fb_location = CAMERA_FB_IN_PSRAM;',
      explain: 'เก็บเฟรมภาพไว้ใน PSRAM ขนาด 8MB ทำให้ปรับความละเอียดสูงสุดได้ถึง 5MP (QSXGA)',
    },
    {
      code: '    config.fb_count = 2;',
      explain: 'ใช้บัฟเฟอร์ภาพ 2 ชุดสลับกัน (Double Buffering) ให้สตรีมลื่นขึ้น',
    },
    {
      code: '  } else {',
      explain: 'กรณีที่ลืมเปิด OPI PSRAM ในเมนู Tools ของ Arduino IDE',
    },
    {
      code: '    config.frame_size = FRAMESIZE_SVGA;',
      explain: 'ลดความละเอียดลงอัตโนมัติเพื่อไม่ให้ RAM หลักเต็มจนบอร์ดรีบูต',
    },
    {
      code: '    config.fb_location = CAMERA_FB_IN_DRAM;',
      explain: 'ย้ายที่พักภาพมาใช้หน่วยความจำ DRAM ภายในชั่วคราว',
    },
    {
      code: '    config.fb_count = 1;',
      explain: 'ใช้บัฟเฟอร์ 1 ชุดเพื่อประหยัดหน่วยความจำ',
    },
    {
      code: '  }',
      explain: 'จบเงื่อนไขการตรวจสอบ PSRAM',
    },
    {
      code: '  esp_err_t err = esp_camera_init(&config);',
      explain: 'สั่งเปิดใช้งานโมดูลกล้อง OV5640 ด้วยค่าที่ตั้งไว้ทั้งหมด',
    },
    {
      code: '  if (err != ESP_OK) {',
      explain: 'ถ้ากล้องเปิดไม่ติด (เช่น สายแพหลวม หรือเลือกขาไม่ตรงรุ่น)',
    },
    {
      code: '    Serial.printf("Camera init failed with error 0x%x\\n", err);',
      explain: 'พิมพ์รหัส Error ออกทาง Serial Monitor แล้วหยุดรอ',
    },
    {
      code: '    return;',
      explain: 'ออกจากฟังก์ชัน setup()',
    },
    {
      code: '  }',
      explain: 'จบการตรวจสอบข้อผิดพลาดกล้อง',
    },
    {
      code: '  sensor_t * s = esp_camera_sensor_get();',
      explain: 'ดึงตัวชี้ควบคุมเซนเซอร์กล้องมาปรับแต่งค่าเริ่มต้น',
    },
    {
      code: '  if (s->id.PID == OV5640_PID) {',
      explain: 'ตรวจสอบว่าเป็นชิป OV5640 ของจริง เพื่อปรับค่าเฉพาะรุ่น',
    },
    {
      code: '    s->set_vflip(s, 0);',
      explain: 'ตั้งค่าพลิกภาพแนวตั้ง (เปลี่ยนเป็น 1 ถ้าภาพกลับหัว)',
    },
    {
      code: '    s->set_hmirror(s, 1);',
      explain: 'ตั้งค่ากลับซ้ายขวา (H-Mirror) ให้ตรงตามภาพจริง',
    },
    {
      code: '  }',
      explain: 'จบการปรับตั้งค่าเฉพาะ OV5640',
    },
    {
      section: '5. เชื่อมต่อ Wi-Fi อัตโนมัติ (WiFiMulti -> WiFiManager) + เปิด mDNS & เว็บเซิร์ฟเวอร์',
      code: '  pinMode(WIFI_RESET_PIN, INPUT_PULLUP);',
      explain: 'ตั้งค่าปุ่ม BOOT บนบอร์ดให้พร้อมตรวจจับการกดค้างเพื่อรีเซ็ต Wi-Fi',
    },
    {
      code: '  WiFi.mode(WIFI_STA);',
      explain: 'เปิดโหมด Station เพื่อสแกนหา Wi-Fi รอบตัว',
    },
    ...(homeSsid
      ? [
          {
            code: `  wifiMulti.addAP("${homeSsid}", "${homePass}");`,
            explain: 'เพิ่ม Wi-Fi ประจำจุดที่ 1 (เช่น Wi-Fi บ้าน) ให้เชื่อมต่อเองเมื่ออยู่บ้าน',
          },
        ]
      : []),
    ...(schoolSsid
      ? [
          {
            code: schoolPass
              ? `  wifiMulti.addAP("${schoolSsid}", "${schoolPass}");`
              : `  wifiMulti.addAP("${schoolSsid}", NULL);`,
            explain: schoolPass
              ? 'เพิ่ม Wi-Fi ประจำจุดที่ 2 (มีรหัสผ่าน)'
              : 'เพิ่ม Wi-Fi ประจำจุดที่ 2 แบบ Open ไม่มีรหัสผ่าน (เช่น PSUWIT WIFI)',
          },
        ]
      : []),
    {
      code: '  bool connected = false;',
      explain: 'ตัวแปรเช็กสถานะว่าต่อ Wi-Fi สำเร็จหรือยัง',
    },
    ...(homeSsid || schoolSsid
      ? [
          {
            code: '  unsigned long wifiWaitStart = millis();',
            explain: 'ลองต่อ Wi-Fi ประจำที่บันทึกไว้ด้านบนไม่เกิน 10 วินาที',
          },
          {
            code: '  while (millis() - wifiWaitStart < 10000) {',
            explain: 'วนเช็กว่าเจอ Wi-Fi บ้านหรือ Wi-Fi โรงเรียนหรือไม่',
          },
          {
            code: '    if (wifiMulti.run() == WL_CONNECTED) { connected = true; break; }',
            explain: 'ถ้าเจอตัวใดตัวหนึ่งและเชื่อมต่อสำเร็จ ให้ออกจากลูปทันที!',
          },
          {
            code: '    delay(400);',
            explain: 'รอสั้นๆ ก่อนตรวจซ้ำ',
          },
          {
            code: '  }',
            explain: 'จบการลองต่อ Wi-Fi ประจำ',
          },
        ]
      : []),
    {
      code: '  if (!connected) {',
      explain: 'ถ้าไม่พบ Wi-Fi ประจำ (หรือเพิ่งย้ายไปสถานที่ใหม่/Hotspot) ให้ใช้ WiFiManager',
    },
    {
      code: '    wm.setConnectTimeout(15);',
      explain: 'ลองต่อ Wi-Fi ที่เคยเลือกจากมือถือไม่เกิน 15 วินาที',
    },
    {
      code: '    wm.setConfigPortalTimeout(180);',
      explain: 'เปิดหน้าตั้งค่า Wi-Fi นาน 3 นาที ถ้ายังไม่มีคนตั้งค่าจะรีบูตลองต่อใหม่อัตโนมัติ',
    },
    {
      code: '    connected = wm.autoConnect("OV5640-Setup", "12345678");',
      explain: 'ปล่อย Wi-Fi ชื่อ OV5640-Setup (รหัส 12345678) ให้มือถือเข้าไปเลือก Wi-Fi ใหม่ (ถ้าเป็น Open Wi-Fi ให้เว้นช่องรหัสผ่านว่างไว้แล้วกด Save)',
    },
    {
      code: '  }',
      explain: 'จบการเชื่อมต่อ Wi-Fi',
    },
    {
      code: '  if (!connected) {',
      explain: 'กรณีหมดเวลาตั้งค่าแล้วยังไม่ได้ต่อ Wi-Fi',
    },
    {
      code: '    delay(3000); ESP.restart();',
      explain: 'รีบูตบอร์ดใหม่อัตโนมัติเพื่อให้ลองเชื่อม Wi-Fi อีกครั้ง',
    },
    {
      code: '  }',
      explain: 'เชื่อมต่อ Wi-Fi สำเร็จแล้ว',
    },
    {
      code: '  WiFi.setSleep(false);',
      explain: 'ปิดโหมดประหยัดพลังงาน Wi-Fi (สำคัญมาก! ช่วยแก้ปัญหาสตรีมกระตุกหรือหลุดกลางคัน)',
    },
    {
      code: '  if (MDNS.begin("ov5640-cam")) {',
      explain: 'เปิดชื่อโดเมนภายในวงแลนเป็น ov5640-cam.local เพื่อให้ตัว Bridge บนคอมหาเจอแม้ IP เปลี่ยน',
    },
    {
      code: '    MDNS.addService("http", "tcp", 80);',
      explain: 'ประกาศบริการพอร์ต 80 ให้เครื่องใน Wi-Fi เดียวกันค้นหาพบอัตโนมัติ',
    },
    {
      code: '  }',
      explain: 'จบการเปิด mDNS',
    },
    {
      code: '  startCameraServer();',
      explain: 'เปิดเว็บเซิร์ฟเวอร์พอร์ต 80 (ปุ่มควบคุม) และพอร์ต 81 (/stream ภาพสด) พร้อม CORS',
    },
    {
      code: '  Serial.print("\\nCamera Ready! Local IP: http://");',
      explain: 'แสดงข้อความแจ้งว่าพร้อมใช้งานใน Serial Monitor',
    },
    {
      code: '  Serial.println(WiFi.localIP());',
      explain: 'พิมพ์เลข IP ปัจจุบัน (แต่ตัว Bridge จะสแกนหาให้เองอัตโนมัติ ไม่ต้องคอยจดเลข)',
    },
    {
      code: '  cloudSecureClient.setInsecure();',
      explain: 'ตั้งค่าเชื่อมต่อ HTTPS กับ Render โดยไม่ต้องฝัง Root CA (กันใบรับรองหมดอายุ)',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน setup()',
    },
    {
      section: '6. ฟังก์ชันส่งภาพขึ้นเว็บตรง + รับคำสั่งปรับกล้องกลับ + รีเซ็ต Wi-Fi ด้วยปุ่ม BOOT',
      code: 'void applyCloudCommands(const String &body) {',
      explain: 'อ่านคำสั่งปรับค่ากล้อง (เช่น ความสว่าง/ขนาดภาพ/กลับด้าน) ที่เว็บส่งกลับมาพร้อมคำตอบ',
    },
    {
      code: '  int pos = 0;',
      explain: 'ตำแหน่งค้นหาในข้อความ JSON',
    },
    {
      code: '  while (true) {',
      explain: 'วนอ่านทีละคำสั่ง',
    },
    {
      code: '    int vKey = body.indexOf("\\"var\\":\\"", pos);',
      explain: 'หาชื่อพารามิเตอร์ที่แอดมินปรับ',
    },
    {
      code: '    if (vKey < 0) break;',
      explain: 'ไม่มีคำสั่งค้างแล้วให้ออก',
    },
    {
      code: '    int vStart = vKey + 7;',
      explain: 'ตำแหน่งเริ่มชื่อคำสั่ง',
    },
    {
      code: '    int vEnd = body.indexOf("\\"", vStart);',
      explain: 'ตำแหน่งจบชื่อคำสั่ง',
    },
    {
      code: '    if (vEnd < 0) break;',
      explain: 'ตรวจความครบถ้วน',
    },
    {
      code: '    String varName = body.substring(vStart, vEnd);',
      explain: 'ดึงชื่อตัวแปรกล้องออกมา',
    },
    {
      code: '    int valKey = body.indexOf("\\"val\\":", vEnd);',
      explain: 'หาค่าตัวเลขที่ต้องปรับ',
    },
    {
      code: '    if (valKey < 0) break;',
      explain: 'ถ้าไม่เจอให้หยุด',
    },
    {
      code: '    int val = body.substring(valKey + 6).toInt();',
      explain: 'แปลงค่าตัวเลข',
    },
    {
      code: '    apply_sensor_var(varName.c_str(), val);',
      explain: 'สั่งปรับค่าบนชิปกล้อง OV5640 ทันที!',
    },
    {
      code: '    pos = valKey + 7;',
      explain: 'เลื่อนไปดูคำสั่งถัดไป',
    },
    {
      code: '  }',
      explain: 'จบลูปอ่านคำสั่ง',
    },
    {
      code: '}',
      explain: 'จบ applyCloudCommands',
    },
    {
      code: 'void pushFrameToCloud() {',
      explain: 'ถ่าย 1 เฟรมแล้วส่ง HTTPS POST ตรงขึ้นเว็บ Render (ไม่ต้องเปิดคอม/CMD!)',
    },
    {
      code: '  if (!ENABLE_CLOUD_PUSH || strlen(CLOUD_SERVER_URL) < 8 || strlen(CLOUD_PUSH_SECRET) < 8) return;',
      explain: 'ทำงานเฉพาะเมื่อเปิดโหมดส่งตรงขึ้นเว็บและตั้งค่า URL + Secret ครบ',
    },
    {
      code: '  if (local_stream_active) return;',
      explain: 'ถ้ามีคนเปิดดูสตรีมสดผ่านคอม/Tunnel อยู่ ให้พักการส่งชั่วคราวเพื่อไม่ให้แย่งกล้อง',
    },
    {
      code: '  if (WiFi.status() != WL_CONNECTED) {',
      explain: 'ถ้าเน็ตหลุดชั่วคราว ให้ลองต่อใหม่ก่อนส่ง',
    },
    {
      code: '    wifiMulti.run();',
      explain: 'ให้ WiFiMulti ต่อเน็ตกลับให้อัตโนมัติ',
    },
    {
      code: '    return;',
      explain: 'รอรอบถัดไป',
    },
    {
      code: '  }',
      explain: 'Wi-Fi พร้อมแล้ว',
    },
    {
      code: '  camera_fb_t *fb = esp_camera_fb_get();',
      explain: 'ดึงภาพ JPEG 1 เฟรมล่าสุดจากกล้อง OV5640',
    },
    {
      code: '  if (!fb) return;',
      explain: 'ถ้าดึงภาพไม่สำเร็จให้ข้ามรอบนี้',
    },
    {
      code: '  HTTPClient http;',
      explain: 'สร้างตัวส่ง HTTP',
    },
    {
      code: '  http.setReuse(true);',
      explain: 'ใช้การเชื่อมต่อเดิมซ้ำ (Keep-Alive) ช่วยให้ส่งภาพเร็วขึ้นมาก',
    },
    {
      code: '  http.setConnectTimeout(8000);',
      explain: 'รอเชื่อมต่อไม่เกิน 8 วินาที',
    },
    {
      code: '  http.setTimeout(10000);',
      explain: 'รอตอบกลับไม่เกิน 10 วินาที (เผื่อช่วงเว็บ Render กำลังตื่น)',
    },
    {
      code: '  String targetUrl = String(CLOUD_SERVER_URL) + "/api/cam/frame";',
      explain: 'ปลายทางรับภาพบนเซิร์ฟเวอร์ Render',
    },
    {
      code: '  bool began = targetUrl.startsWith("https://")',
      explain: 'เลือกระหว่าง HTTPS กับ HTTP อัตโนมัติ',
    },
    {
      code: '    ? http.begin(cloudSecureClient, targetUrl)',
      explain: 'เชื่อมต่อแบบ HTTPS',
    },
    {
      code: '    : http.begin(cloudPlainClient, targetUrl);',
      explain: 'เชื่อมต่อแบบ HTTP',
    },
    {
      code: '  if (began) {',
      explain: 'เมื่อเชื่อมต่อปลายทางสำเร็จ',
    },
    {
      code: '    http.addHeader("Content-Type", "image/jpeg");',
      explain: 'ระบุชนิดไฟล์เป็นภาพ JPEG',
    },
    {
      code: '    http.addHeader("x-bridge-secret", CLOUD_PUSH_SECRET);',
      explain: 'ส่งรหัสจับคู่ลับให้เซิร์ฟเวอร์ยืนยันสิทธิ์',
    },
    {
      code: '    http.addHeader("x-camera-ip", WiFi.localIP().toString());',
      explain: 'แจ้ง IP ภายในของบอร์ดเผื่อไว้ตรวจสอบ',
    },
    {
      code: '    http.addHeader("x-station-name", CLOUD_STATION_NAME);',
      explain: 'แจ้งชื่อจุดติดตั้งกล้อง',
    },
    {
      code: '    int code = http.POST(fb->buf, fb->len);',
      explain: 'ส่งข้อมูลภาพ JPEG ขึ้นเว็บ Render ทันที',
    },
    {
      code: '    esp_camera_fb_return(fb);',
      explain: 'คืนพื้นที่ PSRAM ให้กล้องทันทีหลังส่งเสร็จ (สำคัญมาก!)',
    },
    {
      code: '    fb = NULL;',
      explain: 'เคลียร์ตัวชี้เพื่อไม่ให้คืนซ้ำ',
    },
    {
      code: '    if (code == 200) {',
      explain: 'ถ้าเซิร์ฟเวอร์รับภาพสำเร็จ',
    },
    {
      code: '      String resp = http.getString();',
      explain: 'อ่านคำตอบเพื่อเช็กว่าแอดมินกดปรับค่ากล้องอะไรไว้หรือไม่',
    },
    {
      code: '      if (resp.indexOf("\\"var\\":") >= 0) applyCloudCommands(resp);',
      explain: 'นำคำสั่งปรับกล้องมาใช้งานทันที',
    },
    {
      code: '    } else {',
      explain: 'กรณีส่งไม่สำเร็จ (เช่น เว็บเพิ่งตื่นหรือเน็ตสะดุด)',
    },
    {
      code: '      Serial.printf("[CloudPush] HTTP %d\\n", code);',
      explain: 'พิมพ์สถานะแจ้งใน Serial Monitor',
    },
    {
      code: '    }',
      explain: 'จบเช็กผลลัพธ์',
    },
    {
      code: '    http.end();',
      explain: 'จบการส่งรอบนี้',
    },
    {
      code: '  }',
      explain: 'จบเงื่อนไข began',
    },
    {
      code: '  if (fb) esp_camera_fb_return(fb);',
      explain: 'คืนบัฟเฟอร์ภาพหากเชื่อมต่อไม่สำเร็จ',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน pushFrameToCloud',
    },
    {
      code: 'void loop() {',
      explain: 'ลูปหลัก: เช็กปุ่ม BOOT และส่งภาพขึ้นเว็บทุก 0.75 วินาที',
    },
    {
      code: '  if (digitalRead(WIFI_RESET_PIN) == LOW) {',
      explain: 'ตรวจว่าผู้ใช้กดปุ่ม BOOT บนบอร์ด ESP32-S3 ค้างไว้หรือไม่',
    },
    {
      code: '    unsigned long t0 = millis();',
      explain: 'เริ่มจับเวลาที่กดปุ่มค้าง',
    },
    {
      code: '    while (digitalRead(WIFI_RESET_PIN) == LOW) {',
      explain: 'วนเช็กจนกว่าจะครบ 3 วินาที',
    },
    {
      code: '      if (millis() - t0 > 3000) {',
      explain: 'ถ้ากดค้างครบ 3 วินาทีแล้ว',
    },
    {
      code: '        Serial.println("Resetting WiFi settings... Connect to OV5640-Setup on your phone.");',
      explain: 'แจ้งเตือนใน Serial Monitor',
    },
    {
      code: '        wm.resetSettings();',
      explain: 'ล้างรหัส Wi-Fi ที่เคยจำไว้ทั้งหมด',
    },
    {
      code: '        delay(1000); ESP.restart();',
      explain: 'รีสตาร์ทบอร์ดเพื่อเปิด OV5640-Setup ให้มือถือเลือก Wi-Fi ใหม่',
    },
    {
      code: '      }',
      explain: 'จบเงื่อนไขครบ 3 วินาที',
    },
    {
      code: '      delay(50);',
      explain: 'หน่วงสั้นๆ ระหว่างรอเช็กปุ่ม',
    },
    {
      code: '    }',
      explain: 'จบ while รอปุ่ม',
    },
    {
      code: '  }',
      explain: 'จบการเช็กปุ่ม BOOT',
    },
    {
      code: '  if (millis() - lastCloudPushAt >= CLOUD_PUSH_INTERVAL_MS) {',
      explain: 'เมื่อครบกำหนดส่งภาพรอบใหม่',
    },
    {
      code: '    lastCloudPushAt = millis();',
      explain: 'บันทึกเวลาส่ง',
    },
    {
      code: '    pushFrameToCloud();',
      explain: 'ส่งภาพขึ้นเว็บ Render โดยตรง!',
    },
    {
      code: '  }',
      explain: 'จบเช็กเวลาส่งภาพ',
    },
    {
      code: '  delay(25);',
      explain: 'พักรอบลูปสั้นๆ ให้กดปุ่ม BOOT ตอบสนองไว',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน loop()',
    },
  ];
}

export function generateHttpdHeaderLines(config: ExportConfig): AnnotatedLine[] {
  return [
    {
      section: 'ไฟล์ app_httpd_remote.h — วางไว้โฟลเดอร์เดียวกับไฟล์ .ino',
      code: '#pragma once',
      explain: 'ป้องกันไม่ให้คอมไพเลอร์นำเข้าไฟล์ Header นี้ซ้ำซ้อน',
    },
    {
      code: '#include "esp_http_server.h"',
      explain: 'ไลบรารี HTTP Server ประสิทธิภาพสูงของ ESP-IDF',
    },
    {
      code: '#include "esp_camera.h"',
      explain: 'ไลบรารีจัดการเฟรมภาพและค่าพารามิเตอร์กล้อง',
    },
    {
      code: '#include "Arduino.h"',
      explain: 'เรียกใช้ฟังก์ชันพื้นฐานของ Arduino (เช่น String, Serial)',
    },
    {
      section: 'ส่วนหัวการสตรีม MJPEG (Multipart JPEG)',
      code: '#define PART_BOUNDARY "123456789000000000000987654321"',
      explain: 'ตัวคั่นระหว่างเฟรมภาพ JPEG แต่ละใบในสตรีมวิดีโอต่อเนื่อง',
    },
    {
      code: 'static const char* _STREAM_CONTENT_TYPE = "multipart/x-mixed-replace;boundary=" PART_BOUNDARY;',
      explain: 'บอกเบราว์เซอร์ว่านี่คือสตรีมภาพเคลื่อนไหวแบบอัปเดตเฟรมทับต่อเนื่อง',
    },
    {
      code: 'static const char* _STREAM_BOUNDARY = "\\r\\n--" PART_BOUNDARY "\\r\\n";',
      explain: 'รูปแบบข้อความขึ้นต้นก่อนส่งข้อมูลภาพใบถัดไป',
    },
    {
      code: 'static const char* _STREAM_PART = "Content-Type: image/jpeg\\r\\nContent-Length: %u\\r\\nX-Timestamp: %d.%06d\\r\\n\\r\\n";',
      explain: 'ส่วนหัวบอกชนิดไฟล์ (JPEG) และขนาดไบต์ของภาพแต่ละเฟรม',
    },
    {
      code: 'httpd_handle_t stream_httpd = NULL;',
      explain: 'ตัวแปรจัดการเซิร์ฟเวอร์พอร์ต 81 สำหรับส่งภาพสตรีมอย่างเดียว',
    },
    {
      code: 'httpd_handle_t camera_httpd = NULL;',
      explain: 'ตัวแปรจัดการเซิร์ฟเวอร์พอร์ต 80 สำหรับรับคำสั่งควบคุมและถ่ายภาพนิ่ง',
    },
    {
      code: 'volatile bool local_stream_active = false;',
      explain: 'บอกสถานะว่ากำลังมีคนดูสตรีมผ่านพอร์ต 81 โดยตรงหรือไม่ (ช่วยสลับโหมดอัตโนมัติ)',
    },
    {
      section: 'ฟังก์ชันเพิ่ม CORS Headers (แก้ปัญหาเว็บ Cloud ถูกบล็อก)',
      code: 'static void add_cors_headers(httpd_req_t *req) {',
      explain: 'ฟังก์ชันเสริมที่จะแนบสิทธิ์ CORS ไปกับทุกคำตอบของ ESP32',
    },
    {
      code: '  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");',
      explain: 'อนุญาตให้หน้าเว็บที่ฝากไว้บน Cloudflare Pages หรือโดเมนไหนก็ได้ดึงข้อมูลจากกล้องได้',
    },
    {
      code: '  httpd_resp_set_hdr(req, "Access-Control-Allow-Methods", "GET, POST, OPTIONS");',
      explain: 'ระบุ Method HTTP ที่อนุญาตให้หน้าเว็บเรียกใช้งาน',
    },
    {
      code: '  httpd_resp_set_hdr(req, "Access-Control-Allow-Headers", "*");',
      explain: 'อนุญาตให้ส่ง Header เสริม (เช่น Token ยืนยันตัวตน) มาได้',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน add_cors_headers',
    },
    {
      section: 'ฟังก์ชันตรวจรหัส Token ลับบนตัว ESP32 โดยตรง',
      code: 'static bool is_authorized(httpd_req_t *req) {',
      explain: 'ตรวจสอบว่าผู้เรียกส่ง ?token=... ตรงกับ API_SECRET_TOKEN หรือไม่',
    },
    {
      code: '  if (strlen(API_SECRET_TOKEN) == 0) return true;',
      explain: 'ถ้าไม่ได้ตั้ง Token ไว้ (เป็นค่าว่าง) ให้ผ่านได้ทันที',
    },
    {
      code: '  char buf[192];',
      explain: 'จองพื้นที่ชั่วคราวสำหรับอ่าน Query String จาก URL',
    },
    {
      code: '  if (httpd_req_get_url_query_str(req, buf, sizeof(buf)) == ESP_OK) {',
      explain: 'ดึงข้อความหลังเครื่องหมาย ? ใน URL เช่น ?var=quality&val=10&token=1234',
    },
    {
      code: '    char token_val[64];',
      explain: 'ตัวแปรเก็บค่า token ที่แกะได้จาก URL',
    },
    {
      code: '    if (httpd_query_key_value(buf, "token", token_val, sizeof(token_val)) == ESP_OK) {',
      explain: 'ค้นหาคำว่า token= ใน URL แล้วดึงค่าออกมา',
    },
    {
      code: '      if (strcmp(token_val, API_SECRET_TOKEN) == 0) return true;',
      explain: 'เปรียบเทียบว่าตรงกับรหัสลับที่ตั้งไว้หรือไม่ ถ้าตรงให้อนุญาต',
    },
    {
      code: '    }',
      explain: 'จบการอ่านค่า token',
    },
    {
      code: '  }',
      explain: 'จบการอ่าน Query String',
    },
    {
      code: '  add_cors_headers(req);',
      explain: 'ใส่ CORS แม้กระทั่งตอนปฏิเสธสิทธิ์ เพื่อให้หน้าเว็บแสดงข้อความแจ้งเตือนได้ถูกต้อง',
    },
    {
      code: '  httpd_resp_set_status(req, "401 Unauthorized");',
      explain: 'ส่งสถานะ 401 ปฏิเสธการเข้าถึงหากไม่มี Token หรือ Token ผิด',
    },
    {
      code: '  httpd_resp_send(req, "Unauthorized", HTTPD_RESP_USE_STRLEN);',
      explain: 'ส่งข้อความ Unauthorized กลับไป',
    },
    {
      code: '  return false;',
      explain: 'แจ้งฟังก์ชันหลักว่าไม่อนุญาตให้ทำงานต่อ',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชันตรวจสอบสิทธิ์',
    },
    {
      section: 'Handler ตอบกลับ Preflight OPTIONS ของเบราว์เซอร์',
      code: 'static esp_err_t options_handler(httpd_req_t *req) {',
      explain: 'เบราว์เซอร์สมัยใหม่จะส่งคำขอ OPTIONS มาถามก่อนส่งคำสั่งจริงบน HTTPS',
    },
    {
      code: '  add_cors_headers(req);',
      explain: 'ตอบกลับว่าอนุญาต CORS เรียบร้อย',
    },
    {
      code: '  httpd_resp_send(req, NULL, 0);',
      explain: 'ปิดการเชื่อมต่อว่างๆ พร้อมสถานะ 200 OK',
    },
    {
      code: '  return ESP_OK;',
      explain: 'แจ้งว่าทำงานสำเร็จ',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน options_handler',
    },
    {
      section: 'Handler ถ่ายภาพนิ่ง (/capture)',
      code: 'static esp_err_t capture_handler(httpd_req_t *req) {',
      explain: 'ทำงานเมื่อกดปุ่ม Get Still บนหน้าเว็บ',
    },
    {
      code: '  if (!is_authorized(req)) return ESP_OK;',
      explain: 'ตรวจสอบ Token ก่อนถ่ายภาพ',
    },
    {
      code: '  camera_fb_t *fb = esp_camera_fb_get();',
      explain: 'ดึงภาพนิ่ง 1 เฟรมจากเซนเซอร์กล้อง OV5640',
    },
    {
      code: '  if (!fb) { httpd_resp_send_500(req); return ESP_FAIL; }',
      explain: 'ถ้าดึงภาพไม่ได้ ให้ส่ง Error 500 กลับไป',
    },
    {
      code: '  add_cors_headers(req);',
      explain: 'แนบ CORS Header เพื่อให้ JavaScript โหลดภาพไปทำปุ่ม Save/Download ได้',
    },
    {
      code: '  httpd_resp_set_type(req, "image/jpeg");',
      explain: 'ระบุชนิดไฟล์เป็นรูปภาพ JPEG',
    },
    {
      code: '  httpd_resp_set_hdr(req, "Content-Disposition", "inline; filename=capture.jpg");',
      explain: 'ตั้งชื่อไฟล์เริ่มต้นเป็น capture.jpg',
    },
    {
      code: '  esp_err_t res = httpd_resp_send(req, (const char *)fb->buf, fb->len);',
      explain: 'ส่งข้อมูลไบนารีของรูปภาพทั้งหมดออกไปให้ผู้ชม',
    },
    {
      code: '  esp_camera_fb_return(fb);',
      explain: 'คืนหน่วยความจำบัฟเฟอร์ภาพกลับให้กล้องใช้ต่อ (สำคัญมาก ห้ามลืม!)',
    },
    {
      code: '  return res;',
      explain: 'ส่งผลลัพธ์กลับ',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน capture_handler',
    },
    {
      section: 'Handler ส่งภาพวิดีโอสด (/stream บนพอร์ต 81)',
      code: 'static esp_err_t stream_handler(httpd_req_t *req) {',
      explain: 'ทำงานต่อเนื่องตลอดเวลาที่เปิดดูสตรีมสด',
    },
    {
      code: '  if (!is_authorized(req)) return ESP_OK;',
      explain: 'ตรวจ Token ก่อนเริ่มส่งภาพสตรีมสด',
    },
    {
      code: '  camera_fb_t *fb = NULL; struct timeval _timestamp; esp_err_t res = ESP_OK;',
      explain: 'ประกาศตัวแปรเก็บเฟรมภาพและเวลา',
    },
    {
      code: '  char part_buf[128];',
      explain: 'บัฟเฟอร์ข้อความหัวข้อของแต่ละเฟรม JPEG',
    },
    {
      code: '  add_cors_headers(req);',
      explain: 'แนบ CORS Header ให้กับสตรีม',
    },
    {
      code: '  res = httpd_resp_set_type(req, _STREAM_CONTENT_TYPE);',
      explain: 'ตั้งชนิดข้อมูลเป็น MJPEG Stream',
    },
    {
      code: '  if (res != ESP_OK) return res;',
      explain: 'ถ้าตั้งค่าไม่สำเร็จให้ออกทันที',
    },
    {
      code: '  local_stream_active = true;',
      explain: 'แจ้งว่ามีผู้ชมสตรีมสดผ่านพอร์ต 81 อยู่',
    },
    {
      code: '  while (true) {',
      explain: 'วนลูปส่งภาพทีละเฟรมไปเรื่อยๆ จนกว่าผู้ชมจะปิดหน้าเว็บ',
    },
    {
      code: '    fb = esp_camera_fb_get();',
      explain: 'ขอภาพเฟรมล่าสุดจากกล้อง',
    },
    {
      code: '    if (!fb) { res = ESP_FAIL; break; }',
      explain: 'ถ้าอ่านเฟรมพลาด ให้หยุดลูป',
    },
    {
      code: '    _timestamp.tv_sec = fb->timestamp.tv_sec; _timestamp.tv_usec = fb->timestamp.tv_usec;',
      explain: 'บันทึกเวลาของเฟรมภาพ',
    },
    {
      code: '    size_t hlen = snprintf(part_buf, 128, _STREAM_PART, fb->len, _timestamp.tv_sec, _timestamp.tv_usec);',
      explain: 'สร้างข้อความแจ้งขนาดไฟล์ของเฟรมนี้',
    },
    {
      code: '    res = httpd_resp_send_chunk(req, _STREAM_BOUNDARY, strlen(_STREAM_BOUNDARY));',
      explain: 'ส่งเส้นคั่นเฟรมไปยังเบราว์เซอร์',
    },
    {
      code: '    if (res == ESP_OK) res = httpd_resp_send_chunk(req, part_buf, hlen);',
      explain: 'ส่งส่วนหัวของเฟรมภาพ',
    },
    {
      code: '    if (res == ESP_OK) res = httpd_resp_send_chunk(req, (const char *)fb->buf, fb->len);',
      explain: 'ส่งเนื้อหาภาพ JPEG ของเฟรมนี้',
    },
    {
      code: '    esp_camera_fb_return(fb);',
      explain: 'คืนพื้นที่ PSRAM ให้กล้องถ่ายเฟรมถัดไปทันที',
    },
    {
      code: '    if (res != ESP_OK) break;',
      explain: 'ถ้าผู้ชมปิดหน้าเว็บหรือเน็ตหลุด ให้หยุดลูปส่งทันทีเพื่อประหยัดไฟและ CPU',
    },
    {
      code: '  }',
      explain: 'จบลูปสตรีม',
    },
    {
      code: '  local_stream_active = false;',
      explain: 'คืนสิทธิ์ให้บอร์ดส่งภาพขึ้นเว็บตรงต่อได้ทันทีเมื่อสตรีมปิด',
    },
    {
      code: '  return res;',
      explain: 'คืนสถานะสุดท้าย',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน stream_handler',
    },
    {
      section: 'Handler ปรับค่ากล้อง (/control), อ่านสถานะ (/status), และปรับ XCLK (/xclk)',
      code: 'static int apply_sensor_var(const char *variable, int val) {',
      explain: 'ฟังก์ชันกลางสำหรับปรับพารามิเตอร์กล้อง OV5640 (ใช้ร่วมกันทั้งเว็บในบ้านและคำสั่งจาก Cloud)',
    },
    {
      code: '  sensor_t *s = esp_camera_sensor_get();',
      explain: 'เรียกตัวควบคุมเซนเซอร์กล้อง',
    },
    {
      code: '  if (!s) return -1;',
      explain: 'ถ้าไม่พบเซนเซอร์ให้คืนค่า Error',
    },
    {
      code: '  int res = 0;',
      explain: 'ตัวแปรเก็บผลลัพธ์',
    },
    {
      code: '  if (!strcmp(variable, "framesize")) res = s->set_framesize(s, (framesize_t)val);',
      explain: 'ปรับความละเอียดภาพ (เช่น VGA, HD, FHD, QSXGA)',
    },
    {
      code: '  else if (!strcmp(variable, "quality")) res = s->set_quality(s, val);',
      explain: 'ปรับระดับการบีบอัดคุณภาพ JPEG (4-63)',
    },
    {
      code: '  else if (!strcmp(variable, "contrast")) res = s->set_contrast(s, val);',
      explain: 'ปรับความต่างระดับสี (-3 ถึง 3)',
    },
    {
      code: '  else if (!strcmp(variable, "brightness")) res = s->set_brightness(s, val);',
      explain: 'ปรับความสว่าง (-3 ถึง 3)',
    },
    {
      code: '  else if (!strcmp(variable, "saturation")) res = s->set_saturation(s, val);',
      explain: 'ปรับความสดของสี (-4 ถึง 4)',
    },
    {
      code: '  else if (!strcmp(variable, "sharpness")) res = s->set_sharpness(s, val);',
      explain: 'ปรับความคมชัดของขอบภาพ (-3 ถึง 3)',
    },
    {
      code: '  else if (!strcmp(variable, "denoise")) res = s->set_denoise(s, val);',
      explain: 'ปรับลดสัญญาณรบกวนภาพในที่มืด (0=Auto ถึง 8)',
    },
    {
      code: '  else if (!strcmp(variable, "gainceiling")) res = s->set_gainceiling(s, (gainceiling_t)val);',
      explain: 'ปรับขีดจำกัดการเร่งแสง (Gain Ceiling)',
    },
    {
      code: '  else if (!strcmp(variable, "colorbar")) res = s->set_colorbar(s, val);',
      explain: 'เปิด/ปิดแถบสีทดสอบ (Color Bar)',
    },
    {
      code: '  else if (!strcmp(variable, "awb")) res = s->set_whitebal(s, val);',
      explain: 'เปิด/ปิด Auto White Balance',
    },
    {
      code: '  else if (!strcmp(variable, "agc")) res = s->set_gain_ctrl(s, val);',
      explain: 'เปิด/ปิด Auto Gain Control',
    },
    {
      code: '  else if (!strcmp(variable, "aec")) res = s->set_exposure_ctrl(s, val);',
      explain: 'เปิด/ปิด Auto Exposure Control',
    },
    {
      code: '  else if (!strcmp(variable, "hmirror")) res = s->set_hmirror(s, val);',
      explain: 'สลับภาพซ้าย-ขวา (Horizontal Mirror)',
    },
    {
      code: '  else if (!strcmp(variable, "vflip")) res = s->set_vflip(s, val);',
      explain: 'พลิกภาพบน-ล่าง (Vertical Flip)',
    },
    {
      code: '  else if (!strcmp(variable, "awb_gain")) res = s->set_awb_gain(s, val);',
      explain: 'เปิด/ปิด Advanced AWB Gain',
    },
    {
      code: '  else if (!strcmp(variable, "agc_gain")) res = s->set_agc_gain(s, val);',
      explain: 'ปรับค่า Gain แบบกำหนดเอง',
    },
    {
      code: '  else if (!strcmp(variable, "aec2")) res = s->set_aec2(s, val);',
      explain: 'เปิด/ปิด Night Mode (AEC DSP)',
    },
    {
      code: '  else if (!strcmp(variable, "raw_gma")) res = s->set_raw_gma(s, val);',
      explain: 'เปิด/ปิด GMA Enable (ปรับเส้นโค้งแกมมาของภาพ)',
    },
    {
      code: '  else if (!strcmp(variable, "lenc")) res = s->set_lenc(s, val);',
      explain: 'เปิด/ปิด Lens Correction (แก้ขอบภาพมืด/โค้ง)',
    },
    {
      code: '  else if (!strcmp(variable, "special_effect")) res = s->set_special_effect(s, val);',
      explain: 'เลือกฟิลเตอร์สีพิเศษ (Negative, Grayscale, Sepia ฯลฯ)',
    },
    {
      code: '  else if (!strcmp(variable, "wb_mode")) res = s->set_wb_mode(s, val);',
      explain: 'โหมด Manual White Balance',
    },
    {
      code: '  else if (!strcmp(variable, "ae_level")) res = s->set_ae_level(s, val);',
      explain: 'ปรับชดเชยแสงอัตโนมัติ Exposure Level (-5 ถึง 5)',
    },
    {
      code: '  else if (!strcmp(variable, "bpc")) res = s->set_bpc(s, val);',
      explain: 'เปิด/ปิด Black Pixel Correction',
    },
    {
      code: '  else if (!strcmp(variable, "wpc")) res = s->set_wpc(s, val);',
      explain: 'เปิด/ปิด White Pixel Correction',
    },
    {
      code: '  else if (!strcmp(variable, "xclk")) res = s->set_xclk(s, LEDC_TIMER_0, val);',
      explain: 'ปรับความถี่สัญญาณนาฬิกา XCLK (MHz)',
    },
    {
      code: '  else res = -1;',
      explain: 'ถ้าไม่รู้จักชื่อคำสั่งให้คืนค่า Error',
    },
    {
      code: '  return res;',
      explain: 'ส่งสถานะผลลัพธ์กลับ',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน apply_sensor_var',
    },
    {
      code: 'static esp_err_t cmd_handler(httpd_req_t *req) {',
      explain: 'รับคำสั่งปรับความละเอียด แสง สี Mirror Flip จากหน้าเว็บ (/control?var=...&val=...)',
    },
    {
      code: '  if (!is_authorized(req)) return ESP_OK;',
      explain: 'ตรวจ Token ก่อนอนุญาตให้ปรับค่ากล้อง',
    },
    {
      code: '  char buf[192]; char variable[32]; char value[32];',
      explain: 'จองพื้นที่อ่านชื่อตัวแปร (var) และค่าที่ส่งมา (val)',
    },
    {
      code: '  if (httpd_req_get_url_query_str(req, buf, sizeof(buf)) != ESP_OK ||',
      explain: 'อ่าน Query String จาก URL',
    },
    {
      code: '      httpd_query_key_value(buf, "var", variable, sizeof(variable)) != ESP_OK ||',
      explain: 'ดึงชื่อพารามิเตอร์ เช่น framesize, quality, brightness',
    },
    {
      code: '      httpd_query_key_value(buf, "val", value, sizeof(value)) != ESP_OK) {',
      explain: 'ดึงค่าตัวเลขที่ผู้ใช้ปรับมา',
    },
    {
      code: '    httpd_resp_send_404(req); return ESP_FAIL;',
      explain: 'ถ้าข้อมูลไม่ครบ ให้ตอบ 404',
    },
    {
      code: '  }',
      explain: 'จบการตรวจ Query String',
    },
    {
      code: '  int val = atoi(value);',
      explain: 'แปลงค่าข้อความเป็นตัวเลข',
    },
    {
      code: '  int res = apply_sensor_var(variable, val);',
      explain: 'เรียกฟังก์ชันกลางปรับค่าบนชิปกล้อง OV5640',
    },
    {
      code: '  if (res < 0) return httpd_resp_send_500(req);',
      explain: 'ส่งสถานะ Error 500 ถ้ากล้องปรับค่าไม่สำเร็จ',
    },
    {
      code: '  add_cors_headers(req);',
      explain: 'แนบ CORS Header กลับไปให้เว็บ',
    },
    {
      code: '  return httpd_resp_send(req, "OK", 2);',
      explain: 'ตอบกลับว่า OK (ทำงานสำเร็จ)',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน cmd_handler',
    },
    {
      code: 'static esp_err_t status_handler(httpd_req_t *req) {',
      explain: 'ส่งค่าสถานะปัจจุบันทั้งหมดของกล้องเป็น JSON เมื่อเปิดหน้าเว็บ (/status)',
    },
    {
      code: '  if (!is_authorized(req)) return ESP_OK;',
      explain: 'ตรวจ Token ก่อนเปิดเผยสถานะกล้อง',
    },
    {
      code: '  static char json_response[1024];',
      explain: 'พื้นที่สร้างข้อความ JSON ขนาด 1KB',
    },
    {
      code: '  sensor_t *s = esp_camera_sensor_get();',
      explain: 'อ่านค่าปัจจุบันจากชิปกล้อง OV5640',
    },
    {
      code: '  char *p = json_response;',
      explain: 'ตัวชี้สำหรับประกอบข้อความ JSON ทีละฟิลด์',
    },
    {
      code: '  *p++ = \'{\';',
      explain: 'เปิดปีกกา JSON',
    },
    {
      code: '  p += sprintf(p, "\\"xclk\\":%u,", s->xclk_freq_hz / 1000000);',
      explain: 'ใส่ค่าความถี่ XCLK (หน่วย MHz)',
    },
    {
      code: '  p += sprintf(p, "\\"framesize\\":%u,", s->status.framesize);',
      explain: 'ใส่รหัสความละเอียดภาพปัจจุบัน',
    },
    {
      code: '  p += sprintf(p, "\\"quality\\":%u,", s->status.quality);',
      explain: 'ใส่ค่าคุณภาพ JPEG',
    },
    {
      code: '  p += sprintf(p, "\\"brightness\\":%d,", s->status.brightness);',
      explain: 'ใส่ค่าความสว่าง',
    },
    {
      code: '  p += sprintf(p, "\\"contrast\\":%d,", s->status.contrast);',
      explain: 'ใส่ค่าความต่างสี',
    },
    {
      code: '  p += sprintf(p, "\\"saturation\\":%d,", s->status.saturation);',
      explain: 'ใส่ค่าความสดสี',
    },
    {
      code: '  p += sprintf(p, "\\"sharpness\\":%d,", s->status.sharpness);',
      explain: 'ใส่ค่าความคมชัด',
    },
    {
      code: '  p += sprintf(p, "\\"denoise\\":%u,", s->status.denoise);',
      explain: 'ใส่ค่าลด Noise',
    },
    {
      code: '  p += sprintf(p, "\\"special_effect\\":%u,", s->status.special_effect);',
      explain: 'ใส่ค่าฟิลเตอร์สีพิเศษ',
    },
    {
      code: '  p += sprintf(p, "\\"wb_mode\\":%u,", s->status.wb_mode);',
      explain: 'ใส่ค่า Manual AWB',
    },
    {
      code: '  p += sprintf(p, "\\"awb\\":%u,", s->status.awb);',
      explain: 'ใส่สถานะ AWB Enable',
    },
    {
      code: '  p += sprintf(p, "\\"awb_gain\\":%u,", s->status.awb_gain);',
      explain: 'ใส่สถานะ Advanced AWB',
    },
    {
      code: '  p += sprintf(p, "\\"aec\\":%u,", s->status.aec);',
      explain: 'ใส่สถานะ AEC Enable',
    },
    {
      code: '  p += sprintf(p, "\\"aec2\\":%u,", s->status.aec2);',
      explain: 'ใส่สถานะ Night Mode',
    },
    {
      code: '  p += sprintf(p, "\\"ae_level\\":%d,", s->status.ae_level);',
      explain: 'ใส่ค่าชดเชยแสง Exposure Level',
    },
    {
      code: '  p += sprintf(p, "\\"agc\\":%u,", s->status.agc);',
      explain: 'ใส่สถานะ AGC',
    },
    {
      code: '  p += sprintf(p, "\\"gainceiling\\":%u,", s->status.gainceiling);',
      explain: 'ใส่ค่า Gainceiling',
    },
    {
      code: '  p += sprintf(p, "\\"bpc\\":%u,", s->status.bpc);',
      explain: 'ใส่สถานะ BPC',
    },
    {
      code: '  p += sprintf(p, "\\"wpc\\":%u,", s->status.wpc);',
      explain: 'ใส่สถานะ WPC',
    },
    {
      code: '  p += sprintf(p, "\\"raw_gma\\":%u,", s->status.raw_gma);',
      explain: 'ใส่สถานะ GMA Enable',
    },
    {
      code: '  p += sprintf(p, "\\"lenc\\":%u,", s->status.lenc);',
      explain: 'ใส่สถานะ Lens Correction',
    },
    {
      code: '  p += sprintf(p, "\\"hmirror\\":%u,", s->status.hmirror);',
      explain: 'ใส่สถานะ H-Mirror',
    },
    {
      code: '  p += sprintf(p, "\\"vflip\\":%u,", s->status.vflip);',
      explain: 'ใส่สถานะ V-Flip',
    },
    {
      code: '  p += sprintf(p, "\\"colorbar\\":%u", s->status.colorbar);',
      explain: 'ใส่สถานะ Color Bar (ตัวสุดท้ายไม่มีจุลภาค)',
    },
    {
      code: '  *p++ = \'}\'; *p++ = 0;',
      explain: 'ปิดปีกกา JSON',
    },
    {
      code: '  add_cors_headers(req);',
      explain: 'แนบ CORS Header',
    },
    {
      code: '  httpd_resp_set_type(req, "application/json");',
      explain: 'บอกเบราว์เซอร์ว่าข้อมูลนี้เป็น JSON',
    },
    {
      code: '  return httpd_resp_send(req, json_response, strlen(json_response));',
      explain: 'ส่งข้อมูลสถานะกลับไปอัปเดตปุ่มทั้งหมดบนหน้าเว็บ',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน status_handler',
    },
    {
      code: 'static esp_err_t xclk_handler(httpd_req_t *req) {',
      explain: 'ฟังก์ชันปรับความถี่สัญญาณนาฬิกา XCLK (/xclk?xclk=20)',
    },
    {
      code: '  if (!is_authorized(req)) return ESP_OK;',
      explain: 'ตรวจ Token',
    },
    {
      code: '  char buf[128]; char xclk_str[16];',
      explain: 'อ่านค่าตัวเลขความถี่ MHz',
    },
    {
      code: '  if (httpd_req_get_url_query_str(req, buf, sizeof(buf)) == ESP_OK && httpd_query_key_value(buf, "xclk", xclk_str, sizeof(xclk_str)) == ESP_OK) {',
      explain: 'ดึงค่า xclk=... จาก URL',
    },
    {
      code: '    sensor_t *s = esp_camera_sensor_get();',
      explain: 'เรียกตัวควบคุมเซนเซอร์',
    },
    {
      code: '    int xclk = atoi(xclk_str);',
      explain: 'แปลงเป็นตัวเลข MHz',
    },
    {
      code: '    s->set_xclk(s, LEDC_TIMER_0, xclk);',
      explain: 'สั่งปรับความถี่ XCLK ใหม่ทันที',
    },
    {
      code: '  }',
      explain: 'จบการอ่านค่า',
    },
    {
      code: '  add_cors_headers(req);',
      explain: 'แนบ CORS Header',
    },
    {
      code: '  return httpd_resp_send(req, "OK", 2);',
      explain: 'ตอบ OK',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน xclk_handler',
    },
    {
      section: 'เริ่มทำงาน HTTP Server พอร์ต 80 และ Stream Server พอร์ต 81',
      code: 'void startCameraServer() {',
      explain: 'ฟังก์ชันที่จะถูกเรียกจาก setup() ในไฟล์ .ino หลัก',
    },
    {
      code: '  httpd_config_t config = HTTPD_DEFAULT_CONFIG();',
      explain: 'ใช้ค่าเริ่มต้นของ HTTP Server (พอร์ต 80)',
    },
    {
      code: '  config.max_uri_handlers = 16;',
      explain: 'เพิ่มจำนวนเส้นทาง URL สูงสุดเป็น 16 เส้นทาง (รองรับทั้ง GET และ OPTIONS)',
    },
    {
      code: '  httpd_uri_t status_uri = { "/status", HTTP_GET, status_handler, NULL };',
      explain: 'ลงทะเบียนเส้นทาง GET /status',
    },
    {
      code: '  httpd_uri_t cmd_uri = { "/control", HTTP_GET, cmd_handler, NULL };',
      explain: 'ลงทะเบียนเส้นทาง GET /control',
    },
    {
      code: '  httpd_uri_t capture_uri = { "/capture", HTTP_GET, capture_handler, NULL };',
      explain: 'ลงทะเบียนเส้นทาง GET /capture',
    },
    {
      code: '  httpd_uri_t xclk_uri = { "/xclk", HTTP_GET, xclk_handler, NULL };',
      explain: 'ลงทะเบียนเส้นทาง GET /xclk',
    },
    {
      code: '  httpd_uri_t opt_status = { "/status", HTTP_OPTIONS, options_handler, NULL };',
      explain: 'ลงทะเบียน Preflight OPTIONS สำหรับ /status',
    },
    {
      code: '  httpd_uri_t opt_cmd = { "/control", HTTP_OPTIONS, options_handler, NULL };',
      explain: 'ลงทะเบียน Preflight OPTIONS สำหรับ /control',
    },
    {
      code: '  httpd_uri_t opt_cap = { "/capture", HTTP_OPTIONS, options_handler, NULL };',
      explain: 'ลงทะเบียน Preflight OPTIONS สำหรับ /capture',
    },
    {
      code: '  httpd_uri_t opt_xclk = { "/xclk", HTTP_OPTIONS, options_handler, NULL };',
      explain: 'ลงทะเบียน Preflight OPTIONS สำหรับ /xclk',
    },
    {
      code: '  if (httpd_start(&camera_httpd, &config) == ESP_OK) {',
      explain: 'เปิดเซิร์ฟเวอร์หลักที่พอร์ต 80 แล้วลงทะเบียนเส้นทางทั้งหมด',
    },
    {
      code: '    httpd_register_uri_handler(camera_httpd, &status_uri);',
      explain: 'เปิดใช้งาน /status',
    },
    {
      code: '    httpd_register_uri_handler(camera_httpd, &cmd_uri);',
      explain: 'เปิดใช้งาน /control',
    },
    {
      code: '    httpd_register_uri_handler(camera_httpd, &capture_uri);',
      explain: 'เปิดใช้งาน /capture',
    },
    {
      code: '    httpd_register_uri_handler(camera_httpd, &xclk_uri);',
      explain: 'เปิดใช้งาน /xclk',
    },
    {
      code: '    httpd_register_uri_handler(camera_httpd, &opt_status);',
      explain: 'เปิดใช้งาน OPTIONS /status',
    },
    {
      code: '    httpd_register_uri_handler(camera_httpd, &opt_cmd);',
      explain: 'เปิดใช้งาน OPTIONS /control',
    },
    {
      code: '    httpd_register_uri_handler(camera_httpd, &opt_cap);',
      explain: 'เปิดใช้งาน OPTIONS /capture',
    },
    {
      code: '    httpd_register_uri_handler(camera_httpd, &opt_xclk);',
      explain: 'เปิดใช้งาน OPTIONS /xclk',
    },
    {
      code: '  }',
      explain: 'จบการเปิดเซิร์ฟเวอร์พอร์ต 80',
    },
    {
      code: '  httpd_uri_t stream_uri = { "/stream", HTTP_GET, stream_handler, NULL };',
      explain: 'ลงทะเบียนเส้นทาง GET /stream สำหรับพอร์ต 81',
    },
    {
      code: '  config.server_port += 1; config.ctrl_port += 1;',
      explain: 'เลื่อนพอร์ตเซิร์ฟเวอร์ชุดที่ 2 เป็นพอร์ต 81 เพื่อไม่ให้สตรีมวิดีโอไปบล็อกปุ่มควบคุม',
    },
    {
      code: '  if (httpd_start(&stream_httpd, &config) == ESP_OK) {',
      explain: 'เปิดเซิร์ฟเวอร์สตรีมที่พอร์ต 81',
    },
    {
      code: '    httpd_register_uri_handler(stream_httpd, &stream_uri);',
      explain: 'เปิดใช้งาน /stream',
    },
    {
      code: '  }',
      explain: 'จบการเปิดเซิร์ฟเวอร์พอร์ต 81',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน startCameraServer()',
    },
  ];
}

export function generateRenderYamlLines(): AnnotatedLine[] {
  return [
    {
      section: 'ไฟล์ render.yaml — วางไว้ในโฟลเดอร์หลักของโปรเจกต์บน GitHub เพื่อ Deploy เป็น Web Service',
      code: 'services:',
      explain: 'ประกาศรายการบริการที่จะรันบน Render.com',
    },
    {
      code: '  - type: web',
      explain: 'เลือกใช้แบบ Web Service (รัน Node.js Express + API หลังบ้านได้ครบ ไม่ใช่ Static Site)',
    },
    {
      code: '    name: ov5640-parking-studio',
      explain: 'ชื่อบริการบน Render (สามารถเปลี่ยนเป็นชื่อเว็บที่คุณต้องการได้)',
    },
    {
      code: '    runtime: node',
      explain: 'ใช้สภาพแวดล้อม Node.js เพื่อรันทั้งหน้าเว็บและระบบรับลิงก์กล้องอัตโนมัติ',
    },
    {
      code: '    plan: free',
      explain: 'ใช้แพ็กเกจฟรี 100% ไม่ต้องเสียค่าบริการรายเดือน',
    },
    {
      code: '    buildCommand: npm install --include=dev --legacy-peer-deps && npm run build',
      explain: 'คำสั่งติดตั้งไลบรารี (รวม devDependencies และแก้ peer conflict บน Render) แล้วคอมไพล์หน้าเว็บ',
    },
    {
      code: '    startCommand: npm start',
      explain: 'คำสั่งเปิดเซิร์ฟเวอร์ Express เพื่อเสิร์ฟหน้าเว็บและ API หลังบ้าน',
    },
    {
      code: '    healthCheckPath: /api/health',
      explain: 'เส้นทางให้ Render ตรวจสอบว่าเซิร์ฟเวอร์ตื่นและพร้อมใช้งานแล้ว',
    },
    {
      code: '    envVars:',
      explain: 'กำหนดตัวแปร Environment Variables ที่จำเป็นในระบบ',
    },
    {
      code: '      - key: NODE_ENV',
      explain: 'เปิดโหมด Production เพื่อให้โหลดหน้าเว็บที่ Build แล้วได้เร็วที่สุด',
    },
    {
      code: '        value: production',
      explain: 'ค่าของ NODE_ENV สำหรับเซิร์ฟเวอร์จริง',
    },
    {
      code: '      - key: NODE_VERSION',
      explain: 'บังคับใช้ Node.js เวอร์ชัน 24 ที่รองรับ Firebase 13 และรัน server.ts ได้โดยตรง',
    },
    {
      code: '        value: 24.12.0',
      explain: 'เวอร์ชัน Node.js ที่เข้ากันได้กับไลบรารีทั้งหมด',
    },
    {
      code: '      - key: GEMINI_API_KEY',
      explain: 'คีย์สำหรับระบบ AI สแกนพื้นที่ 60 วินาที (ไปกรอกในหน้า Render Dashboard)',
    },
    {
      code: '        sync: false',
      explain: 'ไม่เก็บคีย์จริงลงใน GitHub เพื่อความปลอดภัยสูงสุด',
    },
    {
      code: '      - key: BRIDGE_SYNC_SECRET',
      explain: 'รหัสจับคู่สำหรับให้โปรแกรม Bridge อัปเดตลิงก์กล้องขึ้นเว็บอัตโนมัติ',
    },
    {
      code: '        sync: false',
      explain: 'ไปตั้งค่ารหัสเดียวกับในไฟล์ tunnel_bridge.mjs ที่หน้า Render Dashboard',
    },
  ];
}

export function generateBridgeScriptLines(config: ExportConfig): AnnotatedLine[] {
  const ip = escapeJsString(config.espLocalIp || '192.168.1.137');
  const port = Number(config.bridgePort) || 8080;
  const token = escapeJsString(config.apiToken || '');
  const webServiceUrl = escapeJsString((config.webServiceUrl || '').replace(/\/+$/, ''));
  const bridgeSecret = escapeJsString(config.bridgeSyncSecret || '');
  const stationName = escapeJsString(config.cameraTitle || 'OV5640 Smart Parking');

  return [
    {
      section: '1. ตัวเชื่อมอัจฉริยะ (รวมพอร์ต + สแกนหา IP อัตโนมัติ + เปิด Tunnel + ส่งลิงก์ขึ้นเว็บ)',
      code: "import http from 'node:http';",
      explain: 'โมดูล HTTP มาตรฐานของ Node.js ใช้สร้าง Proxy รวมพอร์ต 80 + 81 (ไม่ต้องลงแพ็กเกจเพิ่ม)',
    },
    {
      code: "import os from 'node:os';",
      explain: 'ใช้อ่านวง IP Wi-Fi ปัจจุบันของคอม (เช่น Wi-Fi บ้าน หรือ PSUWIT WIFI) เพื่อสแกนหาบอร์ดอัตโนมัติ',
    },
    {
      code: "import { spawn } from 'node:child_process';",
      explain: 'ใช้เปิดโปรแกรม cloudflared อัตโนมัติและอ่านลิงก์ .trycloudflare.com ทันทีที่ได้มา',
    },
    {
      code: `const DEFAULT_ESP_HOST = '${ip}';`,
      explain: 'IP สำรองของกล้อง (ถ้าย้าย Wi-Fi แล้วเลขเปลี่ยน ระบบจะสแกนหาเลขใหม่ให้เองทันที)',
    },
    {
      code: "const MDNS_HOST = 'ov5640-cam.local';",
      explain: 'ชื่อ mDNS ของกล้อง (กรณีแฟลชโค้ดใหม่ที่มี mDNS)',
    },
    {
      code: `const LISTEN_PORT = ${port};`,
      explain: 'พอร์ตกลางบนคอมสำหรับรวม /stream (81) และคำสั่งควบคุม (80) เข้าด้วยกัน',
    },
    {
      code: `const REQUIRED_TOKEN = '${token}';`,
      explain: 'รหัส Token ลับสำหรับป้องกันคนนอกเข้าดูสตรีมตรงๆ (เว้นว่างได้)',
    },
    {
      code: `const WEB_SERVICE_URL = '${webServiceUrl}';`,
      explain: 'URL ของหน้าเว็บหลัก (Render Web Service หรือ AI Studio) ที่จะส่งลิงก์กล้องไปอัปเดตอัตโนมัติ',
    },
    {
      code: `const BRIDGE_SYNC_SECRET = '${bridgeSecret}';`,
      explain: 'รหัสจับคู่ลับ (ต้องตรงกับ BRIDGE_SYNC_SECRET บนเซิร์ฟเวอร์ หรือที่กด Claim ในหน้า Export)',
    },
    {
      code: `const STATION_NAME = '${stationName}';`,
      explain: 'ชื่อจุดติดตั้งกล้องที่จะส่งไปแสดงบนเว็บ',
    },
    {
      section: '2. สถานะของกล้องและลิงก์ Cloudflare Tunnel ปัจจุบัน',
      code: 'let activeEspHost = DEFAULT_ESP_HOST;',
      explain: 'เก็บ IP ล่าสุดที่ติดต่อกล้อง OV5640 สำเร็จ',
    },
    {
      code: 'let currentTunnelUrl = "";',
      explain: 'เก็บลิงก์ https://....trycloudflare.com ล่าสุดที่ cloudflared สร้างให้',
    },
    {
      code: 'let isScanning = false;',
      explain: 'ตัวกันไม่ให้สแกน IP ซ้ำซ้อนพร้อมกันหลายรอบ',
    },
    {
      section: '3. ฟังก์ชันตรวจสอบและสแกนหา IP กล้องใน Wi-Fi ปัจจุบันอัตโนมัติ',
      code: 'function probeCamera(host, timeoutMs = 1100) {',
      explain: 'ทดลองยิงคำขอไปที่ /status ของ IP เป้าหมายเพื่อดูว่าเป็นกล้อง OV5640 จริงหรือไม่',
    },
    {
      code: '  return new Promise((resolve) => {',
      explain: 'คืนผลลัพธ์เป็น Promise (true = เจอกล้อง, false = ไม่ใช่)',
    },
    {
      code: '    const tokenQuery = REQUIRED_TOKEN ? `?token=${encodeURIComponent(REQUIRED_TOKEN)}` : "";',
      explain: 'แนบ ?token=... ถ้ามีการตั้งรหัสไว้',
    },
    {
      code: '    const req = http.get({ hostname: host, port: 80, path: `/status${tokenQuery}`, timeout: timeoutMs }, (res) => {',
      explain: 'เรียกพอร์ต 80 /status ของบอร์ด',
    },
    {
      code: '      let raw = "";',
      explain: 'ตัวแปรสะสมข้อความ JSON ที่กล้องตอบกลับมา',
    },
    {
      code: '      res.on("data", (chunk) => { if (raw.length < 4096) raw += chunk.toString(); });',
      explain: 'อ่านข้อมูลตอบกลับไม่เกิน 4KB',
    },
    {
      code: '      res.on("end", () => {',
      explain: 'เมื่อรับข้อมูลครบแล้ว ให้เช็กว่าเป็น JSON ของกล้อง OV5640 จริงหรือไม่',
    },
    {
      code: '        try {',
      explain: 'เริ่มแปลงข้อความเป็น JSON',
    },
    {
      code: '          const parsed = JSON.parse(raw);',
      explain: 'แปลงข้อมูลสถานะกล้อง',
    },
    {
      code: '          resolve(Boolean(parsed && ("framesize" in parsed) && ("xclk" in parsed)));',
      explain: 'ถ้ายืนยันว่ามีฟิลด์ framesize และ xclk แสดงว่าเป็นกล้อง OV5640 ของเราแน่นอน!',
    },
    {
      code: '        } catch { resolve(false); }',
      explain: 'ถ้าไม่ใช่ JSON กล้องให้ตอบ false',
    },
    {
      code: '      });',
      explain: 'จบ event end',
    },
    {
      code: '    });',
      explain: 'จบ http.get',
    },
    {
      code: '    req.on("timeout", () => { req.destroy(); resolve(false); });',
      explain: 'ถ้าช้าเกิน 1.1 วินาที ให้ตัดสายทันทีเพื่อสแกนทั้งวงแลนได้เร็วภายใน 2–3 วิ',
    },
    {
      code: '    req.on("error", () => resolve(false));',
      explain: 'ถ้าติดต่อไม่ได้ให้ข้ามไป IP ถัดไป',
    },
    {
      code: '  });',
      explain: 'จบ Promise',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน probeCamera',
    },
    {
      code: 'function getLocalSubnets() {',
      explain: 'ดึงวง IP ที่คอมพิวเตอร์กำลังเชื่อมต่ออยู่ (เช่น 192.168.1.x หรือ 10.x.x.x ที่โรงเรียน)',
    },
    {
      code: '  const subnets = new Set();',
      explain: 'เก็บรายชื่อวงแลนแบบไม่ซ้ำ',
    },
    {
      code: '  const ifaces = os.networkInterfaces();',
      explain: 'อ่านการ์ดเครือข่ายทั้งหมดในเครื่อง (Wi-Fi / LAN / Hotspot)',
    },
    {
      code: '  for (const list of Object.values(ifaces)) {',
      explain: 'วนเช็กการ์ดเครือข่ายทีละตัว',
    },
    {
      code: '    for (const info of list || []) {',
      explain: 'อ่านรายการ IP ของการ์ดนั้นๆ',
    },
    {
      code: '      if (info.family === "IPv4" && !info.internal) {',
      explain: 'เอาเฉพาะ IPv4 ที่ใช้งานจริง (ข้าม 127.0.0.1)',
    },
    {
      code: '        const parts = info.address.split(".");',
      explain: 'แยกเลข IP 4 ชุด',
    },
    {
      code: '        if (parts.length === 4) subnets.add(`${parts[0]}.${parts[1]}.${parts[2]}`);',
      explain: 'จำเลข 3 ชุดแรกไว้สแกนตั้งแต่ .1 ถึง .254',
    },
    {
      code: '      }',
      explain: 'จบเงื่อนไข IPv4',
    },
    {
      code: '    }',
      explain: 'จบลูปการ์ด',
    },
    {
      code: '  }',
      explain: 'จบลูปรวม',
    },
    {
      code: '  return [...subnets];',
      explain: 'คืนรายการวงแลนทั้งหมดในเครื่อง',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน getLocalSubnets',
    },
    {
      code: 'async function discoverCameraIp() {',
      explain: 'ค้นหา IP กล้องอัตโนมัติ (mDNS -> IP เดิม -> สแกนวง Wi-Fi ปัจจุบัน)',
    },
    {
      code: '  if (isScanning) return activeEspHost;',
      explain: 'ถ้ากำลังสแกนอยู่แล้ว ให้รอผลเดิม',
    },
    {
      code: '  isScanning = true;',
      explain: 'ล็อกสถานะกำลังสแกน',
    },
    {
      code: '  try {',
      explain: 'เริ่มค้นหากล้องตามลำดับความเร็ว',
    },
    {
      code: '    for (const quickHost of [activeEspHost, MDNS_HOST, DEFAULT_ESP_HOST]) {',
      explain: 'ลองเช็ก IP ล่าสุด, ov5640-cam.local และ IP ค่าเริ่มต้นก่อน (เร็วสุด)',
    },
    {
      code: '      if (quickHost && await probeCamera(quickHost, 900)) {',
      explain: 'ถ้าพบกล้องตอบกลับ',
    },
    {
      code: '        if (activeEspHost !== quickHost) console.log(`[Discovery] พบกล้องที่ ${quickHost}`);',
      explain: 'แจ้งในหน้าจอดำเมื่อสลับ IP สำเร็จ',
    },
    {
      code: '        activeEspHost = quickHost;',
      explain: 'อัปเดต IP ปลายทางทันที',
    },
    {
      code: '        return quickHost;',
      explain: 'คืนค่า IP ที่ใช้งานได้',
    },
    {
      code: '      }',
      explain: 'จบเช็กแบบเร็ว',
    },
    {
      code: '    }',
      explain: 'จบการเช็กกลุ่มหลัก',
    },
    {
      code: '    const subnets = getLocalSubnets();',
      explain: 'ถ้ายังไม่เจอ แสดงว่าเพิ่งย้าย Wi-Fi (เช่น ไป PSUWIT WIFI) ให้ดึงวงแลนใหม่มาสแกนเลย',
    },
    {
      code: '    console.log(`[Discovery] กำลังสแกนหากล้องในวง Wi-Fi: ${subnets.join(", ")}...`);',
      explain: 'แจ้งผู้ใช้ว่ากำลังสแกนหากล้องใน Wi-Fi ใหม่',
    },
    {
      code: '    for (const prefix of subnets) {',
      explain: 'วนทีละวงแลนที่คอมเชื่อมต่ออยู่',
    },
    {
      code: '      const candidates = Array.from({ length: 254 }, (_, i) => `${prefix}.${i + 1}`);',
      explain: 'สร้างรายการ IP ตั้งแต่ .1 ถึง .254',
    },
    {
      code: '      for (let i = 0; i < candidates.length; i += 32) {',
      explain: 'สแกนทีละ 32 เครื่องพร้อมกันเพื่อความเร็วสูงสุด (~2 วินาทีเสร็จ)',
    },
    {
      code: '        const batch = candidates.slice(i, i + 32);',
      explain: 'แบ่งชุดละ 32 IP',
    },
    {
      code: '        const results = await Promise.all(batch.map(async (ip) => (await probeCamera(ip, 700)) ? ip : null));',
      explain: 'ยิงเช็กพร้อมกันทั้ง 32 IP',
    },
    {
      code: '        const found = results.find(Boolean);',
      explain: 'ดูว่ามี IP ไหนตอบกลับเป็นกล้อง OV5640 บ้าง',
    },
    {
      code: '        if (found) {',
      explain: 'ถ้าเจอกล้องแล้ว!',
    },
    {
      code: '          console.log(`[Discovery] เจอกล้อง OV5640 บน Wi-Fi ใหม่ที่ IP: ${found}`);',
      explain: 'แสดง IP ใหม่ที่หาเจอให้อัตโนมัติ',
    },
    {
      code: '          activeEspHost = found;',
      explain: 'อัปเดตตัว Proxy ให้ชี้ไป IP ใหม่ทันที',
    },
    {
      code: '          return found;',
      explain: 'หยุดสแกนแล้วคืนค่า IP ทันที',
    },
    {
      code: '        }',
      explain: 'จบการเช็กชุดนี้',
    },
    {
      code: '      }',
      explain: 'จบลูปชุด 32 IP',
    },
    {
      code: '    }',
      explain: 'จบลูปวงแลน',
    },
    {
      code: '    console.log("[Discovery] ยังไม่พบกล้องในวง Wi-Fi นี้ (ตรวจว่าบอร์ดเปิดไฟและอยู่ Wi-Fi เดียวกับคอม)");',
      explain: 'แจ้งเตือนกรณีไม่พบกล้องใน Wi-Fi เดียวกัน',
    },
    {
      code: '    return activeEspHost;',
      explain: 'คืนค่าเดิมไว้ก่อน',
    },
    {
      code: '  } finally {',
      explain: 'ปลดล็อกสถานะสแกนเสมอ',
    },
    {
      code: '    isScanning = false;',
      explain: 'พร้อมสแกนรอบถัดไปได้',
    },
    {
      code: '  }',
      explain: 'จบ finally',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน discoverCameraIp',
    },
    {
      section: '4. ฟังก์ชันส่งลิงก์ Cloudflare Tunnel ล่าสุดขึ้นหน้าเว็บอัตโนมัติ',
      code: 'async function syncTunnelToWeb() {',
      explain: 'ส่งลิงก์ .trycloudflare.com ปัจจุบันไปบันทึกที่เซิร์ฟเวอร์เว็บเพื่อให้ผู้ชมเห็นภาพทันที',
    },
    {
      code: '  if (!currentTunnelUrl || !WEB_SERVICE_URL || !BRIDGE_SYNC_SECRET) return;',
      explain: 'ข้ามถ้ายังไม่มีลิงก์ Tunnel หรือยังไม่ได้กรอก Web Service URL / Bridge Sync Key',
    },
    {
      code: '  try {',
      explain: 'ส่งคำขอแบบ HTTPS/HTTP ไปยัง /api/bridge/register',
    },
    {
      code: '    const res = await fetch(`${WEB_SERVICE_URL}/api/bridge/register`, {',
      explain: 'ส่งลิงก์ล่าสุดไปอัปเดตที่เซิร์ฟเวอร์กลาง',
    },
    {
      code: '      method: "POST",',
      explain: 'ใช้ Method POST',
    },
    {
      code: '      headers: {',
      explain: 'แนบชนิดข้อมูล JSON และรหัสยืนยันตัวตน x-bridge-secret',
    },
    {
      code: '        "Content-Type": "application/json",',
      explain: 'ระบุรูปแบบข้อมูล JSON',
    },
    {
      code: '        "x-bridge-secret": BRIDGE_SYNC_SECRET,',
      explain: 'ส่งรหัสลับให้เซิร์ฟเวอร์ตรวจ (กันคนนอกแอบปลอมลิงก์กล้อง)',
    },
    {
      code: '      },',
      explain: 'จบ headers',
    },
    {
      code: '      body: JSON.stringify({',
      explain: 'แนบลิงก์ Tunnel, IP กล้อง และชื่อจุดติดตั้ง',
    },
    {
      code: '        tunnelUrl: currentTunnelUrl,',
      explain: 'ลิงก์ Cloudflare Tunnel ล่าสุด',
    },
    {
      code: '        espLocalIp: activeEspHost,',
      explain: 'IP ภายในวง Wi-Fi ของกล้องตอนนี้',
    },
    {
      code: '        stationName: STATION_NAME,',
      explain: 'ชื่อกล้องที่ตั้งไว้',
    },
    {
      code: '      }),',
      explain: 'จบ body',
    },
    {
      code: '    });',
      explain: 'รอผลตอบกลับจากเซิร์ฟเวอร์',
    },
    {
      code: '    if (res.ok) {',
      explain: 'ถ้าเซิร์ฟเวอร์รับลิงก์สำเร็จ',
    },
    {
      code: '      console.log(`[Auto-Sync] อัปเดตลิงก์กล้องขึ้นเว็บสำเร็จ -> ${currentTunnelUrl}`);',
      explain: 'แจ้งในหน้าจอดำว่าเว็บหลักเชื่อมกล้องปัจจุบันเรียบร้อย ผู้ชมเปิดดูได้เลยไม่ต้องกรอก URL!',
    },
    {
      code: '    } else {',
      explain: 'กรณีรหัสจับคู่ไม่ตรงหรือเซิร์ฟเวอร์ปฏิเสธ',
    },
    {
      code: '      const errTxt = await res.text();',
      explain: 'อ่านสาเหตุจากเซิร์ฟเวอร์',
    },
    {
      code: '      console.warn(`[Auto-Sync] ส่งลิงก์ไม่สำเร็จ (${res.status}): ${errTxt}`);',
      explain: 'พิมพ์แจ้งเตือนเพื่อให้แก้รหัส BRIDGE_SYNC_SECRET ให้ตรงกัน',
    },
    {
      code: '    }',
      explain: 'จบการตรวจผล',
    },
    {
      code: '  } catch (err) {',
      explain: 'กรณีเว็บกำลังตื่น (Render Free Cold Start 30 วิ) หรือเน็ตสะดุดชั่วคราว',
    },
    {
      code: '    console.warn(`[Auto-Sync] ติดต่อเว็บหลักไม่ได้ชั่วคราว: ${err.message} (จะลองใหม่ทุก 30 วิ)`);',
      explain: 'แจ้งสถานะและระบบจะลองส่งซ้ำให้อัตโนมัติในรอบถัดไป',
    },
    {
      code: '  }',
      explain: 'จบ try/catch',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน syncTunnelToWeb',
    },
    {
      section: '5. ตัวกระจายสตรีมหลายจอพร้อมกัน (1 กล้อง -> ดูได้ไม่จำกัดจอ + กู้สตรีมอัตโนมัติ)',
      code: 'const JPEG_SOI = Buffer.from([0xff, 0xd8]);',
      explain: 'รหัสหัวไฟล์ภาพ JPEG มาตรฐาน (Start Of Image) ใช้ตัดแบ่งเฟรมภาพให้สมบูรณ์ทุกเฟรม',
    },
    {
      code: 'const JPEG_EOI = Buffer.from([0xff, 0xd9]);',
      explain: 'รหัสท้ายไฟล์ภาพ JPEG (End Of Image)',
    },
    {
      code: 'const streamClients = new Set();',
      explain: 'เก็บรายชื่อทุกหน้าจอ/มือถือที่กำลังเปิดดูกล้องสดพร้อมกัน (รองรับ 2–20 จอพร้อมกันไม่จอดำ)',
    },
    {
      code: 'let upstreamReq = null;',
      explain: 'ท่อเชื่อมต่อหลักเพียงท่อเดียวจาก Bridge ไปยังพอร์ต 81 ของบอร์ด ESP32-S3',
    },
    {
      code: 'let upstreamBuffer = Buffer.alloc(0);',
      explain: 'บัฟเฟอร์พักข้อมูลภาพที่ทยอยวิ่งเข้ามาจากกล้องก่อนประกอบเป็นเฟรม',
    },
    {
      code: 'let latestJpegFrame = null;',
      explain: 'เก็บภาพเฟรมล่าสุดไว้ใน RAM เพื่อให้จอที่ 2, 3 เปิดปุ๊บเห็นภาพทันทีในเสี้ยววินาที',
    },
    {
      code: 'let latestJpegAt = 0;',
      explain: 'เวลาล่าสุดที่ได้รับภาพจากกล้อง',
    },
    {
      code: 'let upstreamLastFrameAt = 0;',
      explain: 'ใช้ตรวจจับว่าสตรีมต้นทางค้างหรือหลุดหรือไม่เพื่อกู้คืนอัตโนมัติ',
    },
    {
      code: 'let upstreamCloseTimer = null;',
      explain: 'ตัวหน่วงปิดท่อกล้อง 8 วินาทีหลังผู้ชมคนสุดท้ายออก (กันจอกระพริบเวลากดรีเฟรช)',
    },
    {
      code: 'let upstreamReconnectTimer = null;',
      explain: 'ตัวจับเวลาต่อกล้องใหม่อัตโนมัติเมื่อสตรีมสะดุด',
    },
    {
      code: 'function writeFrameToClient(clientRes, jpegBuf) {',
      explain: 'ส่งภาพ 1 เฟรมให้ผู้ชม 1 ราย พร้อมตัวกันค้างสำหรับเครื่องที่เน็ตช้า',
    },
    {
      code: '  if (!clientRes || clientRes.destroyed || clientRes.writableEnded) return false;',
      explain: 'ข้ามถ้าหน้าต่างผู้ชมปิดไปแล้ว',
    },
    {
      code: '  if (clientRes.writableLength > 512 * 1024) return true;',
      explain: 'ถ้าผู้ชมรายนี้เน็ตช้าและยังรับเฟรมเก่าไม่หมด ให้ข้ามเฟรมกลางคันเฉพาะเครื่องนั้น ไม่ดึงจออื่นช้าตาม',
    },
    {
      code: '  const header = Buffer.from(`\\r\\n--ov5640frame\\r\\nContent-Type: image/jpeg\\r\\nContent-Length: ${jpegBuf.length}\\r\\n\\r\\n`);',
      explain: 'สร้างส่วนหัว MJPEG ของเฟรมภาพปัจจุบัน',
    },
    {
      code: '  try {',
      explain: 'ส่งข้อมูลภาพออกไปอย่างปลอดภัย',
    },
    {
      code: '    clientRes.write(header);',
      explain: 'ส่งส่วนหัวเฟรม',
    },
    {
      code: '    clientRes.write(jpegBuf);',
      explain: 'ส่งข้อมูลภาพ JPEG',
    },
    {
      code: '    return true;',
      explain: 'ส่งสำเร็จ',
    },
    {
      code: '  } catch {',
      explain: 'กรณีผู้ชมตัดการเชื่อมต่อกะทันหัน',
    },
    {
      code: '    return false;',
      explain: 'แจ้งให้ลบผู้ชมรายนี้ออกจากรายการ',
    },
    {
      code: '  }',
      explain: 'จบ writeFrameToClient',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน',
    },
    {
      code: 'function broadcastJpegFrame(jpegBuf) {',
      explain: 'กระจายเฟรมภาพล่าสุดไปยังทุกหน้าจอที่เปิดดูอยู่พร้อมกัน',
    },
    {
      code: '  latestJpegFrame = Buffer.from(jpegBuf);',
      explain: 'จำภาพล่าสุดไว้ใน RAM',
    },
    {
      code: '  latestJpegAt = Date.now();',
      explain: 'บันทึกเวลาของภาพล่าสุด',
    },
    {
      code: '  upstreamLastFrameAt = latestJpegAt;',
      explain: 'อัปเดตสถานะว่าท่อหลักจาก ESP32 ยังส่งภาพต่อเนื่องปกติ',
    },
    {
      code: '  for (const clientRes of streamClients) {',
      explain: 'วนส่งภาพเดียวกันไปยังทุกหน้าจอ',
    },
    {
      code: '    if (!writeFrameToClient(clientRes, latestJpegFrame)) {',
      explain: 'ถ้าส่งไม่ได้ให้ลบจอนั้นออกจากรายการ',
    },
    {
      code: '      streamClients.delete(clientRes);',
      explain: 'ลบผู้ชมที่ปิดหน้าเว็บแล้ว',
    },
    {
      code: '    }',
      explain: 'จบการส่งรายจอ',
    },
    {
      code: '  }',
      explain: 'จบการกระจายภาพ',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน broadcastJpegFrame',
    },
    {
      code: 'function extractAndBroadcastFrames() {',
      explain: 'แกะเฟรมภาพ JPEG ที่สมบูรณ์ทีละใบจากสตรีมของ ESP32-S3',
    },
    {
      code: '  while (true) {',
      explain: 'วนแกะจนกว่าจะหมดเฟรมที่รับมาครบแล้ว',
    },
    {
      code: '    const soiIdx = upstreamBuffer.indexOf(JPEG_SOI);',
      explain: 'หาจุดเริ่มต้นของภาพ JPEG (0xFF 0xD8)',
    },
    {
      code: '    if (soiIdx === -1) {',
      explain: 'ถ้ายังไม่เจอจุดเริ่มต้นภาพ',
    },
    {
      code: '      if (upstreamBuffer.length > 2048) upstreamBuffer = upstreamBuffer.subarray(-256);',
      explain: 'ตัดขยะส่วนเกินทิ้งเพื่อไม่ให้กิน RAM',
    },
    {
      code: '      break;',
      explain: 'รอรับข้อมูลชุดถัดไป',
    },
    {
      code: '    }',
      explain: 'จบกรณีไม่เจอ SOI',
    },
    {
      code: '    const headerTxt = upstreamBuffer.toString("latin1", Math.max(0, soiIdx - 160), soiIdx);',
      explain: 'อ่านส่วนหัวก่อนหน้าเพื่อดูค่า Content-Length ที่กล้องส่งมา',
    },
    {
      code: '    const lenMatch = headerTxt.match(/Content-Length:\\s*(\\d+)/i);',
      explain: 'ดึงขนาดไฟล์ภาพเป็นไบต์',
    },
    {
      code: '    if (lenMatch) {',
      explain: 'ถ้ารู้ขนาดภาพที่แน่นอน (แม่นยำ 100%)',
    },
    {
      code: '      const expectedLen = Number(lenMatch[1]);',
      explain: 'แปลงขนาดเป็นตัวเลข',
    },
    {
      code: '      if (expectedLen > 500 && expectedLen < 2500000) {',
      explain: 'ตรวจสอบว่าขนาดภาพสมเหตุสมผล',
    },
    {
      code: '        if (upstreamBuffer.length < soiIdx + expectedLen) break;',
      explain: 'ถ้าข้อมูลยังมาไม่ครบทั้งเฟรม ให้รอ chunk ถัดไปก่อน',
    },
    {
      code: '        const frame = upstreamBuffer.subarray(soiIdx, soiIdx + expectedLen);',
      explain: 'ตัดเฉพาะข้อมูลภาพทั้งเฟรมออกมา',
    },
    {
      code: '        upstreamBuffer = upstreamBuffer.subarray(soiIdx + expectedLen);',
      explain: 'เลื่อนบัฟเฟอร์ไปยังเฟรมถัดไป',
    },
    {
      code: '        broadcastJpegFrame(frame);',
      explain: 'กระจายภาพขึ้นทุกหน้าจอ!',
    },
    {
      code: '        continue;',
      explain: 'ตรวจดูว่ามีเฟรมถัดไปค้างอยู่ในบัฟเฟอร์อีกไหม',
    },
    {
      code: '      }',
      explain: 'จบเช็กขนาดภาพ',
    },
    {
      code: '    }',
      explain: 'จบกรณีมี Content-Length',
    },
    {
      code: '    const eoiIdx = upstreamBuffer.indexOf(JPEG_EOI, soiIdx + 2);',
      explain: 'กรณีสำรอง: หาจุดสิ้นสุดภาพ JPEG (0xFF 0xD9)',
    },
    {
      code: '    if (eoiIdx === -1) break;',
      explain: 'รอข้อมูลจนกว่าจะเจอท้ายภาพ',
    },
    {
      code: '    const frame = upstreamBuffer.subarray(soiIdx, eoiIdx + 2);',
      explain: 'ตัดเฟรมภาพตามหัวและท้าย JPEG',
    },
    {
      code: '    upstreamBuffer = upstreamBuffer.subarray(eoiIdx + 2);',
      explain: 'เลื่อนบัฟเฟอร์ไปยังส่วนที่เหลือ',
    },
    {
      code: '    broadcastJpegFrame(frame);',
      explain: 'กระจายภาพขึ้นทุกหน้าจอ!',
    },
    {
      code: '  }',
      explain: 'จบลูปแกะเฟรม',
    },
    {
      code: '  if (upstreamBuffer.length > 3000000) upstreamBuffer = Buffer.alloc(0);',
      explain: 'ป้องกันบัฟเฟอร์โตเกิน 3MB หากสัญญาณกล้องขาดช่วง',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน extractAndBroadcastFrames',
    },
    {
      code: 'function stopUpstreamStream() {',
      explain: 'ปิดท่อเชื่อมต่อหลักกับกล้องอย่างสะอาด',
    },
    {
      code: '  if (upstreamReq) {',
      explain: 'ถ้ามีท่อเปิดอยู่',
    },
    {
      code: '    try { upstreamReq.destroy(); } catch {}',
      explain: 'ตัดการเชื่อมต่อเพื่อคืน socket ให้ ESP32',
    },
    {
      code: '    upstreamReq = null;',
      explain: 'ล้างสถานะท่อหลัก',
    },
    {
      code: '  }',
      explain: 'จบเงื่อนไข',
    },
    {
      code: '  upstreamBuffer = Buffer.alloc(0);',
      explain: 'ล้างบัฟเฟอร์ค้าง',
    },
    {
      code: '}',
      explain: 'จบ stopUpstreamStream',
    },
    {
      code: 'function scheduleUpstreamReconnect(delayMs = 1500) {',
      explain: 'สั่งต่อสตรีมกล้องใหม่อัตโนมัติโดยไม่ต้องปิดเปิด start_tunnel.bat ใหม่',
    },
    {
      code: '  if (upstreamReconnectTimer || streamClients.size === 0) return;',
      explain: 'ไม่ทำซ้ำถ้ากำลังรอต่อใหม่ หรือไม่มีคนดูแล้ว',
    },
    {
      code: '  upstreamReconnectTimer = setTimeout(async () => {',
      explain: 'หน่วงสั้นๆ ก่อนลองต่อใหม่',
    },
    {
      code: '    upstreamReconnectTimer = null;',
      explain: 'เคลียร์ตัวจับเวลา',
    },
    {
      code: '    if (streamClients.size === 0) return;',
      explain: 'ถ้าผู้ชมปิดหมดแล้วไม่ต้องต่อ',
    },
    {
      code: '    await discoverCameraIp();',
      explain: 'สแกนเช็ก IP กล้องล่าสุดก่อนต่อใหม่',
    },
    {
      code: '    ensureUpstreamStream();',
      explain: 'เปิดท่อสตรีมหลักใหม่ทันที',
    },
    {
      code: '  }, delayMs);',
      explain: 'กำหนดระยะหน่วง',
    },
    {
      code: '}',
      explain: 'จบ scheduleUpstreamReconnect',
    },
    {
      code: 'function ensureUpstreamStream() {',
      explain: 'เปิดท่อเชื่อมต่อ ESP32-S3 พอร์ต 81 เพียง 1 ท่อกลางสำหรับผู้ชมทุกเครื่อง',
    },
    {
      code: '  if (upstreamCloseTimer) { clearTimeout(upstreamCloseTimer); upstreamCloseTimer = null; }',
      explain: 'ยกเลิกการปิดท่อชั่วคราวเมื่อมีคนกลับมาดู',
    },
    {
      code: '  if (upstreamReq) return;',
      explain: 'ถ้ามีท่อสตรีมเปิดอยู่แล้ว ใช้ท่อเดิมร่วมกันทุกจอทันที!',
    },
    {
      code: '  const streamPath = REQUIRED_TOKEN ? `/stream?token=${encodeURIComponent(REQUIRED_TOKEN)}` : "/stream";',
      explain: 'แนบ Token ถ้าตั้งรหัสไว้',
    },
    {
      code: '  upstreamLastFrameAt = Date.now();',
      explain: 'รีเซ็ตเวลาจับค้าง',
    },
    {
      code: '  upstreamBuffer = Buffer.alloc(0);',
      explain: 'เริ่มบัฟเฟอร์ใหม่',
    },
    {
      code: '  const req = http.request({ hostname: activeEspHost, port: 81, path: streamPath, method: "GET" }, (espRes) => {',
      explain: 'เชื่อมต่อไปยัง /stream พอร์ต 81 ของกล้องเพียงครั้งเดียว',
    },
    {
      code: '    if ((espRes.statusCode || 500) >= 400) {',
      explain: 'ถ้ากล้องตอบ error',
    },
    {
      code: '      espRes.resume();',
      explain: 'ล้างข้อมูลค้าง',
    },
    {
      code: '      if (upstreamReq === req) upstreamReq = null;',
      explain: 'ปลดล็อกท่อหลัก',
    },
    {
      code: '      scheduleUpstreamReconnect(2000);',
      explain: 'ลองต่อใหม่อัตโนมัติใน 2 วินาที',
    },
    {
      code: '      return;',
      explain: 'จบการทำงานรอบนี้',
    },
    {
      code: '    }',
      explain: 'จบเช็ก status',
    },
    {
      code: '    espRes.on("data", (chunk) => {',
      explain: 'รับข้อมูลภาพต่อเนื่องจากกล้อง',
    },
    {
      code: '      upstreamBuffer = Buffer.concat([upstreamBuffer, chunk]);',
      explain: 'ต่อข้อมูลเข้าบัฟเฟอร์',
    },
    {
      code: '      extractAndBroadcastFrames();',
      explain: 'ตัดเป็นเฟรม JPEG แล้วกระจายให้ทุกหน้าจอทันที',
    },
    {
      code: '    });',
      explain: 'จบ data handler',
    },
    {
      code: '    espRes.on("end", () => { if (upstreamReq === req) { upstreamReq = null; scheduleUpstreamReconnect(1500); } });',
      explain: 'ถ้ากล้องตัดสาย ให้ต่อใหม่อัตโนมัติ',
    },
    {
      code: '    espRes.on("close", () => { if (upstreamReq === req) { upstreamReq = null; scheduleUpstreamReconnect(1500); } });',
      explain: 'ถ้าการเชื่อมต่อปิดตัว ให้ต่อใหม่อัตโนมัติ',
    },
    {
      code: '  });',
      explain: 'จบ http.request',
    },
    {
      code: '  req.on("error", () => {',
      explain: 'ถ้าติดต่อ IP กล้องไม่ได้ ให้หา IP ใหม่แล้วต่อกลับอัตโนมัติ',
    },
    {
      code: '    if (upstreamReq === req) upstreamReq = null;',
      explain: 'ล้างท่อที่พัง',
    },
    {
      code: '    scheduleUpstreamReconnect(1500);',
      explain: 'ค้นหาและต่อกล้องใหม่ทันที',
    },
    {
      code: '  });',
      explain: 'จบ error handler',
    },
    {
      code: '  upstreamReq = req;',
      explain: 'บันทึกอ้างอิงท่อหลัก',
    },
    {
      code: '  req.end();',
      explain: 'เริ่มดึงภาพสตรีมจากกล้อง',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน ensureUpstreamStream',
    },
    {
      section: '6. เซิร์ฟเวอร์กลางรวมพอร์ต 80 + 81 สำหรับ Cloudflare Tunnel',
      code: 'const server = http.createServer((clientReq, clientRes) => {',
      explain: 'ทุกคำขอจากหน้าเว็บของผู้ชมและแอดมินจะวิ่งผ่านฟังก์ชันนี้',
    },
    {
      code: "  clientRes.setHeader('Access-Control-Allow-Origin', '*');",
      explain: 'อนุญาต CORS ให้หน้าเว็บและ TensorFlow.js อ่านภาพสตรีมข้ามโดเมนได้โดยไม่ติดบล็อก',
    },
    {
      code: "  clientRes.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');",
      explain: 'อนุญาต Method GET, POST, OPTIONS',
    },
    {
      code: "  clientRes.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Cam-Token');",
      explain: 'อนุญาต Header รหัส Token',
    },
    {
      code: "  if (clientReq.method === 'OPTIONS') { clientRes.writeHead(204); clientRes.end(); return; }",
      explain: 'ตอบ Preflight CORS ทันที',
    },
    {
      code: "  const reqUrl = new URL(clientReq.url || '/', `http://127.0.0.1:${LISTEN_PORT}`);",
      explain: 'แกะเส้นทาง URL เช่น /stream, /status, /control',
    },
    {
      code: '  if (REQUIRED_TOKEN) {',
      explain: 'ตรวจสอบ API Token หากแอดมินตั้งไว้',
    },
    {
      code: "    const provided = reqUrl.searchParams.get('token') || clientReq.headers['x-cam-token'];",
      explain: 'ดึง Token จาก URL หรือ Header',
    },
    {
      code: '    if (provided !== REQUIRED_TOKEN) {',
      explain: 'ถ้าไม่ตรงให้ปฏิเสธสิทธิ์ 401 ทันที',
    },
    {
      code: "      clientRes.writeHead(401, { 'Content-Type': 'application/json' });",
      explain: 'ส่งสถานะ 401',
    },
    {
      code: '      clientRes.end(JSON.stringify({ error: "Unauthorized" })); return;',
      explain: 'แจ้งว่าไม่มีสิทธิ์',
    },
    {
      code: '    }',
      explain: 'จบเช็ก Token',
    },
    {
      code: '  }',
      explain: 'จบเงื่อนไข Token',
    },
    {
      code: "  if (reqUrl.pathname === '/stream') {",
      explain: 'ถ้าผู้ชมขอเปิดสตรีมสด ให้เข้าร่วมวงกระจายภาพร่วมกัน (กี่จอก็ไม่ชนกัน!)',
    },
    {
      code: '    clientRes.writeHead(200, {',
      explain: 'ตอบกลับหัวข้อ MJPEG Stream',
    },
    {
      code: "      'Content-Type': 'multipart/x-mixed-replace; boundary=ov5640frame',",
      explain: 'ระบุรูปแบบสตรีมวิดีโอต่อเนื่อง',
    },
    {
      code: "      'Access-Control-Allow-Origin': '*',",
      explain: 'ย้ำสิทธิ์ CORS ให้ AI อ่านภาพได้',
    },
    {
      code: "      'Cache-Control': 'no-cache, no-store, must-revalidate',",
      explain: 'ห้ามเบราว์เซอร์จำภาพเก่า',
    },
    {
      code: "      'Connection': 'close',",
      explain: 'ปิดการเชื่อมเมื่อผู้ชมปิดแท็บ',
    },
    {
      code: '    });',
      explain: 'ส่ง Header เรียบร้อย',
    },
    {
      code: '    streamClients.add(clientRes);',
      explain: 'เพิ่มผู้ชมคนนี้เข้ากลุ่มรับภาพสด',
    },
    {
      code: '    ensureUpstreamStream();',
      explain: 'เปิดท่อหลักไปกล้อง (หรือใช้ท่อที่เปิดอยู่แล้วร่วมกันทันที)',
    },
    {
      code: '    if (latestJpegFrame && Date.now() - latestJpegAt < 5000) {',
      explain: 'ถ้ามีภาพล่าสุดใน RAM ให้ส่งให้จอนี้ทันทีไม่ต้องรอ!',
    },
    {
      code: '      writeFrameToClient(clientRes, latestJpegFrame);',
      explain: 'ส่งเฟรมแรกให้ดูทันที',
    },
    {
      code: '    }',
      explain: 'จบส่งเฟรมแรก',
    },
    {
      code: "    clientReq.on('close', () => {",
      explain: 'เมื่อผู้ชมคนนี้ปิดหน้าจอหรือรีเฟรช',
    },
    {
      code: '      streamClients.delete(clientRes);',
      explain: 'ลบเฉพาะผู้ชมคนนี้ออก (คนอื่นดูต่อได้ปกติ!)',
    },
    {
      code: '      if (streamClients.size === 0 && !upstreamCloseTimer) {',
      explain: 'ถ้าไม่มีใครดูแล้ว รอ 8 วินาทีค่อยปิดท่อหลักเพื่อกันจอกระพริบเวลารีเฟรช',
    },
    {
      code: '        upstreamCloseTimer = setTimeout(() => {',
      explain: 'ตั้งเวลาปิดท่อกล้อง',
    },
    {
      code: '          upstreamCloseTimer = null;',
      explain: 'เคลียร์ตัวจับเวลา',
    },
    {
      code: '          if (streamClients.size === 0) stopUpstreamStream();',
      explain: 'ถ้ายังไม่มีคนดูค่อยปิดท่อหลัก',
    },
    {
      code: '        }, 8000);',
      explain: 'รอ 8 วินาที',
    },
    {
      code: '      }',
      explain: 'จบเงื่อนไขคนดูหมด',
    },
    {
      code: '    });',
      explain: 'จบ close listener',
    },
    {
      code: '    return;',
      explain: 'จบการจัดการ /stream',
    },
    {
      code: '  }',
      explain: 'จบเส้นทาง /stream',
    },
    {
      code: "  if (reqUrl.pathname === '/capture' && latestJpegFrame && Date.now() - latestJpegAt < 1500) {",
      explain: 'ถ้าสตรีมกำลังวิ่งอยู่และกด Snapshot (/capture) ให้ดึงภาพล่าสุดจาก RAM ทันทีไม่ไปรบกวนกล้อง!',
    },
    {
      code: "    clientRes.writeHead(200, { 'Content-Type': 'image/jpeg', 'Access-Control-Allow-Origin': '*' });",
      explain: 'ส่งภาพนิ่ง JPEG จาก RAM',
    },
    {
      code: '    clientRes.end(latestJpegFrame);',
      explain: 'ส่งข้อมูลภาพเสร็จสมบูรณ์',
    },
    {
      code: '    return;',
      explain: 'จบ /capture แบบเร็ว',
    },
    {
      code: '  }',
      explain: 'จบ /capture จาก RAM',
    },
    {
      code: '  const proxyReq = http.request({',
      explain: 'คำสั่งควบคุมอื่นๆ (/status, /control, /xclk) ส่งต่อไปยังพอร์ต 80 ของ ESP32-S3',
    },
    {
      code: '    hostname: activeEspHost,',
      explain: 'ใช้ IP กล้องล่าสุด',
    },
    {
      code: '    port: 80,',
      explain: 'พอร์ต 80 สำหรับคำสั่งควบคุมกล้อง',
    },
    {
      code: '    path: reqUrl.pathname + reqUrl.search,',
      explain: 'ส่งต่อพารามิเตอร์เดิมทั้งหมด',
    },
    {
      code: '    method: clientReq.method,',
      explain: 'ส่งต่อ HTTP Method เดิม',
    },
    {
      code: '    timeout: 5000,',
      explain: 'ตัดการรอถ้ากล้องไม่ตอบภายใน 5 วิ เพื่อไม่ให้เว็บค้าง',
    },
    {
      code: '  }, (espRes) => {',
      explain: 'เมื่อกล้องตอบกลับคำสั่งควบคุม',
    },
    {
      code: '    const headers = { ...espRes.headers };',
      explain: 'คัดลอก Header จากกล้อง',
    },
    {
      code: "    headers['Access-Control-Allow-Origin'] = '*';",
      explain: 'ย้ำ Header CORS',
    },
    {
      code: '    clientRes.writeHead(espRes.statusCode || 200, headers);',
      explain: 'ส่ง Header กลับให้เบราว์เซอร์',
    },
    {
      code: '    espRes.pipe(clientRes);',
      explain: 'ส่งผลลัพธ์กลับ',
    },
    {
      code: '  });',
      explain: 'จบ proxyReq',
    },
    {
      code: "  proxyReq.on('timeout', () => { proxyReq.destroy(); });",
      explain: 'ยกเลิกคำสั่งที่รอนานเกิน 5 วิ',
    },
    {
      code: "  proxyReq.on('error', () => {",
      explain: 'ถ้าติดต่อ IP เดิมไม่ได้ ให้สั่งสแกนหา IP ใหม่เบื้องหลัง',
    },
    {
      code: '    void discoverCameraIp();',
      explain: 'สแกนหา IP กล้องใหม่',
    },
    {
      code: '    if (!clientRes.headersSent) {',
      explain: 'ถ้ายังไม่ได้ส่งคำตอบกลับไป',
    },
    {
      code: "      clientRes.writeHead(502, { 'Content-Type': 'application/json' });",
      explain: 'แจ้ง HTTP 502 ชั่วคราวระหว่างหากล้อง',
    },
    {
      code: '      clientRes.end(JSON.stringify({ error: "Re-scanning ESP32 camera IP..." }));',
      explain: 'แจ้งว่าตัว Bridge กำลังค้นหา IP ใหม่ของกล้อง',
    },
    {
      code: '    }',
      explain: 'จบเงื่อนไข header',
    },
    {
      code: '  });',
      explain: 'จบตัวดัก error',
    },
    {
      code: "  clientReq.on('close', () => proxyReq.destroy());",
      explain: 'ตัดคำขอหากผู้ชมปิดหน้าเว็บ',
    },
    {
      code: '  proxyReq.end();',
      explain: 'ส่งคำขอไปยังพอร์ต 80',
    },
    {
      code: '});',
      explain: 'จบการสร้างเซิร์ฟเวอร์',
    },
    {
      section: '7. เปิด Bridge + สั่งรัน cloudflared อัตโนมัติ + เฝ้าระวังกู้สตรีมอัตโนมัติ',
      code: 'function startCloudflared() {',
      explain: 'เปิดอุโมงค์ Cloudflare ฟรีอัตโนมัติในหน้าต่างเดียวกัน',
    },
    {
      code: "  console.log('[Tunnel] กำลังเปิด Cloudflare Quick Tunnel...');",
      explain: 'แจ้งผู้ใช้ว่ากำลังเริ่มสร้างลิงก์ HTTPS',
    },
    {
      code: "  const cf = spawn('cloudflared', ['tunnel', '--url', `http://127.0.0.1:${LISTEN_PORT}`], {",
      explain: 'สั่งรัน cloudflared โดยตรงแบบปลอดภัย (ไม่ใช้ shell)',
    },
    {
      code: "    stdio: ['ignore', 'pipe', 'pipe'],",
      explain: 'ดักอ่านข้อความเพื่อจับลิงก์ .trycloudflare.com ทันทีที่ Cloudflare แจกให้',
    },
    {
      code: '  });',
      explain: 'จบ spawn',
    },
    {
      code: '  const handleOutput = (chunk) => {',
      explain: 'ฟังก์ชันแกะหาลิงก์ https://....trycloudflare.com จากข้อความของ cloudflared',
    },
    {
      code: '    const text = chunk.toString();',
      explain: 'แปลงข้อมูลเป็นข้อความ',
    },
    {
      code: '    const match = text.match(/https:\\/\\/[a-zA-Z0-9-]+\\.trycloudflare\\.com/);',
      explain: 'จับคู่รูปแบบลิงก์ Cloudflare Tunnel',
    },
    {
      code: '    if (match && match[0] !== currentTunnelUrl) {',
      explain: 'เมื่อได้ลิงก์ใหม่มาแล้ว!',
    },
    {
      code: '      currentTunnelUrl = match[0];',
      explain: 'บันทึกลิงก์ล่าสุดไว้',
    },
    {
      code: '      console.log(`\\n=== ลิงก์กล้องพร้อมใช้งาน: ${currentTunnelUrl} ===\\n`);',
      explain: 'โชว์ลิงก์ชัดเจนบนหน้าจอ',
    },
    {
      code: '      void syncTunnelToWeb();',
      explain: 'ส่งลิงก์ขึ้นหน้าเว็บทันที ผู้ชมเปิดเว็บปุ๊บดูภาพได้เลย!',
    },
    {
      code: '    }',
      explain: 'จบการเช็ก match',
    },
    {
      code: '  };',
      explain: 'จบ handleOutput',
    },
    {
      code: "  cf.stdout.on('data', handleOutput);",
      explain: 'ดักข้อความจาก stdout',
    },
    {
      code: "  cf.stderr.on('data', handleOutput);",
      explain: 'ดักข้อความจาก stderr (cloudflared มักพิมพ์ลิงก์มาทางช่องนี้)',
    },
    {
      code: "  cf.on('error', (err) => {",
      explain: 'แจ้งเตือนถ้ายังไม่ได้ติดตั้ง cloudflared ในเครื่อง',
    },
    {
      code: '    console.error("[Tunnel] ไม่พบโปรแกรม cloudflared:", err.message);',
      explain: 'แนะนำให้ติดตั้ง cloudflared ตามขั้นตอนที่ 2 ในคู่มือ',
    },
    {
      code: '  });',
      explain: 'จบ error handler',
    },
    {
      code: '  cf.on("close", (code) => {',
      explain: 'ถ้า Tunnel หลุดให้เปิดใหม่อัตโนมัติหลังรอ 5 วินาที',
    },
    {
      code: '    console.log(`[Tunnel] cloudflared ปิดตัว (${code}) — จะเปิดใหม่ใน 5 วินาที...`);',
      explain: 'แจ้งเตือนการเชื่อมต่อใหม่',
    },
    {
      code: '    setTimeout(startCloudflared, 5000);',
      explain: 'เปิดอุโมงค์ใหม่อัตโนมัติ ไม่ต้องมานั่งเปิดเองใหม่',
    },
    {
      code: '  });',
      explain: 'จบ close handler',
    },
    {
      code: '  return cf;',
      explain: 'คืนอ้างอิงโปรเซส',
    },
    {
      code: '}',
      explain: 'จบฟังก์ชัน startCloudflared',
    },
    {
      code: 'server.listen(LISTEN_PORT, "127.0.0.1", async () => {',
      explain: 'เปิด Bridge เฉพาะในเครื่อง (127.0.0.1) แล้วเริ่มค้นหากล้อง + เปิด Tunnel อัตโนมัติ',
    },
    {
      code: '  console.log(`OV5640 Smart Bridge Listening on http://127.0.0.1:${LISTEN_PORT}`);',
      explain: 'แสดงข้อความยืนยันเปิดพอร์ตสำเร็จ',
    },
    {
      code: '  await discoverCameraIp();',
      explain: 'สแกนหา IP กล้องใน Wi-Fi ปัจจุบันทันทีที่เปิดโปรแกรม',
    },
    {
      code: '  startCloudflared();',
      explain: 'เปิด Cloudflare Tunnel แล้วอัปเดตลิงก์ขึ้นเว็บหลักอัตโนมัติ',
    },
    {
      code: '  setInterval(() => {',
      explain: 'เฝ้าระวังทุก 2 วิ: ถ้าสตรีมต้นทางค้างเกิน 7 วิ ให้ตัดและต่อกล้องใหม่อัตโนมัติ (ไม่ต้องรี start_tunnel.bat!)',
    },
    {
      code: '    if (streamClients.size > 0 && upstreamReq && Date.now() - upstreamLastFrameAt > 7000) {',
      explain: 'ตรวจพบว่าไม่มีเฟรมภาพใหม่เกิน 7 วินาที',
    },
    {
      code: '      console.log("[Stream] สตรีมค้างเกิน 7 วิ กำลังรีเชื่อมต่อกล้องใหม่อัตโนมัติ...");',
      explain: 'แจ้งสถานะการกู้คืนสตรีมอัตโนมัติ',
    },
    {
      code: '      stopUpstreamStream();',
      explain: 'ตัดท่อที่ค้างออกทันที',
    },
    {
      code: '      scheduleUpstreamReconnect(600);',
      explain: 'สแกนและต่อกล้องใหม่ภายใน 0.6 วินาที',
    },
    {
      code: '    }',
      explain: 'จบตรวจสตรีมค้าง',
    },
    {
      code: '  }, 2000);',
      explain: 'ตรวจทุก 2 วินาที',
    },
    {
      code: '  setInterval(() => { void syncTunnelToWeb(); }, 30000);',
      explain: 'ส่งสัญญาณ Heartbeat ทุก 30 วินาทีให้หน้าเว็บรู้ว่ากล้องยังออนไลน์สดอยู่',
    },
    {
      code: '  setInterval(() => { void discoverCameraIp(); }, 60000);',
      explain: 'เช็กหา IP กล้องใหม่ทุก 60 วินาทีเผื่อเราเตอร์เปลี่ยน IP กลางคัน',
    },
    {
      code: '});',
      explain: 'จบ server.listen',
    },
  ];
}

export function generateWindowsScriptLines(config: ExportConfig): AnnotatedLine[] {
  const port = Number(config.bridgePort) || 8080;
  return [
    {
      section: 'ไฟล์ start_tunnel.bat สำหรับ Windows (ดับเบิลคลิกครั้งเดียว จบทุกขั้นตอน)',
      code: '@echo off',
      explain: 'ปิดการแสดงข้อความคำสั่งซ้ำซ้อนบนหน้าจอดำให้อ่านง่าย',
    },
    {
      code: 'chcp 65001 > nul',
      explain: 'เปิดแสดงผลภาษาไทยบนหน้าจอดำ Windows อย่างถูกต้อง',
    },
    {
      code: 'title OV5640 Smart Auto-Sync Bridge',
      explain: 'ตั้งชื่อหน้าต่างโปรแกรมเป็น OV5640 Smart Auto-Sync Bridge',
    },
    {
      code: `echo [OV5640] Starting Smart Camera Bridge on port ${port}...`,
      explain: 'แจ้งว่ากำลังเริ่มตัวสแกน IP + เปิด Cloudflare Tunnel + ส่งลิงก์ขึ้นเว็บอัตโนมัติ',
    },
    {
      code: 'echo (ห้ามปิดหน้าต่างนี้ระหว่างใช้งาน — สามารถย่อเก็บไว้ได้)',
      explain: 'เตือนให้เปิดหน้าต่างนี้ค้างไว้เพื่อให้กล้องส่งภาพออกอินเทอร์เน็ตได้ต่อเนื่อง',
    },
    {
      code: 'node tunnel_bridge.mjs',
      explain: 'รันสคริปต์อัจฉริยะตัวเดียวจบ (หา IP กล้อง + เปิด cloudflared + ซิงค์ลิงก์ขึ้นเว็บให้เอง)',
    },
    {
      code: 'pause',
      explain: 'ค้างหน้าต่างไว้หากเกิด Error เพื่อให้อ่านสาเหตุได้',
    },
  ];
}

export function generateLinuxScriptLines(config: ExportConfig): AnnotatedLine[] {
  const port = Number(config.bridgePort) || 8080;
  return [
    {
      section: 'ไฟล์ start_tunnel.sh สำหรับ Raspberry Pi / Linux / macOS',
      code: '#!/usr/bin/env bash',
      explain: 'บอกระบบปฏิบัติการให้ใช้ Bash รันสคริปต์นี้',
    },
    {
      code: 'set -e',
      explain: 'หากมีคำสั่งผิดพลาดให้หยุดทำงานทันที',
    },
    {
      code: `echo "[OV5640] Starting Smart Auto-Discovery & Tunnel Bridge on port ${port}..."`,
      explain: 'แสดงข้อความเริ่มทำงานตัว Bridge อัจฉริยะ',
    },
    {
      code: 'exec node tunnel_bridge.mjs',
      explain: 'รันตัว Bridge ที่จัดการทั้งการหา IP กล้อง, เปิด cloudflared และส่งลิงก์ขึ้นเว็บอัตโนมัติ',
    },
  ];
}

export function generateStandaloneHtml(config: ExportConfig): string {
  const title = escapeHtml(config.cameraTitle || 'OV5640 Remote Camera');
  const defaultBase = escapeJsString(config.tunnelUrl || `http://${config.espLocalIp || '192.168.1.137'}`);
  const defaultToken = escapeJsString(config.apiToken || '');
  const webServiceUrl = escapeJsString((config.webServiceUrl || '').replace(/\/+$/, ''));
  const pinHash = escapeJsString(config.webPinHash || '');
  const presetSlotsJson = JSON.stringify(
    (config.presetSlots || []).map((s) => ({
      id: s.id,
      label: s.label,
      points: s.points,
      occupied: false,
      stabilityFrames: 0,
    }))
  );
  const defaultAngleMode = escapeJsString(config.angleMode || 'auto');

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <script src="https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js"></script>
  <style>
    :root {
      --bg: #0B0F17;
      --panel: #121826;
      --border: #1E293B;
      --text: #F1F5F9;
      --muted: #94A3B8;
      --accent: #0EA5E9;
      --ok: #16A34A;
      --warn: #D97706;
      --err: #DC2626;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans Thai', sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 12px 20px;
      border-bottom: 1px solid var(--border);
      background: var(--panel);
    }
    header h1 { font-size: 16px; margin: 0; font-weight: 600; white-space: nowrap; }
    .status-text { font-size: 13px; color: var(--muted); }
    .status-text.live { color: #4ADE80; }
    .status-text.err { color: #F87171; }
    .layout {
      flex: 1;
      display: grid;
      grid-template-columns: 300px 1fr;
      min-height: 0;
    }
    @media (max-width: 900px) {
      .layout { grid-template-columns: 1fr; }
    }
    aside {
      border-right: 1px solid var(--border);
      background: var(--panel);
      padding: 16px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .group { border-top: 1px solid var(--border); padding-top: 12px; display: flex; flex-direction: column; gap: 10px; }
    .group:first-child { border-top: none; padding-top: 0; }
    .group-title { font-size: 12px; font-weight: 600; color: var(--muted); }
    label.field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
    input[type="text"], input[type="password"], input[type="number"], select {
      width: 100%;
      background: #0B0F17;
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 7px 10px;
      font-size: 13px;
    }
    .slider-row { display: flex; flex-direction: column; gap: 4px; }
    .slider-head { display: flex; justify-content: space-between; font-size: 12px; }
    .slider-head span:last-child { font-family: monospace; color: var(--accent); }
    input[type="range"] { width: 100%; accent-color: var(--accent); }
    .toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 13px;
      padding: 2px 0;
    }
    .btn {
      background: var(--accent);
      color: #03111A;
      border: none;
      border-radius: 6px;
      padding: 8px 14px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn.secondary { background: #1E293B; color: var(--text); }
    .btn.ok { background: #22C55E; color: #052E16; }
    .btn.warn { background: #F59E0B; color: #1C1917; }
    .btn.danger { background: var(--err); color: #fff; }
    .btn-row { display: flex; gap: 8px; }
    .btn-row .btn { flex: 1; }
    main {
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      align-items: center;
    }
    .ai-bar {
      width: 100%;
      max-width: 1080px;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .ai-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .metrics {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      font-family: monospace;
      font-size: 13px;
    }
    .viewport {
      width: 100%;
      max-width: 1080px;
      background: #06090F;
      border: 1px solid var(--border);
      border-radius: 10px;
      overflow: hidden;
      position: relative;
      aspect-ratio: 16 / 9;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .viewport img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: none;
      user-select: none;
    }
    #overlayCanvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }
    .viewport .empty { text-align: center; padding: 24px; color: var(--muted); font-size: 14px; }
    .snapshots {
      width: 100%;
      max-width: 1080px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 12px;
    }
    .snap-card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: hidden;
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .snap-card img { width: 100%; height: 110px; object-fit: cover; border-radius: 4px; }
    .snap-card a { color: var(--accent); font-size: 12px; text-decoration: none; font-weight: 600; }
    .pin-overlay {
      position: fixed;
      inset: 0;
      background: rgba(6, 9, 15, 0.96);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 50;
      padding: 20px;
    }
    .pin-box {
      width: 100%;
      max-width: 360px;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .pin-box h2 { margin: 0; font-size: 18px; }
    .pin-err { color: #F87171; font-size: 13px; min-height: 18px; }
  </style>
</head>
<body>
  <div id="pinOverlay" class="pin-overlay" style="display:none;">
    <form id="pinForm" class="pin-box">
      <h2>ปลดล็อกหน้าจอกล้อง OV5640</h2>
      <p style="margin:0;font-size:13px;color:var(--muted);">กรุณากรอกรหัส PIN เพื่อเข้าดูและควบคุมกล้อง</p>
      <input id="pinInput" type="password" placeholder="กรอกรหัส PIN" autocomplete="current-password" required />
      <div id="pinErr" class="pin-err"></div>
      <button type="submit" class="btn">เข้าสู่ระบบ</button>
    </form>
  </div>

  <header>
    <h1>${title}</h1>
    <div style="display:flex;align-items:center;gap:14px;">
      <span id="statusText" class="status-text">Standby · ยังไม่เชื่อมต่อ</span>
      <button id="lockBtn" class="btn secondary" type="button" style="display:none;">ล็อกหน้าจอ</button>
    </div>
  </header>

  <div class="layout">
    <aside>
      <div class="group">
        <div class="group-title">1. เชื่อมต่อกล้อง (Tunnel / LAN)</div>
        <label class="field">
          วางลิงก์ Cloudflare Tunnel
          <input id="baseUrlInput" type="text" value="${defaultBase}" placeholder="https://xxxx.trycloudflare.com" />
        </label>
        <label class="field">
          API Token (ถ้าตั้งค่าไว้)
          <input id="tokenInput" type="password" value="${defaultToken}" placeholder="เว้นว่างได้" />
        </label>
        <div class="btn-row">
          <button id="connectBtn" class="btn" type="button">เปิดภาพจากกล้อง</button>
          <button id="streamBtn" class="btn secondary" type="button">Start Stream</button>
        </div>
        <button id="stillBtn" class="btn secondary" type="button">ถ่ายภาพนิ่ง (Get Still)</button>
      </div>

      <div class="group">
        <div class="group-title">2. ตั้งค่าภาพ OV5640</div>
        <div style="display:flex;gap:8px;align-items:flex-end;">
          <label class="field" style="flex:1;">
            XCLK MHz
            <input id="xclkInput" type="number" min="5" max="24" value="20" />
          </label>
          <button id="xclkBtn" class="btn secondary" type="button">Set</button>
        </div>
        <label class="field">
          Resolution
          <select id="framesize" data-var="framesize">
            <option value="5">QVGA (320x240)</option>
            <option value="8" selected>VGA (640x480)</option>
            <option value="9">SVGA (800x600)</option>
            <option value="10">XGA (1024x768)</option>
            <option value="11">HD (1280x720)</option>
            <option value="12">SXGA (1280x1024)</option>
            <option value="13">UXGA (1600x1200)</option>
            <option value="14">FHD (1920x1080)</option>
          </select>
        </label>
        <div class="slider-row">
          <div class="slider-head"><span>Quality</span><span id="val-quality">12</span></div>
          <input type="range" min="4" max="63" value="12" data-var="quality" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Brightness</span><span id="val-brightness">0</span></div>
          <input type="range" min="-3" max="3" value="0" data-var="brightness" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Contrast</span><span id="val-contrast">0</span></div>
          <input type="range" min="-3" max="3" value="0" data-var="contrast" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Saturation</span><span id="val-saturation">0</span></div>
          <input type="range" min="-4" max="4" value="0" data-var="saturation" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Sharpness</span><span id="val-sharpness">0</span></div>
          <input type="range" min="-3" max="3" value="0" data-var="sharpness" />
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Exposure Level</span><span id="val-ae_level">0</span></div>
          <input type="range" min="-5" max="5" value="0" data-var="ae_level" />
        </div>
        <label class="field">
          Special Effect
          <select id="special_effect" data-var="special_effect">
            <option value="0">No Effect</option>
            <option value="1">Negative</option>
            <option value="2">Grayscale</option>
            <option value="6">Sepia</option>
          </select>
        </label>
      </div>

      <div class="group">
        <div class="group-title">3. ตัวเลือกเซนเซอร์</div>
        <label class="toggle-row"><span>AWB Enable</span><input type="checkbox" data-var="awb" checked /></label>
        <label class="toggle-row"><span>AEC Enable</span><input type="checkbox" data-var="aec" checked /></label>
        <label class="toggle-row"><span>Night Mode</span><input type="checkbox" data-var="aec2" /></label>
        <label class="toggle-row"><span>AGC</span><input type="checkbox" data-var="agc" checked /></label>
        <label class="toggle-row"><span>H-Mirror</span><input type="checkbox" data-var="hmirror" checked /></label>
        <label class="toggle-row"><span>V-Flip</span><input type="checkbox" data-var="vflip" /></label>
      </div>
    </aside>

    <main>
      <div class="ai-bar">
        <div class="ai-row">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;">
            <button id="aiToggleBtn" class="btn ok" type="button">AI ตรวจจับรถ: กำลังเตรียม...</button>
            <div class="metrics">
              <span id="emptyCounter" style="color:#4ADE80;font-weight:700;">ว่าง 0 / 0 ช่อง</span>
              <span style="color:#475569;">·</span>
              <span id="occCounter" style="color:#F87171;">ไม่ว่าง 0 ช่อง</span>
              <span style="color:#475569;">·</span>
              <span id="vehCounter" style="color:#38BDF8;">พบรถ 0 คัน</span>
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            <button id="drawRectBtn" class="btn secondary" type="button">วาดกรอบสี่เหลี่ยม</button>
            <button id="drawPolyBtn" class="btn secondary" type="button">วาด 4 มุมเอียง</button>
            <button id="undoSlotBtn" class="btn secondary" type="button">ย้อนกลับ</button>
            <button id="clearSlotsBtn" class="btn secondary" type="button">ล้างกรอบ</button>
          </div>
        </div>
        <div class="ai-row" style="border-top:1px solid var(--border);padding-top:8px;font-size:12px;color:var(--muted);">
          <span id="angleLabel">มุมกล้องที่ระบบวิเคราะห์ได้: กำลังตรวจสอบอัตโนมัติ...</span>
          <select id="angleModeSelect" style="width:auto;padding:4px 8px;font-size:12px;">
            <option value="auto">มุมภาพ: อัตโนมัติ (Auto)</option>
            <option value="top-down">บังคับ: มุมสูงกดลง (Top-Down)</option>
            <option value="angled">บังคับ: มุมเฉียง (Angled)</option>
            <option value="eye-level">บังคับ: ระดับสายตา (Eye-Level)</option>
          </select>
        </div>
      </div>

      <div class="viewport" id="viewportBox">
        <img id="streamImg" crossorigin="anonymous" alt="OV5640 Live Stream" />
        <canvas id="overlayCanvas"></canvas>
        <div id="emptyBox" class="empty">
          วางลิงก์ Cloudflare Tunnel ทางซ้าย แล้วกด <strong>เปิดภาพจากกล้อง</strong> เพื่อดูสตรีมพร้อมนับช่องจอดรถอัตโนมัติ
        </div>
      </div>
      <div id="snapshots" class="snapshots"></div>
    </main>
  </div>

  <script>
    const PIN_HASH = "${pinHash}";
    const PRESET_SLOTS = ${presetSlotsJson};
    const DEFAULT_ANGLE_MODE = "${defaultAngleMode}";
    const SLOTS_KEY = 'ov5640_render_slots_v1';

    const pinOverlay = document.getElementById('pinOverlay');
    const lockBtn = document.getElementById('lockBtn');
    const pinForm = document.getElementById('pinForm');
    const pinInput = document.getElementById('pinInput');
    const pinErr = document.getElementById('pinErr');

    async function sha256(str) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str.trim()));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }

    if (PIN_HASH) {
      lockBtn.style.display = 'inline-block';
      if (sessionStorage.getItem('ov5640_unlocked') !== PIN_HASH) {
        pinOverlay.style.display = 'flex';
      }
      pinForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const hash = await sha256(pinInput.value);
        if (hash === PIN_HASH) {
          sessionStorage.setItem('ov5640_unlocked', PIN_HASH);
          pinOverlay.style.display = 'none';
          pinErr.textContent = '';
          pinInput.value = '';
        } else {
          pinErr.textContent = 'รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่';
        }
      });
      lockBtn.addEventListener('click', () => {
        sessionStorage.removeItem('ov5640_unlocked');
        pinOverlay.style.display = 'flex';
      });
    }

    const baseUrlInput = document.getElementById('baseUrlInput');
    const tokenInput = document.getElementById('tokenInput');
    const statusText = document.getElementById('statusText');
    const streamImg = document.getElementById('streamImg');
    const overlayCanvas = document.getElementById('overlayCanvas');
    const emptyBox = document.getElementById('emptyBox');
    const streamBtn = document.getElementById('streamBtn');
    const snapshotsEl = document.getElementById('snapshots');
    const aiToggleBtn = document.getElementById('aiToggleBtn');
    const angleLabel = document.getElementById('angleLabel');
    const angleModeSelect = document.getElementById('angleModeSelect');
    const emptyCounter = document.getElementById('emptyCounter');
    const occCounter = document.getElementById('occCounter');
    const vehCounter = document.getElementById('vehCounter');

    angleModeSelect.value = DEFAULT_ANGLE_MODE;

    let streaming = false;
    let aiEnabled = true;
    let cocoModel = null;
    let drawMode = 'off';
    let dragStart = null;
    let dragCurrent = null;
    let polyPts = [];
    let vehicles = [];
    let slots = [];

    try {
      const saved = localStorage.getItem(SLOTS_KEY);
      slots = saved ? JSON.parse(saved) : PRESET_SLOTS;
    } catch {
      slots = PRESET_SLOTS;
    }

    function saveSlots() {
      try { localStorage.setItem(SLOTS_KEY, JSON.stringify(slots)); } catch {}
      updateCounters();
    }

    function updateCounters() {
      const empty = slots.filter(s => !s.occupied).length;
      const occ = slots.filter(s => s.occupied).length;
      emptyCounter.textContent = 'ว่าง ' + empty + ' / ' + slots.length + ' ช่อง';
      occCounter.textContent = 'ไม่ว่าง ' + occ + ' ช่อง';
      vehCounter.textContent = 'พบรถ ' + vehicles.length + ' คัน';
    }
    updateCounters();

    function buildUrl(path) {
      const base = baseUrlInput.value.trim().replace(/\\/+$/, '');
      const tok = tokenInput.value.trim();
      const url = base + path;
      if (!tok) return url;
      return url + (url.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(tok);
    }

    function setStatus(msg, cls) {
      statusText.textContent = msg;
      statusText.className = 'status-text ' + (cls || '');
    }

    function startStream() {
      streaming = true;
      streamBtn.textContent = 'Stop Stream';
      streamBtn.className = 'btn danger';
      emptyBox.style.display = 'none';
      streamImg.style.display = 'block';
      streamImg.src = buildUrl('/stream?t=' + Date.now());
      setStatus('Live · กำลังรับภาพสตรีม', 'live');
    }

    function stopStream() {
      streaming = false;
      streamBtn.textContent = 'Start Stream';
      streamBtn.className = 'btn secondary';
      streamImg.src = '';
      streamImg.style.display = 'none';
      emptyBox.style.display = 'block';
      setStatus('Paused · หยุดสตรีมชั่วคราว', '');
    }

    streamImg.addEventListener('error', () => {
      if (streaming) setStatus('Error · โหลดภาพสตรีมไม่ได้ (ตรวจ Tunnel หรือ Bridge)', 'err');
    });

    async function syncStatus() {
      setStatus('Connecting · กำลังเชื่อมต่อ...', '');
      try {
        const res = await fetch(buildUrl('/status'));
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        Object.keys(data).forEach(k => {
          const el = document.querySelector('[data-var="' + k + '"]');
          if (!el) return;
          if (el.type === 'checkbox') el.checked = !!data[k];
          else {
            el.value = data[k];
            const lbl = document.getElementById('val-' + k);
            if (lbl) lbl.textContent = data[k];
          }
        });
        if (data.xclk) document.getElementById('xclkInput').value = data.xclk;
        startStream();
      } catch (err) {
        setStatus('Error · เชื่อมต่อไม่ได้: ' + err.message, 'err');
      }
    }

    async function updateVar(name, val) {
      try { await fetch(buildUrl('/control?var=' + encodeURIComponent(name) + '&val=' + encodeURIComponent(val))); }
      catch { setStatus('Error · ส่งคำสั่งไม่สำเร็จ', 'err'); }
    }

    document.getElementById('connectBtn').addEventListener('click', syncStatus);
    streamBtn.addEventListener('click', () => streaming ? stopStream() : startStream());
    document.getElementById('xclkBtn').addEventListener('click', async () => {
      await fetch(buildUrl('/xclk?xclk=' + encodeURIComponent(document.getElementById('xclkInput').value)));
    });
    document.getElementById('stillBtn').addEventListener('click', async () => {
      try {
        const res = await fetch(buildUrl('/capture?_=' + Date.now()));
        if (!res.ok) throw new Error('Capture failed');
        const url = URL.createObjectURL(await res.blob());
        const card = document.createElement('div');
        card.className = 'snap-card';
        card.innerHTML = '<img src="' + url + '" alt="Snapshot" /><a href="' + url + '" download="ov5640_' + Date.now() + '.jpg">ดาวน์โหลด JPG</a>';
        snapshotsEl.prepend(card);
      } catch { setStatus('Error · ถ่ายภาพนิ่งไม่สำเร็จ', 'err'); }
    });

    document.querySelectorAll('[data-var]').forEach(el => {
      const varName = el.getAttribute('data-var');
      if (el.type === 'range') {
        let timer;
        el.addEventListener('input', () => {
          const lbl = document.getElementById('val-' + varName);
          if (lbl) lbl.textContent = el.value;
          clearTimeout(timer);
          timer = setTimeout(() => updateVar(varName, el.value), 140);
        });
      } else if (el.type === 'checkbox') {
        el.addEventListener('change', () => updateVar(varName, el.checked ? 1 : 0));
      } else {
        el.addEventListener('change', () => updateVar(varName, el.value));
      }
    });

    // --- TensorFlow.js Vehicle Detection & Auto-Angle Parking Counter ---
    function getImgRect() {
      const cw = overlayCanvas.clientWidth;
      const ch = overlayCanvas.clientHeight;
      const nw = streamImg.naturalWidth || 1280;
      const nh = streamImg.naturalHeight || 720;
      const scale = Math.min(cw / nw, ch / nh);
      const w = nw * scale;
      const h = nh * scale;
      return { x: (cw - w) / 2, y: (ch - h) / 2, w, h, cw, ch };
    }

    function pointInPoly(pt, poly) {
      let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
        if (((yi > pt.y) !== (yj > pt.y)) && (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi + 1e-9) + xi)) {
          inside = !inside;
        }
      }
      return inside;
    }

    function analyzeAngle(raw) {
      let avgAspect = 1.25, grad = 1.0, skew = 0;
      if (slots.length > 0) {
        for (const s of slots) {
          const sy = [...s.points].sort((a, b) => a.y - b.y);
          const tw = Math.abs(sy[1].x - sy[0].x);
          const bw = Math.abs(sy[3].x - sy[2].x);
          skew += 1 - (Math.min(tw, bw) / Math.max(0.01, Math.max(tw, bw)));
        }
        skew /= slots.length;
      }
      if (raw.length >= 1) {
        avgAspect = raw.reduce((a, v) => a + v.bbox[2] / Math.max(0.01, v.bbox[3]), 0) / raw.length;
        if (raw.length >= 2) {
          const sy = [...raw].sort((a, b) => (a.bbox[1] + a.bbox[3]) - (b.bbox[1] + b.bbox[3]));
          grad = (sy[sy.length - 1].bbox[2] * sy[sy.length - 1].bbox[3]) / Math.max(0.002, sy[0].bbox[2] * sy[0].bbox[3]);
        }
      }
      if ((raw.length >= 2 && grad >= 1.85) || (avgAspect >= 1.62 && skew > 0.14)) return 'eye-level';
      if (raw.length >= 2 && grad < 1.32 && avgAspect < 1.45 && skew < 0.12) return 'top-down';
      return 'angled';
    }

    function getFootprint(bbox, profile) {
      const [x, y, w, h] = bbox;
      if (profile === 'top-down') return [x + w * 0.06, y + h * 0.06, w * 0.88, h * 0.88];
      if (profile === 'angled') return [x + w * 0.08, y + h * 0.58, w * 0.84, h * 0.42];
      return [x + w * 0.08, y + h * 0.65, w * 0.84, h * 0.35];
    }

    function drawOverlay() {
      const r = getImgRect();
      if (!r.cw || !r.ch) return;
      overlayCanvas.width = r.cw;
      overlayCanvas.height = r.ch;
      const ctx = overlayCanvas.getContext('2d');
      ctx.clearRect(0, 0, r.cw, r.ch);
      const toPx = p => ({ x: r.x + p.x * r.w, y: r.y + p.y * r.h });

      slots.forEach(s => {
        const pts = s.points.map(toPx);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
        ctx.fillStyle = s.occupied ? 'rgba(239,68,68,0.24)' : 'rgba(34,197,94,0.18)';
        ctx.strokeStyle = s.occupied ? '#EF4444' : '#22C55E';
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
        const tag = s.label + ' · ' + (s.occupied ? 'ไม่ว่าง' : 'ว่าง');
        ctx.font = '600 11px sans-serif';
        const tw = ctx.measureText(tag).width;
        ctx.fillStyle = s.occupied ? '#DC2626' : '#16A34A';
        ctx.fillRect(pts[0].x, Math.max(0, pts[0].y - 19), tw + 10, 18);
        ctx.fillStyle = '#fff';
        ctx.fillText(tag, pts[0].x + 5, Math.max(13, pts[0].y - 6));
      });

      vehicles.forEach(v => {
        const [bx, by, bw, bh] = v.bbox;
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2;
        ctx.strokeRect(r.x + bx * r.w, r.y + by * r.h, bw * r.w, bh * r.h);
      });

      if (drawMode === 'rect' && dragStart && dragCurrent) {
        const p1 = toPx(dragStart), p2 = toPx(dragCurrent);
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2;
        ctx.strokeRect(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.abs(p2.x - p1.x), Math.abs(p2.y - p1.y));
      }
      if (drawMode === 'poly' && polyPts.length > 0) {
        const pts = polyPts.map(toPx);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        pts.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    function toNorm(e) {
      const rect = overlayCanvas.getBoundingClientRect();
      const ir = getImgRect();
      return {
        x: Math.max(0, Math.min(1, (e.clientX - rect.left - ir.x) / ir.w)),
        y: Math.max(0, Math.min(1, (e.clientY - rect.top - ir.y) / ir.h))
      };
    }

    function setDrawMode(mode) {
      drawMode = drawMode === mode ? 'off' : mode;
      polyPts = [];
      dragStart = null;
      overlayCanvas.style.pointerEvents = drawMode === 'off' ? 'none' : 'auto';
      overlayCanvas.style.cursor = drawMode === 'off' ? 'default' : 'crosshair';
      document.getElementById('drawRectBtn').className = 'btn ' + (drawMode === 'rect' ? 'warn' : 'secondary');
      document.getElementById('drawPolyBtn').className = 'btn ' + (drawMode === 'poly' ? 'warn' : 'secondary');
      drawOverlay();
    }

    document.getElementById('drawRectBtn').addEventListener('click', () => setDrawMode('rect'));
    document.getElementById('drawPolyBtn').addEventListener('click', () => setDrawMode('poly'));
    document.getElementById('undoSlotBtn').addEventListener('click', () => { slots.pop(); saveSlots(); drawOverlay(); });
    document.getElementById('clearSlotsBtn').addEventListener('click', () => { slots = []; saveSlots(); drawOverlay(); });

    overlayCanvas.addEventListener('pointerdown', (e) => {
      if (drawMode === 'rect') {
        dragStart = toNorm(e);
        dragCurrent = dragStart;
      } else if (drawMode === 'poly') {
        polyPts.push(toNorm(e));
        if (polyPts.length === 4) {
          slots.push({ id: 's-' + Date.now(), label: 'ช่อง ' + (slots.length + 1), points: polyPts, occupied: false, stabilityFrames: 0 });
          saveSlots();
          setDrawMode('off');
        }
        drawOverlay();
      }
    });
    overlayCanvas.addEventListener('pointermove', (e) => {
      if (drawMode === 'rect' && dragStart) { dragCurrent = toNorm(e); drawOverlay(); }
    });
    overlayCanvas.addEventListener('pointerup', () => {
      if (drawMode === 'rect' && dragStart && dragCurrent) {
        const minX = Math.min(dragStart.x, dragCurrent.x), maxX = Math.max(dragStart.x, dragCurrent.x);
        const minY = Math.min(dragStart.y, dragCurrent.y), maxY = Math.max(dragStart.y, dragCurrent.y);
        if (maxX - minX > 0.025 && maxY - minY > 0.025) {
          slots.push({
            id: 's-' + Date.now(),
            label: 'ช่อง ' + (slots.length + 1),
            points: [{ x: minX, y: minY }, { x: maxX, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY }],
            occupied: false,
            stabilityFrames: 0
          });
          saveSlots();
        }
        setDrawMode('off');
      }
    });

    aiToggleBtn.addEventListener('click', () => {
      aiEnabled = !aiEnabled;
      aiToggleBtn.textContent = aiEnabled ? (cocoModel ? 'AI ตรวจจับรถ: เปิดอยู่' : 'กำลังโหลดโมเดล...') : 'เปิด AI ตรวจจับรถ';
      aiToggleBtn.className = 'btn ' + (aiEnabled ? 'ok' : 'secondary');
      if (!aiEnabled) { vehicles = []; updateCounters(); drawOverlay(); }
    });

    const hiddenCanvas = document.createElement('canvas');
    const VEHICLE_SET = new Set(['car', 'truck', 'bus', 'motorcycle']);
    const ANGLE_NAMES = { 'top-down': 'มุมสูงกดลง (Top-Down)', 'angled': 'มุมเฉียง (Angled CCTV)', 'eye-level': 'ระดับสายตา (Eye-Level)' };

    cocoSsd.load({ base: 'lite_mobilenet_v2' }).then(model => {
      cocoModel = model;
      aiToggleBtn.textContent = aiEnabled ? 'AI ตรวจจับรถ: เปิดอยู่' : 'เปิด AI ตรวจจับรถ';
    }).catch(() => {
      aiToggleBtn.textContent = 'โหลด AI ไม่สำเร็จ';
    });

    setInterval(async () => {
      drawOverlay();
      if (!aiEnabled || !cocoModel || !streaming || !streamImg.complete || !streamImg.naturalWidth) return;
      try {
        const scale = Math.min(1, 640 / streamImg.naturalWidth);
        const cw = Math.round(streamImg.naturalWidth * scale);
        const ch = Math.round(streamImg.naturalHeight * scale);
        hiddenCanvas.width = cw;
        hiddenCanvas.height = ch;
        const hctx = hiddenCanvas.getContext('2d');
        hctx.drawImage(streamImg, 0, 0, cw, ch);
        const preds = await cocoModel.detect(hiddenCanvas, 20, 0.35);
        const raw = preds.filter(p => VEHICLE_SET.has(p.class)).map(p => ({
          className: p.class,
          score: p.score,
          bbox: [p.bbox[0] / cw, p.bbox[1] / ch, p.bbox[2] / cw, p.bbox[3] / ch]
        }));
        const detected = analyzeAngle(raw);
        const profile = angleModeSelect.value === 'auto' ? detected : angleModeSelect.value;
        angleLabel.textContent = 'มุมกล้องที่ระบบวิเคราะห์ได้: ' + ANGLE_NAMES[profile];
        vehicles = raw.map(v => ({ ...v, footprint: getFootprint(v.bbox, profile) }));

        slots.forEach(slot => {
          let hit = false;
          for (const v of vehicles) {
            const [fx, fy, fw, fh] = v.footprint;
            let inside = 0;
            for (let gx = 0; gx < 7; gx++) {
              for (let gy = 0; gy < 7; gy++) {
                if (pointInPoly({ x: fx + ((gx + 0.5) / 7) * fw, y: fy + ((gy + 0.5) / 7) * fh }, slot.points)) inside++;
              }
            }
            if (inside / 49 >= 0.2 || pointInPoly({ x: fx + fw / 2, y: fy + fh / 2 }, slot.points)) { hit = true; break; }
          }
          slot.stabilityFrames = hit ? Math.min(3, (slot.stabilityFrames || 0) + 1) : Math.max(0, (slot.stabilityFrames || 0) - 1);
          if (slot.stabilityFrames >= 2) slot.occupied = true;
          else if (slot.stabilityFrames === 0) slot.occupied = false;
        });
        updateCounters();
        drawOverlay();
      } catch {}
    const WEB_SERVICE_URL = "${webServiceUrl}";
    async function checkBridgeAutoSync() {
      const apiBase = WEB_SERVICE_URL || window.location.origin;
      if (!apiBase || apiBase.startsWith('file:')) return;
      try {
        const res = await fetch(apiBase + '/api/bridge/live-url');
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.online && data.tunnelUrl && baseUrlInput.value !== data.tunnelUrl) {
          baseUrlInput.value = data.tunnelUrl;
          syncStatus();
        }
      } catch {}
    }
    checkBridgeAutoSync();
    setInterval(checkBridgeAutoSync, 15000);
  </script>
</body>
</html>`;
}

export function generateStandaloneHtmlLines(config: ExportConfig): AnnotatedLine[] {
  const raw = generateStandaloneHtml(config);
  const lines = raw.split('\n');
  return lines.map((line) => {
    const trimmed = line.trim();
    let explain = 'โครงสร้าง HTML / CSS / JavaScript ของหน้าเว็บพร้อมใช้งาน';
    if (trimmed.startsWith('<!doctype')) explain = 'ประกาศมาตรฐานเอกสาร HTML5';
    else if (trimmed.startsWith('<title>')) explain = 'ชื่อหน้าเว็บที่จะแสดงบนแท็บเบราว์เซอร์';
    else if (trimmed.includes('tf.min.js')) explain = 'โหลด TensorFlow.js ฟรีจาก CDN เพื่อรัน AI ในเบราว์เซอร์โดยไม่ต้องใช้เซิร์ฟเวอร์';
    else if (trimmed.includes('coco-ssd.min.js')) explain = 'โหลดโมเดล COCO-SSD สำหรับตรวจจับรถยนต์ รถกระบะ รถตู้ และมอเตอร์ไซค์';
    else if (trimmed.includes('id="pinOverlay"')) explain = 'หน้าต่างล็อกรหัสผ่าน PIN ป้องกันคนนอกเปิดดูกล้อง';
    else if (trimmed.includes('id="baseUrlInput"')) explain = 'ช่องกรอกลิงก์ Cloudflare Tunnel หรือ IP กล้อง';
    else if (trimmed.includes('id="streamImg"')) explain = 'แท็กแสดงสตรีมสดพร้อม crossorigin="anonymous" เพื่อส่งภาพให้ AI อ่านพิกเซลได้';
    else if (trimmed.includes('id="overlayCanvas"')) explain = 'แผ่น Canvas โปร่งใสที่วางทับบนวิดีโอสำหรับวาดกรอบช่องจอดและกรอบรถ';
    else if (trimmed.includes('PRESET_SLOTS')) explain = 'กรอบช่องจอดรถที่คุณวาดไว้ล่วงหน้า จะถูกฝังลงไฟล์ Export อัตโนมัติ';
    else if (trimmed.includes('function analyzeAngle')) explain = 'วิเคราะห์ขนาดรถและความเอียงกรอบเพื่อตัดสินใจมุมกล้อง (มุมสูง / มุมเฉียง / สายตา) อัตโนมัติ';
    else if (trimmed.includes('function getFootprint')) explain = 'ตัดเฉพาะส่วนฐานล้อด้านล่างของรถในมุมเฉียง เพื่อกันรถคันหน้าบังช่องจอดด้านหลัง';
    else if (trimmed.includes('function pointInPoly')) explain = 'คำนวณทางเรขาคณิตว่าฐานล้อรถเข้าไปอยู่ในกรอบช่องจอดเอียง 4 มุมหรือไม่';
    else if (trimmed.includes('cocoSsd.load')) explain = 'เริ่มโหลดโมเดล AI ครั้งเดียวตอนเปิดหน้าเว็บ';
    else if (trimmed.includes('const PIN_HASH')) explain = 'รหัส PIN ที่ถูกเข้ารหัสทางเดียวแบบ SHA-256 (ปลอดภัย ไม่เก็บรหัสจริงในโค้ด)';
    else if (trimmed.includes('function buildUrl')) explain = 'ต่อ URL ปลายทางพร้อมแนบ ?token=... อัตโนมัติถ้ามีการตั้งค่า';
    else if (trimmed.includes('function startStream')) explain = 'สั่งโหลดสตรีมภาพสดจาก /stream พร้อมเติม timestamp กันภาพค้างในแคช';
    else if (trimmed.includes('async function syncStatus')) explain = 'ดึงค่ากล้องปัจจุบันจาก /status มาอัปเดตตัวเลื่อนทั้งหมดบนหน้าเว็บ';
    else if (trimmed.includes('async function updateVar')) explain = 'ส่งคำสั่งปรับค่ากล้อง (/control?var=...&val=...) ไปยัง ESP32';
    else if (trimmed.includes('/capture')) explain = 'ดึงภาพนิ่งความละเอียดสูงจาก /capture แล้วสร้างปุ่มดาวน์โหลดไฟล์ .jpg';
    return { code: line, explain };
  });
}
