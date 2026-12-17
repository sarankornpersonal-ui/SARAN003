import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  HelpCircle,
  Lock,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import {
  AllInOneDailySummaryPanel,
  type OverviewTargetTab,
} from "./AllInOneDailySummaryPanel";
import { MoodTrendChart } from "./MoodTrendChart";
import { ProjectEvaluationPanel } from "./ProjectEvaluationPanel";
import { CognitiveSecurityArchitecturePanel } from "./CognitiveSecurityArchitecturePanel";
import type {
  AiPersonalityPreset,
  CareVaultSnapshot,
  Esp32BoardModel,
  FactCheckVerdict,
  MemoryTestForm,
  MemoryTestPhase,
  PatientProfile,
  RoutineCategory,
  SpokenLanguage,
} from "../types/assistant";

export type CareTabId = "overview" | "profile" | "routines" | "logs" | "esp32" | "eval" | "architecture";

const CARE_ROOM_TABS: Array<{ id: CareTabId; th: string; en: string }> = [
  { id: "overview", th: "สรุปประจำวัน", en: "Daily Summary" },
  { id: "routines", th: "กิจวัตร & ยา", en: "Routines & Meds" },
  { id: "logs", th: "ประวัติคุย & อารมณ์", en: "History & Mood" },
  { id: "profile", th: "ข้อมูลผู้สูงอายุ & บุคลิก AI", en: "Profile & AI Persona" },
  { id: "esp32", th: "อุปกรณ์ ESP32-S3 / C6", en: "ESP32-S3 / C6" },
  { id: "eval", th: "วัดผลโครงงาน", en: "Project Eval" },
  { id: "architecture", th: "สถาปัตยกรรม", en: "Architecture" },
];

const AI_PERSONALITY_OPTIONS: Array<{
  id: AiPersonalityPreset;
  thTitle: string;
  enTitle: string;
  thDesc: string;
  enDesc: string;
  defaultRoleTh: string;
}> = [
  {
    id: "warm_gentle",
    thTitle: "อบอุ่น อ่อนโยน เหมือนลูกหลาน",
    enTitle: "Warm & Gentle Family Care",
    thDesc: "พูดช้า ชัด ใจเย็น ให้กำลังใจอ่อนโยน เหมาะกับผู้สูงอายุทั่วไปและผู้มีภาวะหลงลืม",
    enDesc: "Slow, gentle, patient family companion for everyday elder & memory care.",
    defaultRoleTh: "น้องอุ่นใจ",
  },
  {
    id: "cheerful_humorous",
    thTitle: "ร่าเริง อารมณ์ดี ชวนยิ้ม",
    enTitle: "Cheerful & Lighthearted",
    thDesc: "สดใส มีอารมณ์ขันเบาๆ ชวนเล่นเกมคำศัพท์ เล่าเรื่องสนุกไม่ให้เหงาช่วงกลางวัน",
    enDesc: "Upbeat, warm humor, playful cognitive games to brighten daytime hours.",
    defaultRoleTh: "น้องอารมณ์ดี",
  },
  {
    id: "calm_storyteller",
    thTitle: "สุขุม นุ่มนวล นักเล่าเรื่อง",
    enTitle: "Calm Storyteller",
    thDesc: "น้ำเสียงสงบ นุ่มลึก เหมาะชวนรำลึกความหลัง ประวัติศาสตร์ วัฒนธรรม หรือผ่อนคลายก่อนนอน",
    enDesc: "Calm, reassuring pace ideal for reminiscence therapy and evening wind-down.",
    defaultRoleTh: "คุณเล่าเรื่อง",
  },
  {
    id: "energetic_coach",
    thTitle: "กระฉับกระเฉง เพื่อนคู่คิดชวนขยับ",
    enTitle: "Energetic Activity Coach",
    thDesc: "กระตือรือร้น ชวนทำกิจวัตร ฝึกจำ ทบทวนข่าว และยืดเหยียดเบาๆ อย่างมีพลังบวก",
    enDesc: "Upbeat, motivating coach encouraging daily routines, brain games, and gentle activity.",
    defaultRoleTh: "โค้ชอุ่นใจ",
  },
  {
    id: "custom",
    thTitle: "กำหนดบุคลิกเอง (Custom)",
    enTitle: "Custom Personality",
    thDesc: "ใช้คำอธิบายบุคลิกภาพ วิธีเรียกชื่อ และสไตล์การพูดที่คุณออกแบบเองด้านล่างเป็นหลัก",
    enDesc: "Follows your custom persona instructions and speaking style notes below.",
    defaultRoleTh: "เพื่อนคู่ใจ",
  },
];

interface CaregiverVaultPanelProps {
  activeTab: CareTabId;
  language: SpokenLanguage;
  careToken: string | null;
  passcodeConfigured: boolean;
  passcodeSource: "env" | "claimed" | "unclaimed";
  vault: CareVaultSnapshot | null;
  loadingVault: boolean;
  onUnlockSuccess: (token: string) => void;
  onAuthFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onRefreshVault: () => Promise<void>;
  onRefreshSummary: () => Promise<void>;
  onSwitchProfile?: (profileId: string) => Promise<void> | void;
  onSelectTab?: (tab: CareTabId) => void;
}

const CATEGORY_LABELS: Record<RoutineCategory, string> = {
  medication: "ทานยา",
  hydration: "ดื่มน้ำ",
  meal: "อาหาร",
  safety: "ความปลอดภัยบ้าน",
  activity: "กิจกรรม/ความจำ",
};

const ALERT_CATEGORY_LABELS: Record<string, string> = {
  medical: "อาการทางกาย/อุบัติเหตุ",
  disorientation: "สับสน/หลงทาง",
  scam_risk: "ความเสี่ยงมิจฉาชีพ",
  home_safety: "ความปลอดภัยในบ้าน",
  sos_button: "ปุ่มฉุกเฉิน SOS",
};

const SEVERITY_LABELS: Record<string, string> = {
  critical: "เร่งด่วนมาก",
  high: "สำคัญ",
  medium: "เฝ้าระวัง",
};

const ROUTINE_PRESETS: Array<{
  time: string;
  title: string;
  category: RoutineCategory;
  details: string;
}> = [
  {
    time: "07:30",
    title: "ทานอาหารเช้า",
    category: "meal",
    details: "ข้าวต้มหรืออาหารอ่อนย่อยง่าย พร้อมน้ำอุ่น",
  },
  {
    time: "08:00",
    title: "ทานยาหลังอาหารเช้า",
    category: "medication",
    details: "เม็ดสีขาว 1 เม็ด พร้อมน้ำอุ่น 1 แก้ว",
  },
  {
    time: "12:00",
    title: "ทานอาหารกลางวัน",
    category: "meal",
    details: "ทานให้ครบมื้อและพักผ่อนหลังอาหาร",
  },
  {
    time: "14:30",
    title: "ดื่มน้ำเปล่าช่วงบ่าย",
    category: "hydration",
    details: "ดื่มน้ำสะอาด 1 แก้ว นั่งพักในบ้าน",
  },
  {
    time: "18:00",
    title: "ทานอาหารเย็น",
    category: "meal",
    details: "อาหารเย็นย่อยง่าย ไม่ทานดึกเกินไป",
  },
  {
    time: "20:00",
    title: "ตรวจปิดเตาแก๊สและล็อกประตู",
    category: "safety",
    details: "ปิดวาล์วแก๊ส ล็อกประตูหน้าต่าง เปิดไฟทางเดินห้องน้ำ",
  },
  {
    time: "21:00",
    title: "เตรียมตัวเข้านอน",
    category: "activity",
    details: "เข้าห้องน้ำ ปิดไฟหลัก เปิดไฟทางเดินให้เรียบร้อย",
  },
];

function getTodayIsoBangkok(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function buildEsp32ArduinoSnippet(
  host: string,
  sampleToken: string,
  boardModel: Esp32BoardModel = "esp32-c6",
  useSsl = true,
  portNumber = 443
): string {
  const cleanHostOnly = (host || "your-app-domain.run.app").replace(/:\d+$/, "");
  const tokenVal = sampleToken || "YOUR_DEVICE_TOKEN_FROM_MINDCLIP";
  const isC6 = boardModel === "esp32-c6";
  const lrcPin = isC6 ? 7 : 15;
  const bclkPin = isC6 ? 6 : 18;
  const dinPin = isC6 ? 8 : 21;
  const btnPin = isC6 ? 9 : 0;
  const micSckPin = isC6 ? 6 : 4;   // C6 แชร์ BCLK/SCK ร่วมกับลำโพง (GPIO 6), S3 แยกบัส I2S1 (GPIO 4)
  const micWsPin = isC6 ? 7 : 5;    // C6 แชร์ LRC/WS ร่วมกับลำโพง (GPIO 7), S3 แยกบัส I2S1 (GPIO 5)
  const micSdPin = isC6 ? 2 : 6;    // C6 ใช้ GPIO 2 (ไม่ชนขา strapping), S3 ใช้ GPIO 6
  const boardTag = isC6 ? "esp32-c6" : "esp32-s3";

  return `#include <WiFi.h>
#include <WebSocketsClient.h> // ติดตั้งผ่าน Library Manager: "WebSockets" โดย Markus Sattler (Links2004 v2.4.0+)
#include <time.h>
#include <math.h>
#include <driver/gpio.h>

// ใช้ ESP-IDF v5 Native I2S Standard Driver (Core 3.x+) เพื่อให้กำหนด 32-bit Mono Left + Short Timeout (ไม่ใช้ portMAX_DELAY)
#if ESP_ARDUINO_VERSION >= ESP_ARDUINO_VERSION_VAL(3, 0, 0)
  #include <driver/i2s_std.h>
  #define USE_IDF5_I2S_STD 1
#else
  #include <driver/i2s.h>
  #define USE_IDF5_I2S_STD 0
#endif

#define IS_ESP32_C6 ${isC6 ? 1 : 0}

// ============================================================================
// MindClip (บ้านอุ่นใจ Care) — Clip-On (${isC6 ? "ESP32-C6" : "ESP32-S3"} + MAX98357A + INMP441)
// I2S Mode: 32-bit Mono Left, 16,000 Hz (ตรงกับผลทดสอบ Loopback บนชิป + ไม่บล็อก Wi-Fi)
// - กดปุ่ม 1 ครั้ง -> พูด "เริ่มการสนทนา" / "หยุดสนทนา"
// - กดปุ่มค้าง 3 วิ -> เปิดไซเรนฉุกเฉิน SOS ในเครื่อง + แจ้งเตือนผู้ดูแลทันที
// ============================================================================
const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
const char* MINDCLIP_HOST = "${cleanHostOnly}";
const uint16_t MINDCLIP_PORT = ${portNumber};
const bool MINDCLIP_USE_SSL = ${useSsl ? "true" : "false"}; // true = wss:// (HTTPS), false = ws:// (LAN)
const char* DEVICE_TOKEN = "${tokenVal}";
const char* BOARD_MODEL = "${boardTag}";

// ตารางขาต่อสาย (${isC6 ? "ESP32-C6 Full-Duplex บน I2S_NUM_0 แชร์ BCLK/LRC" : "ESP32-S3 แยก TX (I2S_NUM_0) และ RX (I2S_NUM_1)"})
// - INMP441 (ไมค์): SCK -> GPIO ${micSckPin} | WS -> GPIO ${micWsPin} | SD -> GPIO ${micSdPin} | L/R -> GND (Left!) | VDD -> 3.3V
// - MAX98357A (ลำโพง): LRC -> GPIO ${lrcPin} | BCLK -> GPIO ${bclkPin} | DIN -> GPIO ${dinPin} | SD -> 3.3V | GAIN -> ลอย (9dB) | VIN -> 5V
#define SPK_LRC    ${lrcPin}
#define SPK_BCLK   ${bclkPin}
#define SPK_DIN    ${dinPin}
#define MIC_SCK    ${micSckPin}
#define MIC_WS     ${micWsPin}
#define MIC_SD     ${micSdPin}
#define ACTION_BTN ${btnPin}

// ปรับเกนเสียงพูด + ป้องกันการแตก (Anti-Clipping)
#define SPK_GAIN   1.25f
#define MIC_GAIN   1.65f
#define I2S_SAMPLE_RATE 16000

WebSocketsClient webSocket;

#if USE_IDF5_I2S_STD
i2s_chan_handle_t tx_handle = NULL;
i2s_chan_handle_t rx_handle = NULL;
#endif

bool liveReady = false;
bool conversationActive = false;
bool serverMicMuted = false;
unsigned long micEchoHoldUntil = 0;

// Speaker Non-Blocking Ring Buffer (16,384 samples = ~1.02s @ 16kHz) ป้องกัน I2S write บล็อก Wi-Fi/WebSocket
#define SPK_RING_CAP 16384
int16_t spkRing[SPK_RING_CAP];
size_t spkReadPos = 0;
size_t spkWritePos = 0;
size_t spkCount = 0;
int32_t tx32Chunk[256];
int16_t sirenBuffer[256];

// INMP441 Mic Capture + Wi-Fi Jitter Ring Buffer (512 samples/chunk = 1024 bytes = 32ms)
#define MIC_READ_SAMPLES  512
#define TX_CHUNK_SAMPLES  512
#define MIC_RING_CAP      4096

int32_t rxRawBuf[MIC_READ_SAMPLES];
int16_t micRing[MIC_RING_CAP];
size_t micReadPos = 0;
size_t micWritePos = 0;
size_t micCount = 0;
int16_t txMicChunk[TX_CHUNK_SAMPLES];

// DC-Blocker High-Pass Filter (~100Hz) ตัดไฟตรง/ลมกระแทกจากไมค์ INMP441
float hpPrevIn = 0.0f;
float hpPrevOut = 0.0f;
double telemSumSq = 0.0;
int32_t telemPeak = 0;
size_t telemSamples = 0;
unsigned long lastTelemAt = 0;

// ปุ่มกด + ไซเรนฉุกเฉิน (ป้องกันสัญญาณรบกวน/ขาลอย/ค้างตอนบูต ทำให้ไซเรนไม่ดังเองโดยไม่ตั้งใจ)
#define ENABLE_HARDWARE_SOS_SIREN 1
bool btnLastRaw = HIGH;
bool btnStableState = HIGH;
bool btnWaitingCleanHigh = true;
unsigned long btnBootGuardUntil = 0;
unsigned long btnHighStreakAt = 0;
unsigned long btnLastDebounceAt = 0;
unsigned long btnPressedAt = 0;
bool sosTriggeredDuringHold = false;
const unsigned long BTN_DEBOUNCE_MS = 60;
const unsigned long SOS_HOLD_MS = 3000;

unsigned long sirenActiveUntil = 0;
unsigned long lastPingAt = 0;
unsigned long totalRxAudioBytes = 0;
float sirenCarrierPhase = 0.0f;
float sirenLfoPhase = 0.0f;

static inline int16_t clampInt16(int32_t v) {
  if (v > 32767) return 32767;
  if (v < -32767) return -32767;
  return (int16_t)v;
}

static inline int16_t applySpeakerGain(int16_t sample) {
  float scaled = (float)sample * SPK_GAIN;
  // Soft limiter กันเสียงแตกเมื่อเกนสูง
  if (scaled > 30000.0f) scaled = 30000.0f + (scaled - 30000.0f) * 0.25f;
  else if (scaled < -30000.0f) scaled = -30000.0f + (scaled + 30000.0f) * 0.25f;
  return clampInt16((int32_t)scaled);
}

static inline int16_t convertInmp441Sample(int32_t raw32) {
  // INMP441 ส่ง 24-bit signed MSB-aligned ในกรอบ 32-bit -> shift ขวา 15 บิต + High-pass + MIC_GAIN
  float s = (float)(raw32 >> 15);
  float hp = s - hpPrevIn + 0.995f * hpPrevOut;
  hpPrevIn = s;
  hpPrevOut = hp;
  float amplified = hp * MIC_GAIN;
  // Soft knee + clamp ป้องกัน clipping เวลาพูดใกล้คลิปหนีบ
  if (amplified > 28000.0f) amplified = 28000.0f + (amplified - 28000.0f) * 0.25f;
  else if (amplified < -28000.0f) amplified = -28000.0f + (amplified + 28000.0f) * 0.25f;
  return clampInt16((int32_t)amplified);
}

void resetMicBuffers() {
  micReadPos = 0;
  micWritePos = 0;
  micCount = 0;
}

void pushMicSample(int16_t s) {
  micRing[micWritePos] = s;
  micWritePos = (micWritePos + 1) % MIC_RING_CAP;
  if (micCount < MIC_RING_CAP) {
    micCount++;
  } else {
    micReadPos = (micReadPos + 1) % MIC_RING_CAP;
  }
}

void pushSpeakerPcm16(const uint8_t* data, size_t bytes) {
  if (!data || bytes < 2) return;
  const int16_t* samples = (const int16_t*)data;
  size_t count = bytes / 2;
  for (size_t i = 0; i < count; i++) {
    spkRing[spkWritePos] = samples[i];
    spkWritePos = (spkWritePos + 1) % SPK_RING_CAP;
    if (spkCount < SPK_RING_CAP) {
      spkCount++;
    } else {
      spkReadPos = (spkReadPos + 1) % SPK_RING_CAP;
    }
  }
}

size_t writeBatch32ToTxShortTimeout(const int16_t* mono, size_t count, uint32_t timeoutMs) {
  if (!mono || count == 0) return 0;
  if (count > 256) count = 256;
  for (size_t i = 0; i < count; i++) {
    tx32Chunk[i] = ((int32_t)applySpeakerGain(mono[i])) << 16;
  }
  size_t bytesWritten = 0;
#if USE_IDF5_I2S_STD
  if (!tx_handle) return 0;
  i2s_channel_write(tx_handle, tx32Chunk, count * sizeof(int32_t), &bytesWritten, pdMS_TO_TICKS(timeoutMs));
#else
  i2s_write(I2S_NUM_0, tx32Chunk, count * sizeof(int32_t), &bytesWritten, pdMS_TO_TICKS(timeoutMs));
#endif
  return bytesWritten / sizeof(int32_t);
}

void drainSpeakerRingToI2S() {
  int maxPasses = 3; // เขียนครั้งละไม่เกิน ~48ms แล้วคืน CPU ให้ Wi-Fi ทันที
  while (spkCount > 0 && maxPasses-- > 0) {
    size_t batch = spkCount;
    if (batch > 256) batch = 256;
    int16_t linear[256];
    for (size_t i = 0; i < batch; i++) {
      linear[i] = spkRing[(spkReadPos + i) % SPK_RING_CAP];
    }
    size_t consumed = writeBatch32ToTxShortTimeout(linear, batch, 8); // Timeout สั้น 8ms (ไม่ใช้ portMAX_DELAY!)
    if (consumed == 0) break; // DMA เต็มชั่วคราว -> ปล่อยให้ loop() รอบถัดไปทำงานต่อทันที
    spkReadPos = (spkReadPos + consumed) % SPK_RING_CAP;
    spkCount -= consumed;
  }
}

void flushSpeakerBuffer() {
  spkReadPos = 0;
  spkWritePos = 0;
  spkCount = 0;
  int16_t zeros[128] = {0};
  writeBatch32ToTxShortTimeout(zeros, 128, 12);
#if !USE_IDF5_I2S_STD
  i2s_zero_dma_buffer(I2S_NUM_0);
#endif
}

void playBootChime() {
  const float sr = (float)I2S_SAMPLE_RATE;
  const float freqs[2] = { 523.25f, 659.25f };
  for (int n = 0; n < 2; n++) {
    float phase = 0.0f;
    int totalSamples = (n == 0) ? 1400 : 1800;
    int16_t monoBuf[256];
    int offset = 0;
    while (offset < totalSamples) {
      int batch = totalSamples - offset;
      if (batch > 256) batch = 256;
      for (int i = 0; i < batch; i++) {
        float env = 1.0f;
        int pos = offset + i;
        if (pos < 160) env = (float)pos / 160.0f;
        else if (pos > totalSamples - 240) env = (float)(totalSamples - pos) / 240.0f;
        phase += (2.0f * (float)M_PI * freqs[n]) / sr;
        if (phase > 2.0f * (float)M_PI) phase -= 2.0f * (float)M_PI;
        monoBuf[i] = (int16_t)(sinf(phase) * 8500.0f * env);
      }
      size_t sent = 0;
      while (sent < (size_t)batch) {
        size_t w = writeBatch32ToTxShortTimeout(monoBuf + sent, (size_t)batch - sent, 20);
        if (w == 0) delay(2);
        else sent += w;
      }
      offset += batch;
    }
  }
  flushSpeakerBuffer();
  micEchoHoldUntil = millis() + 450;
}

void writeHardwareSirenChunk() {
  const float sr = (float)I2S_SAMPLE_RATE;
  for (int i = 0; i < 256; i++) {
    sirenLfoPhase += (2.0f * (float)M_PI * 2.4f) / sr;
    if (sirenLfoPhase > 2.0f * (float)M_PI) sirenLfoPhase -= 2.0f * (float)M_PI;
    float lfo = 0.5f - 0.5f * cosf(sirenLfoPhase);
    float freq = 740.0f + lfo * 640.0f;
    sirenCarrierPhase += (2.0f * (float)M_PI * freq) / sr;
    if (sirenCarrierPhase > 2.0f * (float)M_PI) sirenCarrierPhase -= 2.0f * (float)M_PI;
    sirenBuffer[i] = (int16_t)(sinf(sirenCarrierPhase) * 20000.0f);
  }
  writeBatch32ToTxShortTimeout(sirenBuffer, 256, 15);
}

void setupI2SAudio() {
#if USE_IDF5_I2S_STD
  #if IS_ESP32_C6
  // ESP32-C6 Full-Duplex บน I2S_NUM_0 (แชร์ BCLK=6, WS=7) แบบ 32-bit Mono Left 16kHz ตรงกับ Loopback ที่เสถียร
  i2s_chan_config_t chan_cfg = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  chan_cfg.dma_desc_num = 8;
  chan_cfg.dma_frame_num = 512;
  chan_cfg.auto_clear = true;
  if (i2s_new_channel(&chan_cfg, &tx_handle, &rx_handle) != ESP_OK) {
    Serial.println("[MindClip] ESP32-C6 I2S full-duplex alloc failed!");
    return;
  }

  i2s_std_config_t std_cfg = {};
  std_cfg.clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(I2S_SAMPLE_RATE);
  std_cfg.slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO);
  std_cfg.slot_cfg.slot_mask = I2S_STD_SLOT_LEFT;
  std_cfg.gpio_cfg.mclk = I2S_GPIO_UNUSED;
  std_cfg.gpio_cfg.bclk = (gpio_num_t)SPK_BCLK;
  std_cfg.gpio_cfg.ws   = (gpio_num_t)SPK_LRC;
  std_cfg.gpio_cfg.dout = (gpio_num_t)SPK_DIN;
  std_cfg.gpio_cfg.din  = (gpio_num_t)MIC_SD;
  std_cfg.gpio_cfg.invert_flags.mclk_inv = false;
  std_cfg.gpio_cfg.invert_flags.bclk_inv = false;
  std_cfg.gpio_cfg.invert_flags.ws_inv   = false;

  if (i2s_channel_init_std_mode(tx_handle, &std_cfg) != ESP_OK ||
      i2s_channel_init_std_mode(rx_handle, &std_cfg) != ESP_OK) {
    Serial.println("[MindClip] ESP32-C6 I2S std mode init failed!");
    return;
  }
  i2s_channel_enable(tx_handle);
  i2s_channel_enable(rx_handle);
  Serial.println("[MindClip] ESP32-C6 Full-Duplex 32-bit Mono Left 16kHz Ready!");
  #else
  // ESP32-S3 แยกบัส I2S_NUM_0 (TX ลำโพง) และ I2S_NUM_1 (RX ไมค์ INMP441)
  i2s_chan_config_t tx_chan_cfg = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  tx_chan_cfg.dma_desc_num = 8;
  tx_chan_cfg.dma_frame_num = 512;
  tx_chan_cfg.auto_clear = true;
  if (i2s_new_channel(&tx_chan_cfg, &tx_handle, NULL) == ESP_OK) {
    i2s_std_config_t tx_cfg = {};
    tx_cfg.clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(I2S_SAMPLE_RATE);
    tx_cfg.slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO);
    tx_cfg.slot_cfg.slot_mask = I2S_STD_SLOT_LEFT;
    tx_cfg.gpio_cfg.mclk = I2S_GPIO_UNUSED;
    tx_cfg.gpio_cfg.bclk = (gpio_num_t)SPK_BCLK;
    tx_cfg.gpio_cfg.ws   = (gpio_num_t)SPK_LRC;
    tx_cfg.gpio_cfg.dout = (gpio_num_t)SPK_DIN;
    tx_cfg.gpio_cfg.din  = I2S_GPIO_UNUSED;
    i2s_channel_init_std_mode(tx_handle, &tx_cfg);
    i2s_channel_enable(tx_handle);
  }

  i2s_chan_config_t rx_chan_cfg = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_1, I2S_ROLE_MASTER);
  rx_chan_cfg.dma_desc_num = 8;
  rx_chan_cfg.dma_frame_num = 512;
  if (i2s_new_channel(&rx_chan_cfg, NULL, &rx_handle) == ESP_OK) {
    i2s_std_config_t rx_cfg = {};
    rx_cfg.clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(I2S_SAMPLE_RATE);
    rx_cfg.slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO);
    rx_cfg.slot_cfg.slot_mask = I2S_STD_SLOT_LEFT;
    rx_cfg.gpio_cfg.mclk = I2S_GPIO_UNUSED;
    rx_cfg.gpio_cfg.bclk = (gpio_num_t)MIC_SCK;
    rx_cfg.gpio_cfg.ws   = (gpio_num_t)MIC_WS;
    rx_cfg.gpio_cfg.dout = I2S_GPIO_UNUSED;
    rx_cfg.gpio_cfg.din  = (gpio_num_t)MIC_SD;
    i2s_channel_init_std_mode(rx_handle, &rx_cfg);
    i2s_channel_enable(rx_handle);
  }
  Serial.println("[MindClip] ESP32-S3 Dual-Bus 32-bit Mono Left 16kHz Ready!");
  #endif
#else
  // Arduino-ESP32 Core 2.x (เฉพาะ ESP32-S3)
  i2s_config_t spkCfg = {
    .mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_TX),
    .sample_rate = I2S_SAMPLE_RATE,
    .bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT,
    .channel_format = I2S_CHANNEL_FMT_ONLY_LEFT,
    .communication_format = I2S_COMM_FORMAT_STAND_I2S,
    .intr_alloc_flags = ESP_INTR_FLAG_LEVEL1,
    .dma_buf_count = 8,
    .dma_buf_len = 512,
    .use_apll = false,
    .tx_desc_auto_clear = true
  };
  i2s_pin_config_t spkPins = {
    .bck_io_num = SPK_BCLK, .ws_io_num = SPK_LRC, .data_out_num = SPK_DIN, .data_in_num = -1
  };
  i2s_driver_install(I2S_NUM_0, &spkCfg, 0, NULL);
  i2s_set_pin(I2S_NUM_0, &spkPins);
  i2s_zero_dma_buffer(I2S_NUM_0);

  i2s_config_t micCfg = {
    .mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX),
    .sample_rate = I2S_SAMPLE_RATE,
    .bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT,
    .channel_format = I2S_CHANNEL_FMT_ONLY_LEFT,
    .communication_format = I2S_COMM_FORMAT_STAND_I2S,
    .intr_alloc_flags = ESP_INTR_FLAG_LEVEL1,
    .dma_buf_count = 8,
    .dma_buf_len = 512,
    .use_apll = false
  };
  i2s_pin_config_t micPins = {
    .bck_io_num = MIC_SCK, .ws_io_num = MIC_WS, .data_out_num = -1, .data_in_num = MIC_SD
  };
  i2s_driver_install(I2S_NUM_1, &micCfg, 0, NULL);
  i2s_set_pin(I2S_NUM_1, &micPins);
  Serial.println("[MindClip] ESP32-S3 Core 2.x Ready!");
#endif
  playBootChime();
}

void processInmp441Capture() {
  unsigned long now = millis();
  bool echoLocked = !liveReady || !conversationActive || serverMicMuted || (spkCount > 0) || (now < micEchoHoldUntil) || (now < sirenActiveUntil);
  int maxPasses = echoLocked ? 6 : 2;

  while (maxPasses-- > 0) {
    size_t bytesRead = 0;
#if USE_IDF5_I2S_STD
    if (!rx_handle) break;
    esp_err_t err = i2s_channel_read(rx_handle, rxRawBuf, sizeof(rxRawBuf), &bytesRead, pdMS_TO_TICKS(echoLocked ? 2 : 5));
    if (err != ESP_OK && bytesRead == 0) break;
#else
    i2s_read(I2S_NUM_1, rxRawBuf, sizeof(rxRawBuf), &bytesRead, pdMS_TO_TICKS(echoLocked ? 2 : 5));
#endif
    size_t samplesRead = bytesRead / sizeof(int32_t);
    if (samplesRead == 0) break;

    if (!echoLocked) {
      for (size_t i = 0; i < samplesRead; i++) {
        int16_t pcm16 = convertInmp441Sample(rxRawBuf[i]);
        pushMicSample(pcm16);
        int32_t absV = pcm16 < 0 ? -pcm16 : pcm16;
        if (absV > telemPeak) telemPeak = absV;
        telemSumSq += (double)pcm16 * (double)pcm16;
        telemSamples++;
      }
      if (now - lastTelemAt >= 2500 && telemSamples > 0) {
        lastTelemAt = now;
        float rms = sqrtf((float)(telemSumSq / (double)telemSamples));
        Serial.printf("[MindClip] INMP441 TX rms=%.0f peak=%ld ring=%u\\n", rms, (long)telemPeak, (unsigned)micCount);
        telemSumSq = 0.0;
        telemPeak = 0;
        telemSamples = 0;
      }
    }
  }

  if (echoLocked) {
    // ระบาย RX DMA ทิ้งต่อเนื่องตลอดช่วง AI พูด / หยุดคุย เพื่อไม่ให้เสียงสะท้อนหลุดขึ้นเซิร์ฟเวอร์
    resetMicBuffers();
    return;
  }
}

void drainJitterRingOverWifi() {
  unsigned long now = millis();
  if (!liveReady || !conversationActive || serverMicMuted || (spkCount > 0) || (now < micEchoHoldUntil) || (now < sirenActiveUntil)) {
    return;
  }
  int maxPerLoop = 2; // ส่งทีละ 512 samples (1,024 bytes = 32ms) ไม่เกิน 2 ก้อนต่อรอบ loop()
  while (micCount >= TX_CHUNK_SAMPLES && maxPerLoop-- > 0) {
    for (size_t i = 0; i < TX_CHUNK_SAMPLES; i++) {
      txMicChunk[i] = micRing[micReadPos];
      micReadPos = (micReadPos + 1) % MIC_RING_CAP;
    }
    micCount -= TX_CHUNK_SAMPLES;
    webSocket.sendBIN((uint8_t*)txMicChunk, TX_CHUNK_SAMPLES * sizeof(int16_t));
  }
}

void onWebSocketEvent(WStype_t type, uint8_t* payload, size_t length) {
  if (type == WStype_CONNECTED) {
    liveReady = true;
    serverMicMuted = false;
    resetMicBuffers();
    flushSpeakerBuffer();
    lastPingAt = millis();
    Serial.println("[MindClip] WebSocket Connected (INMP441 + MAX98357A Ready)!");
  } else if (type == WStype_DISCONNECTED) {
    liveReady = false;
    serverMicMuted = false;
    resetMicBuffers();
    flushSpeakerBuffer();
    Serial.println("[MindClip] WebSocket Disconnected, reconnecting...");
  } else if (type == WStype_ERROR) {
    Serial.println("[MindClip] WebSocket Error!");
  } else if (type == WStype_TEXT && length > 0) {
    String txt = String((const char*)payload).substring(0, length);
    if (txt.indexOf("\\"mic_gate\\"") >= 0) {
      if (txt.indexOf("\\"muted\\":true") >= 0) {
        serverMicMuted = true;
        micEchoHoldUntil = millis() + 750;
        resetMicBuffers();
      } else if (txt.indexOf("\\"muted\\":false") >= 0) {
        serverMicMuted = false;
        micEchoHoldUntil = millis() + 200;
        resetMicBuffers();
      }
    } else if (txt.indexOf("\\"ready\\"") >= 0 || txt.indexOf("\\"conversation_state\\"") >= 0) {
      if (txt.indexOf("\\"active\\":true") >= 0 || txt.indexOf("\\"conversationActive\\":true") >= 0) {
        conversationActive = true;
      } else if (txt.indexOf("\\"active\\":false") >= 0 || txt.indexOf("\\"conversationActive\\":false") >= 0) {
        conversationActive = false;
        resetMicBuffers();
        flushSpeakerBuffer();
      }
    } else if (txt.indexOf("\\"interrupted\\"") >= 0) {
      flushSpeakerBuffer();
    } else if (txt.indexOf("\\"stop_siren\\"") >= 0) {
      sirenActiveUntil = 0;
      micEchoHoldUntil = millis() + 300;
      flushSpeakerBuffer();
      Serial.println("[MindClip] Remote stop_siren -> Siren silenced");
    }
  } else if (type == WStype_BIN && length >= 2) {
    totalRxAudioBytes += length;
    micEchoHoldUntil = millis() + 720; // ปิดไมค์ทันที + หน่วงหางเสียง 720ms กันเสียงสะท้อน
    resetMicBuffers();
    if (totalRxAudioBytes <= length || (totalRxAudioBytes % 32768) < length) {
      Serial.printf("[MindClip] AI Speaker RX: %u bytes (total=%lu)\\n", (unsigned)length, totalRxAudioBytes);
    }
    if (millis() >= sirenActiveUntil) {
      pushSpeakerPcm16(payload, length); // เก็บลง Ring Buffer ทันที ไม่บล็อก Wi-Fi!
    }
  }
}

void handleActionButton() {
  unsigned long now = millis();
  if (now < btnBootGuardUntil) return;

  bool raw = digitalRead(ACTION_BTN);
  // หากขาปุ่มค้าง LOW ตั้งแต่เปิดเครื่องหรือสายหลุด ต้องรอให้กลับเป็น HIGH นิ่งอย่างน้อย 120ms ก่อนจึงจะรับคำสั่ง (กันไซเรนดังเองตอนบูต)
  if (btnWaitingCleanHigh) {
    if (raw == HIGH) {
      if (btnHighStreakAt == 0) btnHighStreakAt = now;
      if (now - btnHighStreakAt >= 120) {
        btnWaitingCleanHigh = false;
        btnLastRaw = HIGH;
        btnStableState = HIGH;
        btnLastDebounceAt = now;
      }
    } else {
      btnHighStreakAt = 0;
    }
    return;
  }

  if (raw != btnLastRaw) {
    btnLastDebounceAt = now;
    btnLastRaw = raw;
  }

  if ((now - btnLastDebounceAt) >= BTN_DEBOUNCE_MS && raw != btnStableState) {
    btnStableState = raw;
    if (btnStableState == LOW) {
      btnPressedAt = now;
      sosTriggeredDuringHold = false;
    } else {
      unsigned long heldMs = now - btnPressedAt;
      if (!sosTriggeredDuringHold && heldMs >= BTN_DEBOUNCE_MS && heldMs < SOS_HOLD_MS) {
        conversationActive = !conversationActive;
        resetMicBuffers();
        if (liveReady) {
          if (conversationActive) {
            Serial.println("[MindClip] Button -> conversation_start");
            webSocket.sendTXT("{\\"type\\":\\"conversation_start\\"}");
          } else {
            Serial.println("[MindClip] Button -> conversation_stop");
            flushSpeakerBuffer();
            webSocket.sendTXT("{\\"type\\":\\"conversation_stop\\"}");
          }
        } else {
          Serial.println("[MindClip] Button pressed while offline!");
        }
      }
    }
  }

  // SOS ทำงานเฉพาะเมื่อปุ่มค้าง LOW ต่อเนื่องจริง 3 วินาทีเต็มโดยไม่เด้งขึ้น HIGH
  if (ENABLE_HARDWARE_SOS_SIREN &&
      btnStableState == LOW &&
      raw == LOW &&
      !sosTriggeredDuringHold &&
      (now - btnPressedAt >= SOS_HOLD_MS)) {
    sosTriggeredDuringHold = true;
    sirenActiveUntil = now + 7000;
    micEchoHoldUntil = now + 7600;
    resetMicBuffers();
    flushSpeakerBuffer();
    Serial.println("[MindClip] Button HOLD 3s -> button_sos!");
    if (liveReady) {
      webSocket.sendTXT("{\\"type\\":\\"button_sos\\",\\"holdDurationMs\\":3000,\\"localSiren\\":true}");
    }
  }
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\\n[MindClip] Booting Clip-On I2S (32-bit Mono Left 16kHz)...");
  pinMode(ACTION_BTN, INPUT_PULLUP);
  btnWaitingCleanHigh = true;
  btnHighStreakAt = 0;

  setupI2SAudio();

  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false); // ปิด Wi-Fi Power-Save ลดอาการกระตุก/ดีเลย์จาก DTIM
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("[MindClip] Connecting WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(300);
    Serial.print(".");
  }
  Serial.printf("\\n[MindClip] WiFi IP: %s RSSI: %d dBm\\n", WiFi.localIP().toString().c_str(), WiFi.RSSI());

  if (MINDCLIP_USE_SSL) {
    configTime(7 * 3600, 0, "pool.ntp.org", "time.nist.gov");
    unsigned long ntpStart = millis();
    while (time(nullptr) < 1700000000 && (millis() - ntpStart < 5000)) {
      delay(150);
    }
  }

  String path = String("/ws/esp32?rate=16000&mic=1&board=") + BOARD_MODEL + "&token=" + DEVICE_TOKEN;
  if (MINDCLIP_USE_SSL) {
    webSocket.beginSSL(MINDCLIP_HOST, MINDCLIP_PORT, path.c_str(), "", "");
  } else {
    webSocket.begin(MINDCLIP_HOST, MINDCLIP_PORT, path.c_str());
  }
  webSocket.onEvent(onWebSocketEvent);
  webSocket.setReconnectInterval(3000);
  webSocket.enableHeartbeat(15000, 3000, 2);
  btnBootGuardUntil = millis() + 2000; // หน่วง 2 วิหลังบูต/ต่อ Wi-Fi ป้องกันปุ่มลั่นตอนเปิดเครื่อง
}

void loop() {
  webSocket.loop();
  handleActionButton();

  unsigned long now = millis();
  if (liveReady && (now - lastPingAt >= 20000)) {
    lastPingAt = now;
    webSocket.sendTXT("{\\"type\\":\\"ping\\"}");
  }

  if (now < sirenActiveUntil) {
    writeHardwareSirenChunk();
    return;
  }

  drainSpeakerRingToI2S();     // 1. เล่นเสียงลำโพงจาก Ring Buffer แบบ timeout สั้น (ไม่บล็อก Wi-Fi)
  processInmp441Capture();     // 2. อ่านไมค์ 32-bit Mono Left -> PCM16 + Anti-Echo DMA drain
  drainJitterRingOverWifi();   // 3. ส่ง Binary Frame 512 samples (1,024 bytes) ขึ้น /ws/esp32
  delay(1);
}`;
}

export function CaregiverVaultPanel({
  activeTab,
  language,
  careToken,
  passcodeConfigured,
  passcodeSource,
  vault,
  loadingVault,
  onUnlockSuccess,
  onAuthFetch,
  onRefreshVault,
  onRefreshSummary,
  onSwitchProfile,
  onSelectTab,
}: CaregiverVaultPanelProps) {
  const isEn = language === "en";
  // Passcode Gate State
  const [passcodeInput, setPasscodeInput] = useState("");
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Multi-Profile Workspace Manager State
  const [showCreateProfileForm, setShowCreateProfileForm] = useState(false);
  const [newProfileHonorific, setNewProfileHonorific] = useState("คุณตา");
  const [newProfileNickname, setNewProfileNickname] = useState("");
  const [newProfileFullName, setNewProfileFullName] = useState("");
  const [newProfileAge, setNewProfileAge] = useState("70");
  const [newProfilePreset, setNewProfilePreset] = useState<AiPersonalityPreset>("warm_gentle");
  const [newProfileRoleLabel, setNewProfileRoleLabel] = useState("น้องอุ่นใจ");
  const [newProfileCustomPrompt, setNewProfileCustomPrompt] = useState("");
  const [newProfileIncludeRoutines, setNewProfileIncludeRoutines] = useState(true);
  const [profileActionBusy, setProfileActionBusy] = useState(false);
  const [confirmDeleteProfileId, setConfirmDeleteProfileId] = useState<string | null>(null);
  const [profileActionMsg, setProfileActionMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Profile Editor State
  const [profileDraft, setProfileDraft] = useState<PatientProfile | null>(null);
  const [deceasedText, setDeceasedText] = useState("");
  const [sensitiveTopicsText, setSensitiveTopicsText] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Routines State
  const [newTime, setNewTime] = useState("09:00");
  const [newCategory, setNewCategory] = useState<RoutineCategory>("medication");
  const [newTitle, setNewTitle] = useState("");
  const [newDetails, setNewDetails] = useState("");
  const [savingRoutine, setSavingRoutine] = useState(false);
  const [routineError, setRoutineError] = useState<string | null>(null);

  // Logs, Daily Summaries & Alerts State
  const [sessionFilter, setSessionFilter] = useState<"all" | "web" | "esp32">("all");
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>("all");
  const [historyQuery, setHistoryQuery] = useState("");
  const [expandedSessionMap, setExpandedSessionMap] = useState<Record<string, boolean>>({});
  const [refreshingSummaryKey, setRefreshingSummaryKey] = useState<string | null>(null);
  const lastAutoSummarySigRef = useRef<string>("");
  const [exporting, setExporting] = useState(false);
  const [factCheckFilter, setFactCheckFilter] = useState<
    "all" | "verified_true" | "fake_or_misleading" | "scam_alert"
  >("all");

  // Immediate Working Memory Pre/Post Log State
  const [wmPhase, setWmPhase] = useState<MemoryTestPhase>("pre_test");
  const [wmForm, setWmForm] = useState<MemoryTestForm>("form_a");
  const [wmWordScore, setWmWordScore] = useState<string>("3");
  const [wmWordTotal, setWmWordTotal] = useState<string>("5");
  const [wmTrials, setWmTrials] = useState<string>("1");
  const [wmDigitF, setWmDigitF] = useState<string>("3");
  const [wmDigitB, setWmDigitB] = useState<string>("2");
  const [wmNotes, setWmNotes] = useState("");
  const [savingWm, setSavingWm] = useState(false);
  const [wmError, setWmError] = useState<string | null>(null);

  // ESP32 State (Dual ESP32-S3 & ESP32-C6 Support, persisted across web refreshes & app restarts)
  const [selectedBoardModel, setSelectedBoardModel] = useState<Esp32BoardModel>(() => {
    if (typeof window === "undefined") return "esp32-c6";
    try {
      return window.localStorage.getItem("ounjai_esp_board_v1") === "esp32-s3"
        ? "esp32-s3"
        : "esp32-c6";
    } catch {
      return "esp32-c6";
    }
  });
  const [deviceNameInput, setDeviceNameInput] = useState(() => {
    if (typeof window === "undefined") return "ห้องนั่งเล่นคุณยาย (ESP32-C6)";
    try {
      return (
        window.localStorage.getItem("ounjai_esp_devname_v1") ||
        "ห้องนั่งเล่นคุณยาย (ESP32-C6)"
      );
    } catch {
      return "ห้องนั่งเล่นคุณยาย (ESP32-C6)";
    }
  });
  const [creatingDevice, setCreatingDevice] = useState(false);
  const [revealedToken, setRevealedToken] = useState<{
    name: string;
    boardModel: Esp32BoardModel;
    token: string;
  } | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem("ounjai_esp_revealed_token_v1");
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        name?: string;
        boardModel?: Esp32BoardModel;
        token?: string;
      };
      if (parsed && parsed.token && parsed.name) {
        return {
          name: parsed.name,
          boardModel: parsed.boardModel === "esp32-c6" ? "esp32-c6" : "esp32-s3",
          token: parsed.token,
        };
      }
    } catch {
      // ignore
    }
    return null;
  });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [simConversationActive, setSimConversationActive] = useState(false);
  const [simStatusMsg, setSimStatusMsg] = useState<string | null>(null);
  const [simBusy, setSimBusy] = useState(false);
  const [holdElapsedMs, setHoldElapsedMs] = useState(0);
  const holdTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const holdSosFiredRef = useRef(false);
  const simAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem("ounjai_esp_board_v1", selectedBoardModel);
    } catch {
      // ignore
    }
  }, [selectedBoardModel]);

  useEffect(() => {
    try {
      window.localStorage.setItem("ounjai_esp_devname_v1", deviceNameInput);
    } catch {
      // ignore
    }
  }, [deviceNameInput]);

  useEffect(() => {
    try {
      if (revealedToken) {
        window.localStorage.setItem("ounjai_esp_revealed_token_v1", JSON.stringify(revealedToken));
      } else {
        window.localStorage.removeItem("ounjai_esp_revealed_token_v1");
      }
    } catch {
      // ignore
    }
  }, [revealedToken]);

  // Auto-restore token from encrypted Caregiver Vault if refreshed or opened from another browser
  useEffect(() => {
    if (!vault?.esp32Devices?.length) return;
    setRevealedToken((prev) => {
      if (prev && vault.esp32Devices.some((d) => d.rawToken === prev.token)) {
        return prev;
      }
      const matchBoard =
        vault.esp32Devices.find(
          (d) => (d.boardModel || "esp32-s3") === selectedBoardModel && d.rawToken
        ) || vault.esp32Devices.find((d) => Boolean(d.rawToken));
      if (matchBoard?.rawToken) {
        return {
          name: matchBoard.name,
          boardModel: matchBoard.boardModel === "esp32-c6" ? "esp32-c6" : "esp32-s3",
          token: matchBoard.rawToken,
        };
      }
      return prev;
    });
  }, [vault?.esp32Devices, selectedBoardModel]);

  useEffect(() => {
    if (vault?.profile) {
      setProfileDraft(vault.profile);
      setDeceasedText(vault.profile.deceasedLovedOnes.join(", "));
      setSensitiveTopicsText(vault.profile.sensitiveTopicsToAvoid.join(", "));
    }
  }, [vault?.profile]);

  // Clear ephemeral per-view UI states whenever activeProfileId switches
  useEffect(() => {
    setExpandedSessionMap({});
    setProfileFeedback(null);
    setRoutineError(null);
    setWmError(null);
    setConfirmDeleteProfileId(null);
  }, [vault?.activeProfileId]);

  // Automatically generate AI daily summaries when opening logs/overview if any day is stale
  useEffect(() => {
    if ((activeTab !== "logs" && activeTab !== "overview") || !careToken || !vault?.dailySummaries?.length) return;
    const stale = vault.dailySummaries.filter((d) => d.generatedBy !== "ai" || d.needsRefresh);
    if (stale.length === 0) return;
    const sig = stale.map((d) => `${d.date}:${d.messageCount}`).join("|");
    if (lastAutoSummarySigRef.current === sig) return;
    lastAutoSummarySigRef.current = sig;

    let cancelled = false;
    setRefreshingSummaryKey("all");
    void onAuthFetch("/api/care/daily-summaries/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language }),
    })
      .then(async (res) => {
        if (!cancelled && res.ok) {
          await onRefreshVault();
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setRefreshingSummaryKey(null);
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, careToken, vault?.dailySummaries, language, onAuthFetch, onRefreshVault]);

  const todayIso = useMemo(() => getTodayIsoBangkok(), []);

  const handleCopy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(label);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  // ============================================================================
  // Caregiver Passcode Unlock / First-Run Setup Gate
  // ============================================================================
  if (!careToken) {
    const isClaimMode = !passcodeConfigured;

    const handleGateSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setAuthError(null);
      const clean = passcodeInput.trim();
      if (isClaimMode) {
        if (clean.length < 6) {
          setAuthError("กรุณาตั้งรหัสผ่านอย่างน้อย 6 ตัวอักษรเพื่อความปลอดภัย");
          return;
        }
        if (clean !== confirmPasscodeInput.trim()) {
          setAuthError("รหัสผ่านทั้งสองช่องไม่ตรงกัน");
          return;
        }
      } else if (!clean) {
        setAuthError("กรุณากรอกรหัสผ่านผู้ดูแล");
        return;
      }

      setAuthSubmitting(true);
      try {
        const endpoint = isClaimMode ? "/api/care/auth/claim" : "/api/care/auth/login";
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify({ passcode: clean }),
        });
        const data = (await res.json()) as { ok?: boolean; token?: string; error?: string };
        if (!res.ok || !data.token) {
          setAuthError(data.error || "ไม่สามารถปลดล็อกคลังผู้ดูแลได้");
          return;
        }
        setPasscodeInput("");
        setConfirmPasscodeInput("");
        onUnlockSuccess(data.token);
      } catch {
        setAuthError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      } finally {
        setAuthSubmitting(false);
      }
    };

    return (
      <div className="max-w-lg mx-auto py-8">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-rose-600">
              <Lock className="w-4 h-4" aria-hidden="true" />
              <span>
                {isEn
                  ? "AES-256-GCM Encrypted Caregiver Vault"
                  : "คลังข้อมูลผู้ดูแลเข้ารหัส AES-256-GCM"}
              </span>
            </div>
            <h1 className="text-xl font-semibold text-slate-900">
              {isClaimMode
                ? isEn
                  ? "Set Initial Caregiver Passcode"
                  : "ตั้งรหัสผ่านผู้ดูแลครั้งแรก"
                : isEn
                  ? "Unlock Caregiver Vault"
                  : "ปลดล็อกคลังผู้ดูแล"}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isClaimMode
                ? isEn
                  ? "Patient profile, daily routines, chat history, mood trends, and ESP32 tokens are encrypted with this passcode."
                  : "ข้อมูลส่วนตัวผู้สูงอายุ ตารางยา บันทึกแชท กราฟอารมณ์ และโทเคน ESP32 จะถูกเข้ารหัสและป้องกันด้วยรหัสผ่านนี้"
                : isEn
                  ? "Enter your caregiver passcode to view daily mood trends, conversation history, routines, and ESP32 setup."
                  : "กรุณากรอกรหัสผ่านผู้ดูแลเพื่อเข้าดูกราฟแนวโน้มอารมณ์ ประวัติการคุย ตารางยา และข้อมูลผู้ป่วย"}
            </p>
          </div>

          <form onSubmit={handleGateSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700">
                {isClaimMode ? "รหัสผ่านผู้ดูแล (อย่างน้อย 6 ตัวอักษร)" : "รหัสผ่านผู้ดูแล"}
              </label>
              <input
                type="password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                autoFocus
                placeholder="••••••••"
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>

            {isClaimMode && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  ยืนยันรหัสผ่านอีกครั้ง
                </label>
                <input
                  type="password"
                  value={confirmPasscodeInput}
                  onChange={(e) => setConfirmPasscodeInput(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
            )}

            {authError && (
              <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              {authSubmitting
                ? "กำลังตรวจสอบ..."
                : isClaimMode
                  ? "ตั้งรหัสผ่านและเข้าสู่ระบบ"
                  : "ปลดล็อกข้อมูลผู้ดูแล"}
            </button>
          </form>

          {passcodeSource === "env" && (
            <p className="text-xs text-slate-500">
              ระบบใช้รหัสผ่านที่กำหนดไว้ในค่าสภาพแวดล้อม CAREGIVER_PASSCODE
            </p>
          )}
        </section>
      </div>
    );
  }

  if (loadingVault || !vault) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
        กำลังถอดรหัสและโหลดข้อมูลคลังผู้ดูแล...
      </div>
    );
  }

  const handleSelectBoard = (board: Esp32BoardModel) => {
    setSelectedBoardModel(board);
    setDeviceNameInput((prev) => {
      if (prev.includes("ESP32-S3") && board === "esp32-c6") {
        return prev.replace("ESP32-S3", "ESP32-C6");
      }
      if (prev.includes("ESP32-C6") && board === "esp32-s3") {
        return prev.replace("ESP32-C6", "ESP32-S3");
      }
      return prev;
    });
  };

  const renderCareTabContent = () => {
    // ============================================================================
    // Tab 1: All-in-One Single-Page Daily Summary & Control Dashboard
    // ============================================================================
    if (activeTab === "overview") {
      return (
        <AllInOneDailySummaryPanel
          language={language}
          vault={vault}
          onAuthFetch={onAuthFetch}
          onRefreshVault={onRefreshVault}
          onRefreshSummary={onRefreshSummary}
          onNavigateTab={(tab: OverviewTargetTab) => onSelectTab?.(tab)}
        />
      );
    }

    // ============================================================================
    // Tab 2: Patient Profile & Nolan Training Guardrails
    // ============================================================================
    if (activeTab === "profile" && profileDraft) {
    const handleSaveProfile = async (e: React.FormEvent) => {
      e.preventDefault();
      setSavingProfile(true);
      setProfileFeedback(null);
      try {
        const deceasedLovedOnes = deceasedText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const sensitiveTopicsToAvoid = sensitiveTopicsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

        const res = await onAuthFetch("/api/care/profile", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...profileDraft,
            careMode: "alzheimer_care",
            deceasedLovedOnes,
            sensitiveTopicsToAvoid,
          }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          setProfileFeedback({
            type: "err",
            text: data.error || "บันทึกข้อมูลไม่สำเร็จ",
          });
          return;
        }
        await onRefreshVault();
        await onRefreshSummary();
        setProfileFeedback({
          type: "ok",
          text: "บันทึกข้อมูลผู้ป่วยและข้อกำหนดการเทรนน้องอุ่นใจลงคลังเข้ารหัสเรียบร้อยแล้ว",
        });
      } catch {
        setProfileFeedback({
          type: "err",
          text: "เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์",
        });
      } finally {
        setSavingProfile(false);
      }
    };

    const handleTestWebhook = async () => {
      setTestingWebhook(true);
      setProfileFeedback(null);
      try {
        const res = await onAuthFetch("/api/care/webhook/test", {
          method: "POST",
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          setProfileFeedback({
            type: "err",
            text: data.error || "ทดสอบส่ง Webhook ไม่สำเร็จ (กรุณาบันทึก URL ก่อนทดสอบ)",
          });
          return;
        }
        setProfileFeedback({
          type: "ok",
          text: "ส่งสัญญาณทดสอบไปยัง Webhook สำเร็จแล้ว กรุณาตรวจสอบปลายทาง (Make.com / มือถือผู้ดูแล)",
        });
      } catch {
        setProfileFeedback({
          type: "err",
          text: "ไม่สามารถเชื่อมต่อเพื่อทดสอบ Webhook ได้",
        });
      } finally {
        setTestingWebhook(false);
      }
    };

    return (
      <form onSubmit={handleSaveProfile} className="space-y-6">
        {/* Purpose Lock Banner */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-rose-600">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>บทบาทเฉพาะทาง: อุ่นใจ Care (Alzheimer &amp; Elderly Companion Only)</span>
            </div>
            <h1 className="text-xl font-semibold text-slate-900">
              ข้อมูลผู้ป่วยและการเทรนโนแลน (น้องอุ่นใจ)
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              โนแลนถูกกำหนดให้สื่อสารเพื่อดูแลผู้สูงอายุและผู้ป่วยอัลไซเมอร์เท่านั้น ใช้ภาษาสั้น ถามทีละ 1 คำถาม ตอบซ้ำอย่างใจเย็น และปกป้องข้อมูลละเอียดอ่อนทุกครั้ง
            </p>
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
          >
            {savingProfile ? "กำลังบันทึก..." : "บันทึกข้อมูลทั้งหมด"}
          </button>
        </section>

        {profileFeedback && (
          <div
            role="status"
            className={`p-3.5 rounded-xl border text-xs ${
              profileFeedback.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            {profileFeedback.text}
          </div>
        )}

        {/* Per-Profile AI Personality & Speaking Role */}
        <section className="bg-white border border-rose-200/80 rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-rose-600" aria-hidden="true" />
                <span>
                  {isEn
                    ? "AI Companion Personality for This Profile"
                    : "บุคลิกภาพและน้ำเสียงของ AI ประจำโปรไฟล์นี้ (เปลี่ยนอัตโนมัติตามโปรไฟล์)"}
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isEn
                  ? "Each profile keeps its own AI voice persona, speaking style, and isolated memory history."
                  : "แต่ละโปรไฟล์จะมีบุคลิก AI ชื่อเรียกแทนตัว และประวัติความจำแยกจากกัน 100%"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {AI_PERSONALITY_OPTIONS.map((opt) => {
              const selected =
                (profileDraft.aiPersonalityPreset || "warm_gentle") === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setProfileDraft({
                      ...profileDraft,
                      aiPersonalityPreset: opt.id,
                      aiVoiceRoleLabel:
                        profileDraft.aiVoiceRoleLabel?.trim() || opt.defaultRoleTh,
                    })
                  }
                  className={`text-left p-3.5 rounded-2xl border transition-colors cursor-pointer space-y-1 ${
                    selected
                      ? "bg-rose-50 border-rose-500 text-rose-950"
                      : "bg-slate-50/70 border-slate-200 hover:bg-white text-slate-800"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">
                      {isEn ? opt.enTitle : opt.thTitle}
                    </span>
                    {selected && (
                      <Check className="w-3.5 h-3.5 text-rose-600 shrink-0" aria-hidden="true" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {isEn ? opt.enDesc : opt.thDesc}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                {isEn ? "AI Role / Name Label" : "ชื่อเรียกแทนตัว AI ของโปรไฟล์นี้"}
              </label>
              <input
                type="text"
                value={profileDraft.aiVoiceRoleLabel || ""}
                onChange={(e) =>
                  setProfileDraft({
                    ...profileDraft,
                    aiVoiceRoleLabel: e.target.value,
                  })
                }
                placeholder="เช่น น้องอุ่นใจ / พี่ใจดี / โค้ชอุ่นใจ"
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs text-slate-600 mb-1">
                {isEn
                  ? "Custom AI Personality Instructions (Optional)"
                  : "คำสั่งบุคลิกภาพและวิธีพูดคุยเพิ่มเติมสำหรับโปรไฟล์นี้"}
              </label>
              <textarea
                rows={2}
                value={profileDraft.aiPersonalityCustomPrompt || ""}
                onChange={(e) =>
                  setProfileDraft({
                    ...profileDraft,
                    aiPersonalityCustomPrompt: e.target.value,
                  })
                }
                placeholder={
                  isEn
                    ? "e.g., Speak gently with polite Thai particles, enjoy light jokes about gardening, praise effort warmly."
                    : "เช่น พูดสำเนียงสุภาพ ชอบหยอดมุกเบาๆ ให้กำลังใจเก่ง เน้นชวนคุยเรื่องทำอาหารและสวนมะลิ"
                }
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Patient Identity & Reality Orientation */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              ข้อมูลผู้สูงอายุและการช่วยรับรู้วันเวลาสถานที่ (Reality Orientation)
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">คำนำหน้า / คำเรียก</label>
                <input
                  type="text"
                  value={profileDraft.honorific}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, honorific: e.target.value })
                  }
                  placeholder="เช่น คุณยาย / คุณตา"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">ชื่อเล่น (ใช้ออกเสียงเรียก)</label>
                <input
                  type="text"
                  value={profileDraft.nickname}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, nickname: e.target.value })
                  }
                  placeholder="เช่น ยายสมศรี"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs text-slate-600 mb-1">ชื่อ-นามสกุล (เก็บเข้ารหัส)</label>
                <input
                  type="text"
                  value={profileDraft.fullName}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, fullName: e.target.value })
                  }
                  placeholder="ระบุชื่อเต็มผู้ป่วย"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">อายุ (ปี)</label>
                <input
                  type="number"
                  min={1}
                  max={130}
                  value={profileDraft.age ?? ""}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      age: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm tabular-nums focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">
                คำบอกสถานที่ให้สบายใจ (Home Location Cue)
              </label>
              <input
                type="text"
                value={profileDraft.homeLocationCue}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, homeLocationCue: e.target.value })
                }
                placeholder="เช่น บ้านสวนบางแค ห้องนอนชั้นล่าง"
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  เมือง/จังหวัดสำหรับเช็กสภาพอากาศสด
                </label>
                <input
                  type="text"
                  value={profileDraft.weatherCity || ""}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, weatherCity: e.target.value })
                  }
                  placeholder="เช่น Bangkok, Chiang Mai"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  เวลานอนประจำ (Bedtime)
                </label>
                <input
                  type="time"
                  value={profileDraft.bedtime || "21:00"}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, bedtime: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm tabular-nums focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-600 mb-1">
                บันทึกอาการและความจำเฉพาะบุคคล (Cognitive Notes)
              </label>
              <textarea
                rows={3}
                value={profileDraft.cognitiveNotes}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, cognitiveNotes: e.target.value })
                }
                placeholder="เช่น มักถามถึงเรื่องไปทำงานช่วงเย็น ให้ชวนคุยเรื่องหลานแทน"
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </section>

          {/* Reminiscence Therapy Topics */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              หัวข้อความทรงจำในอดีต ต้นไม้ สัตว์เลี้ยง และสิ่งที่ชอบ (Reminiscence &amp; Micro-Steps)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">ต้นไม้ที่ปลูก / สวนที่บ้าน</label>
                <input
                  type="text"
                  value={profileDraft.plantsOrGarden || ""}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, plantsOrGarden: e.target.value })
                  }
                  placeholder="เช่น ต้นมะลิ, ต้นกล้วยไม้"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">สัตว์เลี้ยงคู่ใจ</label>
                <input
                  type="text"
                  value={profileDraft.pets || ""}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, pets: e.target.value })
                  }
                  placeholder="เช่น เจ้าด่าง (สุนัข), แมวสีส้ม"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">เพลงเก่าที่ชอบ</label>
              <input
                type="text"
                value={profileDraft.favoriteSongs}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, favoriteSongs: e.target.value })
                }
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">อาหารและผลไม้ที่ชอบ</label>
              <input
                type="text"
                value={profileDraft.favoriteFoods}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, favoriteFoods: e.target.value })
                }
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">อาชีพหรืองานอดิเรกในอดีต</label>
              <input
                type="text"
                value={profileDraft.pastOccupationOrHobbies}
                onChange={(e) =>
                  setProfileDraft({
                    ...profileDraft,
                    pastOccupationOrHobbies: e.target.value,
                  })
                }
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">ความทรงจำดีๆ ในครอบครัว</label>
              <textarea
                rows={2}
                value={profileDraft.happyMemories}
                onChange={(e) =>
                  setProfileDraft({ ...profileDraft, happyMemories: e.target.value })
                }
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-800 mb-1">
                  {isEn
                    ? "Proud Life Achievements (Reminiscence Anchor)"
                    : "ความภาคภูมิใจในชีวิต (Proud Life Achievements — ใช้นำชวนคุยให้ท่านเห็นคุณค่าในตนเอง)"}
                </label>
                <textarea
                  rows={2}
                  value={profileDraft.proudLifeAchievements || ""}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      proudLifeAchievements: e.target.value,
                    })
                  }
                  placeholder={
                    isEn
                      ? "e.g., Ran a respected tailoring shop for 30 years and raised three loving children."
                      : "เช่น ภูมิใจที่เปิดร้านตัดเสื้อเลี้ยงดูลูกหลานจนเรียนจบ และเก่งเรื่องทำขนมไทยโบราณสูตรคุณย่า"
                  }
                  className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-800 mb-1">
                  {isEn
                    ? "Custom Favorite Conversation Topics (Sentences or free-text prompts for Ounjai)"
                    : "เรื่องที่ชอบและหัวข้อสนทนาพิเศษ (ใส่เป็นประโยคหรือข้อความยาวให้น้องอุ่นใจหยิบไปชวนคุยได้)"}
                </label>
                <textarea
                  rows={3}
                  value={profileDraft.customFavoriteTopics || ""}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      customFavoriteTopics: e.target.value,
                    })
                  }
                  placeholder={
                    isEn
                      ? "e.g., Loves talking about her old textile shop in Banglamphu, visiting her granddaughter Tonkhao, and making mango sticky rice."
                      : "เช่น คุณยายชอบเล่าเรื่องสมัยเปิดร้านขายผ้าที่บางลำพู ชอบคุยเรื่องหลานชื่อต้นข้าว และชอบให้ชวนทำขนมไทยหรือเดินดูต้นมะลิหน้าบ้าน"
                  }
                  className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-800 mb-1">
                  {isEn
                    ? "General & Academic Knowledge Notes for Nolan (Optional reference facts)"
                    : "คลังความรู้ทั่วไปและข้อมูลเชิงวิชาการเพิ่มเติม (ใส่โน้ตความรู้ให้โนแลนใช้อ้างอิงตอบอย่างละเอียดได้)"}
                </label>
                <textarea
                  rows={3}
                  value={profileDraft.generalKnowledgeNotes || ""}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      generalKnowledgeNotes: e.target.value,
                    })
                  }
                  placeholder={
                    isEn
                      ? "e.g., Family medical history context, preferred science/history topics, or reference notes you want Nolan to explain clearly in detail."
                      : "เช่น ความรู้เรื่องหลักการดูแลความดันโลหิต หลักโภชนาการผู้สูงอายุ ประวัติศาสตร์ท้องถิ่น หรือโน้ตความรู้ทั่วไปที่อยากให้โนแลนอธิบายอย่างละเอียด"
                  }
                  className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  {isEn
                    ? "Immediate Working Memory Word Count (Adaptive Starting Level)"
                    : "จำนวนคำศัพท์เริ่มต้นสำหรับฝึกความจำระยะสั้นทันที (2–5 คำ)"}
                </label>
                <select
                  value={profileDraft.workingMemoryTargetWords ?? 3}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      workingMemoryTargetWords: Number(e.target.value),
                    })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
                >
                  <option value={2}>2 คำ (ระดับเริ่มต้น / ลดความเครียด)</option>
                  <option value={3}>3 คำ (มาตรฐานแนะนำ)</option>
                  <option value={4}>4 คำ (ระดับกลาง)</option>
                  <option value={5}>5 คำ (ท้าทายเต็มรูปแบบ)</option>
                </select>
              </div>
            </div>
          </section>

          {/* Strict Guardrails */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              ข้อห้ามเด็ดขาดและขอบเขตความปลอดภัย (Strict Guardrails)
            </h2>
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                รายชื่อบุคคลที่เสียชีวิตไปแล้ว (คั่นด้วยเครื่องหมายจุลภาค , — ห้ามสวมรอยเด็ดขาด)
              </label>
              <input
                type="text"
                value={deceasedText}
                onChange={(e) => setDeceasedText(e.target.value)}
                placeholder="เช่น คุณตาสมชาย, คุณป้ามาลี"
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                ข้อมูลอ่อนไหวที่ห้ามถามและต้องปกป้องไม่ให้รั่วไหล (คั่นด้วยจุลภาค ,)
              </label>
              <input
                type="text"
                value={sensitiveTopicsText}
                onChange={(e) => setSensitiveTopicsText(e.target.value)}
                placeholder="เช่น รหัสผ่านธนาคาร, เลขบัญชี, รหัส OTP, เลขบัตรประชาชน"
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </section>

          {/* Caregiver Emergency Contact & HTTPS Webhook */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              ผู้ดูแลหลักและการแจ้งเตือนฉุกเฉิน (Caregiver Alert)
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">ชื่อผู้ดูแลหลัก</label>
                <input
                  type="text"
                  value={profileDraft.caregiverName}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, caregiverName: e.target.value })
                  }
                  placeholder="เช่น คุณนิด"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">ความสัมพันธ์</label>
                <input
                  type="text"
                  value={profileDraft.caregiverRelation}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, caregiverRelation: e.target.value })
                  }
                  placeholder="เช่น ลูกสาว"
                  className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="block text-xs text-slate-600">
                Webhook แจ้งเตือนฉุกเฉิน (Make.com / LINE / มือถือผู้ดูแล — ต้องเป็น https://)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={profileDraft.caregiverWebhookUrl}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      caregiverWebhookUrl: e.target.value,
                    })
                  }
                  placeholder="https://hook.eu2.make.com/..."
                  className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono focus:bg-white focus:outline-none focus:border-rose-500"
                />
                <button
                  type="button"
                  disabled={testingWebhook || !profileDraft.caregiverWebhookUrl.trim()}
                  onClick={() => void handleTestWebhook()}
                  className="h-10 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 shrink-0 cursor-pointer disabled:opacity-45"
                >
                  {testingWebhook ? "กำลังส่ง..." : "ทดสอบ Webhook"}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                ส่ง JSON อัตโนมัติเมื่อผู้สูงอายุหกล้ม หน้ามืด ลุกไม่ขึ้น หลงทาง หรือกดปุ่ม SOS (บันทึก URL ก่อนกดทดสอบ)
              </p>
            </div>
          </section>
        </div>
      </form>
    );
  }

  // ============================================================================
  // Tab 3: Daily Routines & Medications
  // ============================================================================
  if (activeTab === "routines") {
    const handleAddRoutine = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!newTitle.trim()) {
        setRoutineError("กรุณากรอกชื่อกิจวัตรหรือยา");
        return;
      }
      setSavingRoutine(true);
      setRoutineError(null);
      try {
        const res = await onAuthFetch("/api/care/routines", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            time: newTime,
            category: newCategory,
            title: newTitle.trim(),
            details: newDetails.trim(),
          }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          setRoutineError(data.error || "เพิ่มรายการไม่สำเร็จ");
          return;
        }
        setNewTitle("");
        setNewDetails("");
        await onRefreshVault();
        await onRefreshSummary();
      } catch {
        setRoutineError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      } finally {
        setSavingRoutine(false);
      }
    };

    const handleAddPreset = async (preset: (typeof ROUTINE_PRESETS)[number]) => {
      setSavingRoutine(true);
      setRoutineError(null);
      try {
        const res = await onAuthFetch("/api/care/routines", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(preset),
        });
        if (!res.ok) {
          setRoutineError("เพิ่มรายการแนะนำไม่สำเร็จ");
          return;
        }
        await onRefreshVault();
        await onRefreshSummary();
      } catch {
        setRoutineError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      } finally {
        setSavingRoutine(false);
      }
    };

    const handleCheckIn = async (id: string, completed: boolean) => {
      setRoutineError(null);
      try {
        const res = await onAuthFetch(`/api/care/routines/${encodeURIComponent(id)}/checkin`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ completed }),
        });
        if (!res.ok) {
          setRoutineError("ไม่สามารถบันทึกเช็กอินได้");
          return;
        }
        await onRefreshVault();
        await onRefreshSummary();
      } catch {
        setRoutineError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      }
    };

    const handleToggleEnabled = async (id: string, enabled: boolean) => {
      setRoutineError(null);
      try {
        const res = await onAuthFetch(`/api/care/routines/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled }),
        });
        if (!res.ok) {
          setRoutineError("ไม่สามารถเปลี่ยนสถานะรายการได้");
          return;
        }
        await onRefreshVault();
        await onRefreshSummary();
      } catch {
        setRoutineError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      }
    };

    const handleDeleteRoutine = async (id: string) => {
      setRoutineError(null);
      try {
        const res = await onAuthFetch(`/api/care/routines/${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          setRoutineError("ไม่สามารถลบรายการได้");
          return;
        }
        await onRefreshVault();
        await onRefreshSummary();
      } catch {
        setRoutineError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      }
    };

    return (
      <div className="space-y-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-slate-900">
                ตารางกิจวัตรประจำวัน ยา และความปลอดภัยในบ้าน
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                น้องอุ่นใจจะใช้รายละเอียดเหล่านี้เพื่อเตือนทานยาแบบเห็นภาพและบันทึกผลเช็กอินอัตโนมัติ
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {ROUTINE_PRESETS.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  disabled={savingRoutine}
                  onClick={() => void handleAddPreset(preset)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                  <span>{preset.title}</span>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleAddRoutine} className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-4 border-t border-slate-200">
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-600 mb-1">เวลา</label>
              <input
                type="time"
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm tabular-nums focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs text-slate-600 mb-1">หมวดหมู่</label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as RoutineCategory)}
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              >
                <option value="medication">ทานยา</option>
                <option value="hydration">ดื่มน้ำ</option>
                <option value="meal">อาหาร</option>
                <option value="safety">ความปลอดภัยบ้าน</option>
                <option value="activity">กิจกรรม/ความจำ</option>
              </select>
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs text-slate-600 mb-1">ชื่อรายการ</label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="เช่น ทานยาความดัน"
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs text-slate-600 mb-1">รายละเอียดสี/จำนวน/คำเตือน</label>
              <input
                type="text"
                value={newDetails}
                onChange={(e) => setNewDetails(e.target.value)}
                placeholder="เช่น เม็ดสีเหลืองครึ่งเม็ด"
                className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>
            <div className="sm:col-span-1 flex items-end">
              <button
                type="submit"
                disabled={savingRoutine}
                className="w-full h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium cursor-pointer disabled:opacity-50"
              >
                เพิ่ม
              </button>
            </div>
          </form>

          {routineError && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
              {routineError}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">รายการกิจวัตรทั้งหมด</h2>
            <span className="text-xs text-slate-500 tabular-nums">
              ทั้งหมด {vault.routines.length} รายการ
            </span>
          </div>

          {vault.routines.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              ยังไม่มีกิจวัตรประจำวัน กรุณาเพิ่มรายการด้านบน
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {vault.routines.map((rt) => {
                const doneToday = rt.lastCompletedDate === todayIso;
                return (
                  <div
                    key={rt.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {rt.time}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{CATEGORY_LABELS[rt.category] || rt.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className={doneToday ? "text-emerald-700 font-medium" : ""}>
                          {doneToday ? "เช็กอินวันนี้แล้ว" : "ยังไม่ยืนยันวันนี้"}
                        </span>
                        {!rt.enabled && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>พักการใช้งาน</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm font-medium text-slate-900">{rt.title}</p>
                      {rt.details && <p className="text-xs text-slate-600">{rt.details}</p>}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCheckIn(rt.id, !doneToday)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          doneToday
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{doneToday ? "ทำแล้ว" : "เช็กอิน"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleEnabled(rt.id, !rt.enabled)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs text-slate-600 cursor-pointer"
                      >
                        {rt.enabled ? "พัก" : "เปิดใช้"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRoutine(rt.id)}
                        aria-label={`ลบ ${rt.title}`}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-500 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ============================================================================
  // Tab 4: Family Daily Summaries, Full Chat History & Caregiver Alerts
  // ============================================================================
  if (activeTab === "logs") {
    const patientDisplayName =
      [vault.profile.honorific, vault.profile.nickname || vault.profile.fullName]
        .filter(Boolean)
        .join(" ")
        .trim() || "ผู้สูงอายุ";

    const getBangkokDateKey = (ts: number) =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Bangkok",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(ts));

    const normalizedQuery = historyQuery.trim().toLowerCase();
    const filteredSessions = vault.sessions.filter((s) => {
      if (sessionFilter !== "all" && s.source !== sessionFilter) return false;
      const sessDate = getBangkokDateKey(s.messages[0]?.timestamp || s.startedAt);
      if (selectedDateFilter !== "all" && sessDate !== selectedDateFilter) return false;
      if (normalizedQuery) {
        const hit = s.messages.some((m) =>
          m.text.toLowerCase().includes(normalizedQuery)
        );
        if (!hit) return false;
      }
      return true;
    });

    const handleRefreshSummaries = async (dateIso?: string) => {
      const key = dateIso || "all";
      setRefreshingSummaryKey(key);
      try {
        const res = await onAuthFetch("/api/care/daily-summaries/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(dateIso ? { date: dateIso, language } : { language }),
        });
        if (res.ok) {
          await onRefreshVault();
        }
      } finally {
        setRefreshingSummaryKey(null);
      }
    };

    const handleAcknowledge = async (alertId: string) => {
      await onAuthFetch(`/api/care/alerts/${encodeURIComponent(alertId)}/ack`, {
        method: "POST",
      });
      await onRefreshVault();
      await onRefreshSummary();
    };

    const handleDeleteAlert = async (alertId: string) => {
      await onAuthFetch(`/api/care/alerts/${encodeURIComponent(alertId)}`, {
        method: "DELETE",
      });
      await onRefreshVault();
      await onRefreshSummary();
    };

    const handleDeleteDay = async (dateIso: string) => {
      await onAuthFetch(`/api/care/daily-summaries/${encodeURIComponent(dateIso)}`, {
        method: "DELETE",
      });
      if (selectedDateFilter === dateIso) {
        setSelectedDateFilter("all");
      }
      await onRefreshVault();
      await onRefreshSummary();
    };

    const handleDeleteSession = async (sessionId: string) => {
      await onAuthFetch(`/api/care/sessions/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
      });
      setExpandedSessionMap((prev) => {
        const next = { ...prev };
        delete next[sessionId];
        return next;
      });
      await onRefreshVault();
    };

    const handleExportJson = async () => {
      setExporting(true);
      try {
        const res = await onAuthFetch("/api/care/export");
        if (!res.ok) return;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `ounjai-care-vault-${todayIso}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } finally {
        setExporting(false);
      }
    };

    const wmRecords = vault.workingMemoryRecords || [];
    const latestPre = wmRecords.find((r) => r.phase === "pre_test");
    const latestPost = wmRecords.find((r) => r.phase === "post_test");
    const wordDelta =
      latestPre &&
      latestPost &&
      latestPre.wordRecallScore !== null &&
      latestPost.wordRecallScore !== null
        ? latestPost.wordRecallScore - latestPre.wordRecallScore
        : null;
    const digitBDelta =
      latestPre &&
      latestPost &&
      latestPre.digitSpanBackward !== null &&
      latestPost.digitSpanBackward !== null
        ? latestPost.digitSpanBackward - latestPre.digitSpanBackward
        : null;

    const handleSaveWorkingMemory = async (e: React.FormEvent) => {
      e.preventDefault();
      setSavingWm(true);
      setWmError(null);
      try {
        const res = await onAuthFetch("/api/care/working-memory", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phase: wmPhase,
            form: wmForm,
            wordRecallScore: wmWordScore !== "" ? Number(wmWordScore) : null,
            wordTotal: wmWordTotal !== "" ? Number(wmWordTotal) : 5,
            learningTrials: wmTrials !== "" ? Number(wmTrials) : null,
            digitSpanForward: wmDigitF !== "" ? Number(wmDigitF) : null,
            digitSpanBackward: wmDigitB !== "" ? Number(wmDigitB) : null,
            notes: wmNotes.trim(),
          }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) {
          setWmError(data.error || "บันทึกผลการทดสอบไม่สำเร็จ");
          return;
        }
        setWmNotes("");
        await onRefreshVault();
      } catch {
        setWmError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
      } finally {
        setSavingWm(false);
      }
    };

    const handleDeleteWorkingMemory = async (id: string) => {
      await onAuthFetch(`/api/care/working-memory/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      await onRefreshVault();
    };

    const allFactChecks = vault.factCheckHistory || [];
    const filteredFactChecks = allFactChecks.filter((fc) => {
      if (factCheckFilter === "all") return true;
      if (factCheckFilter === "verified_true") return fc.verdict === "verified_true";
      if (factCheckFilter === "scam_alert") return fc.verdict === "scam_alert";
      return (
        fc.verdict === "false_or_fake_news" || fc.verdict === "misleading_or_partial"
      );
    });

    const fcCounts = {
      total: allFactChecks.length,
      trueCount: allFactChecks.filter((f) => f.verdict === "verified_true").length,
      fakeCount: allFactChecks.filter(
        (f) => f.verdict === "false_or_fake_news" || f.verdict === "misleading_or_partial"
      ).length,
      scamCount: allFactChecks.filter((f) => f.verdict === "scam_alert").length,
    };

    const handleDeleteFactCheck = async (id: string) => {
      await onAuthFetch(`/api/care/fact-checks/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      await onRefreshVault();
    };

    const getLogVerdictStyle = (verdict: FactCheckVerdict) => {
      if (verdict === "verified_true") {
        return { textClass: "text-emerald-700", bgClass: "bg-emerald-50 border-emerald-200", Icon: CheckCircle2 };
      }
      if (verdict === "misleading_or_partial") {
        return { textClass: "text-amber-800", bgClass: "bg-amber-50 border-amber-200", Icon: AlertTriangle };
      }
      if (verdict === "false_or_fake_news") {
        return { textClass: "text-rose-700", bgClass: "bg-rose-50 border-rose-200", Icon: ShieldAlert };
      }
      if (verdict === "scam_alert") {
        return { textClass: "text-red-800", bgClass: "bg-red-50 border-red-200", Icon: ShieldAlert };
      }
      return { textClass: "text-slate-700", bgClass: "bg-slate-50 border-slate-200", Icon: HelpCircle };
    };

    return (
      <div className="space-y-6">
        {/* Section 0: Recharts Daily Emotional Wellbeing Line Chart */}
        <MoodTrendChart
          summaries={vault.dailySummaries}
          language={language}
          patientName={patientDisplayName}
        />

        {/* Section 0.5: Immediate Working Memory Pre-test / Post-test Tracker */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isEn
                  ? "Immediate Working Memory (Pre-test vs Post-test)"
                  : "ผลทดสอบความจำใช้งานระยะสั้นทันที (Immediate Working Memory: Pre / Post-test)"}
              </h2>
              <p className="text-xs text-slate-500">
                {isEn
                  ? "CERAD/MoCA Immediate Word Recall (0–5) & WAIS-IV Digit Span Forward/Backward — recorded by voice AI or caregiver"
                  : "วัดผลตามมาตรฐาน CERAD/MoCA (ทวนคำ 3–5 คำ) และ WAIS-IV (ทวนตัวเลขเดินหน้า/ย้อนกลับ) — AI บันทึกให้อัตโนมัติหรือกรอกเพิ่มเองได้"}
              </p>
            </div>
            <div className="flex items-center gap-5 shrink-0 text-left tabular-nums">
              <div>
                <p className="text-[11px] text-slate-500">Pre-test (Form A)</p>
                <p className="text-sm font-semibold text-slate-900">
                  {latestPre
                    ? `${latestPre.wordRecallScore ?? "-"}/${latestPre.wordTotal} คำ · F${latestPre.digitSpanForward ?? "-"}/B${latestPre.digitSpanBackward ?? "-"}`
                    : "-"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Post-test (Form B)</p>
                <p className="text-sm font-semibold text-rose-600">
                  {latestPost
                    ? `${latestPost.wordRecallScore ?? "-"}/${latestPost.wordTotal} คำ · F${latestPost.digitSpanForward ?? "-"}/B${latestPost.digitSpanBackward ?? "-"}`
                    : "-"}
                </p>
              </div>
              {wordDelta !== null && (
                <div>
                  <p className="text-[11px] text-slate-500">
                    {isEn ? "Change" : "ผลต่าง"}
                  </p>
                  <p
                    className={`text-sm font-semibold ${
                      wordDelta > 0 ? "text-emerald-700" : "text-slate-900"
                    }`}
                  >
                    {wordDelta > 0 ? `+${wordDelta}` : wordDelta} คำ
                    {digitBDelta !== null
                      ? ` / ${digitBDelta > 0 ? `+${digitBDelta}` : digitBDelta} หลัก`
                      : ""}
                  </p>
                </div>
              )}
            </div>
          </div>

          <form
            onSubmit={handleSaveWorkingMemory}
            className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-end"
          >
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] text-slate-600 mb-1">รอบทดสอบ</label>
              <select
                value={wmPhase}
                onChange={(e) => {
                  const next = e.target.value as MemoryTestPhase;
                  setWmPhase(next);
                  if (next === "pre_test") setWmForm("form_a");
                  else if (next === "post_test") setWmForm("form_b");
                  else setWmForm("custom");
                }}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs"
              >
                <option value="pre_test">Pre-test (ก่อนฝึก)</option>
                <option value="daily_training">ฝึกประจำวัน</option>
                <option value="post_test">Post-test (หลังฝึก)</option>
              </select>
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] text-slate-600 mb-1">ชุดแบบทดสอบ</label>
              <select
                value={wmForm}
                onChange={(e) => setWmForm(e.target.value as MemoryTestForm)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs"
              >
                <option value="form_a">Form A (Pre)</option>
                <option value="form_b">Form B (Post)</option>
                <option value="custom">ชุดคำประจำวัน</option>
              </select>
            </div>
            <div className="col-span-1 sm:col-span-1">
              <label className="block text-[11px] text-slate-600 mb-1">คำถูก</label>
              <input
                type="number"
                min={0}
                max={5}
                value={wmWordScore}
                onChange={(e) => setWmWordScore(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              />
            </div>
            <div className="col-span-1 sm:col-span-1">
              <label className="block text-[11px] text-slate-600 mb-1">เต็ม</label>
              <input
                type="number"
                min={2}
                max={5}
                value={wmWordTotal}
                onChange={(e) => setWmWordTotal(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              />
            </div>
            <div className="col-span-1 sm:col-span-1">
              <label className="block text-[11px] text-slate-600 mb-1">รอบทวน</label>
              <input
                type="number"
                min={1}
                max={3}
                value={wmTrials}
                onChange={(e) => setWmTrials(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              />
            </div>
            <div className="col-span-1 sm:col-span-1">
              <label className="block text-[11px] text-slate-600 mb-1">เลขหน้า</label>
              <input
                type="number"
                min={0}
                max={9}
                value={wmDigitF}
                onChange={(e) => setWmDigitF(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              />
            </div>
            <div className="col-span-1 sm:col-span-1">
              <label className="block text-[11px] text-slate-600 mb-1">เลขย้อน</label>
              <input
                type="number"
                min={0}
                max={9}
                value={wmDigitB}
                onChange={(e) => setWmDigitB(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              />
            </div>
            <div className="col-span-2 sm:col-span-2">
              <label className="block text-[11px] text-slate-600 mb-1">หมายเหตุ</label>
              <input
                type="text"
                value={wmNotes}
                onChange={(e) => setWmNotes(e.target.value)}
                placeholder="เช่น จำได้เมื่อใช้ภาพช่วย"
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs"
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <button
                type="submit"
                disabled={savingWm}
                className="w-full h-9 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {savingWm ? "..." : "บันทึก"}
              </button>
            </div>
          </form>

          {wmError && (
            <div className="px-6 py-2 bg-red-50 text-xs text-red-800 border-b border-red-100">
              {wmError}
            </div>
          )}

          {wmRecords.length === 0 ? (
            <div className="px-6 py-6 text-center text-xs text-slate-500">
              ยังไม่มีบันทึกผลทดสอบความจำระยะสั้น — ลองกดพูดกับน้องอุ่นใจว่า “เริ่มแบบทดสอบความจำระยะสั้น” หรือบันทึกคะแนนทดสอบด้านบนได้เลยครับ
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {wmRecords.slice(0, 12).map((r) => (
                <div
                  key={r.id}
                  className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-slate-500 tabular-nums">
                      <span className="font-semibold text-slate-900">
                        {r.phase === "pre_test"
                          ? "Pre-test"
                          : r.phase === "post_test"
                            ? "Post-test"
                            : "ฝึกประจำวัน"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {r.form === "form_a"
                          ? "Form A"
                          : r.form === "form_b"
                            ? "Form B"
                            : "ชุดคำทั่วไป"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {new Date(r.timestamp).toLocaleString("th-TH", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{r.source.toUpperCase()}</span>
                    </div>
                    <p className="text-slate-800 tabular-nums">
                      ทวนคำศัพท์{" "}
                      <span className="font-semibold">
                        {r.wordRecallScore ?? "-"}/{r.wordTotal} คำ
                      </span>
                      {r.learningTrials ? ` (${r.learningTrials} รอบ)` : ""}
                      {" · "}Digit Forward:{" "}
                      <span className="font-semibold">{r.digitSpanForward ?? "-"} หลัก</span>
                      {" · "}Digit Backward:{" "}
                      <span className="font-semibold">{r.digitSpanBackward ?? "-"} หลัก</span>
                      {r.notes ? ` — ${r.notes}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteWorkingMemory(r.id)}
                    aria-label="ลบบันทึกความจำ"
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer self-end sm:self-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section 0.75: AI Fact-Check & Fake News Detection History Archive */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isEn
                  ? "AI Fact-Check & Fake News History (All Previously Sent Claims)"
                  : "ประวัติการตรวจจับข่าวปลอมและข้อความทั้งหมดที่ผู้สูงอายุเคยถาม"}
              </h2>
              <p className="text-xs text-slate-500">
                {isEn
                  ? "Encrypted record of every news rumor, forwarded message, or scam alert checked via voice or the AI Fact-Checker."
                  : "บันทึกข้อมูลทุกข้อความและข่าวลือที่ผู้สูงอายุส่งตรวจสอบ พร้อมเหตุผลว่าทำไมถึงจริงหรือปลอม และแหล่งข่าวทางการที่อ้างอิง"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-5 shrink-0 tabular-nums text-left">
              <div>
                <p className="text-[11px] text-slate-500">{isEn ? "Checked" : "ตรวจทั้งหมด"}</p>
                <p className="text-sm font-semibold text-slate-900">{fcCounts.total}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">{isEn ? "Verified True" : "เรื่องจริง"}</p>
                <p className="text-sm font-semibold text-emerald-700">{fcCounts.trueCount}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">{isEn ? "Fake/Misleading" : "ข่าวปลอม/คลาดเคลื่อน"}</p>
                <p className="text-sm font-semibold text-rose-700">{fcCounts.fakeCount}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">{isEn ? "Scam Alerts" : "เตือนภัยมิจฉาชีพ"}</p>
                <p className="text-sm font-semibold text-red-700">{fcCounts.scamCount}</p>
              </div>
            </div>
          </div>

          <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center gap-2">
            {(
              [
                { id: "all", th: "ทั้งหมด", en: "All" },
                { id: "verified_true", th: "เรื่องจริง", en: "Verified True" },
                { id: "fake_or_misleading", th: "ข่าวปลอม/เข้าใจผิด", en: "Fake / Misleading" },
                { id: "scam_alert", th: "มิจฉาชีพ", en: "Scam Alerts" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFactCheckFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  factCheckFilter === opt.id
                    ? "bg-white text-slate-900 border border-slate-300 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {isEn ? opt.en : opt.th}
              </button>
            ))}
          </div>

          {filteredFactChecks.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-slate-500">
              {allFactChecks.length === 0
                ? isEn
                  ? "No news claims or forwarded messages have been fact-checked yet."
                  : "ยังไม่มีประวัติการตรวจจับข่าวหรือข้อความที่ส่งตรวจสอบ — ทดลองถามน้องอุ่นใจหรือใช้หน้า AI ตรวจข่าวจริง/ปลอมได้เลยครับ"
                : isEn
                  ? "No fact-check records match the selected filter."
                  : "ไม่พบรายการที่ตรงกับตัวกรองที่เลือก"}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredFactChecks.map((fc) => {
                const style = getLogVerdictStyle(fc.verdict);
                const VerdictIcon = style.Icon;
                const channelLabel =
                  fc.channel === "esp32"
                    ? "ESP32"
                    : fc.channel === "web_voice"
                      ? "WEB VOICE"
                      : "AI CHECKER";
                return (
                  <div key={fc.id} className="px-6 py-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className={`inline-flex items-center gap-1.5 font-semibold ${style.textClass}`}>
                            <VerdictIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>{isEn ? fc.verdictLabelEn : fc.verdictLabelTh}</span>
                          </span>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="text-slate-500 tabular-nums">
                            {new Date(fc.timestamp).toLocaleString(isEn ? "en-US" : "th-TH", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="font-mono text-[11px] text-slate-600">{channelLabel}</span>
                          {fc.redactedCount && fc.redactedCount > 0 && (
                            <>
                              <span aria-hidden="true" className="text-slate-400">·</span>
                              <span className="text-emerald-700 font-medium">
                                {isEn ? "PII Redacted" : `ซ่อนข้อมูลลับ ${fc.redactedCount} จุด`}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-slate-900">“{fc.claim}”</p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleDeleteFactCheck(fc.id)}
                        aria-label={isEn ? "Delete fact-check entry" : "ลบประวัติการตรวจสอบนี้"}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer shrink-0 self-start"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className={`p-3.5 rounded-xl border text-xs space-y-2 ${style.bgClass}`}>
                      <p className="text-slate-900 leading-relaxed">
                        <span className="font-semibold">{isEn ? "Summary: " : "สรุปผล: "}</span>
                        {fc.simpleSummaryForElder}
                      </p>
                      <p className="text-slate-800 leading-relaxed">
                        <span className="font-semibold">{isEn ? "Why: " : "เหตุผลละเอียด: "}</span>
                        {fc.detailedReasoning}
                      </p>
                      <p className="text-slate-800 leading-relaxed">
                        <span className="font-semibold">{isEn ? "Verified Reality: " : "ข้อเท็จจริง: "}</span>
                        {fc.verifiedTruth}
                      </p>
                      <p className="text-slate-900 leading-relaxed font-medium">
                        <span className="font-semibold">{isEn ? "Safety Advice: " : "คำแนะนำ: "}</span>
                        {fc.elderSafetyAdvice}
                      </p>
                    </div>

                    <div className="space-y-1 text-xs text-slate-600">
                      <p>
                        <span className="font-medium text-slate-700">
                          {isEn ? "Sources Checked: " : "แหล่งอ้างอิงที่ตรวจ: "}
                        </span>
                        {fc.sourcesChecked.join(" · ")}
                      </p>
                      {fc.sourceLinks.length > 0 && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5">
                          {fc.sourceLinks.map((src) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-rose-700 hover:underline"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{src.agencyOrOutlet || src.title}</span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 1: Daily Family Conversation Summaries */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-base font-semibold text-slate-900">
                {isEn
                  ? "Daily Family Conversation Digest"
                  : "สรุปการสนทนาประจำวันสำหรับบุตรหลาน"}
              </h1>
              <p className="text-xs text-slate-500">
                {isEn
                  ? `Daily summary of what ${patientDisplayName} discussed with Ounjai, key topics, and mood.`
                  : `สรุปภาพรวมรายวันว่า ${patientDisplayName} พูดคุยเรื่องอะไรกับน้องอุ่นใจบ้าง พร้อมหัวข้อสำคัญและสภาพอารมณ์`}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={refreshingSummaryKey !== null || vault.dailySummaries.length === 0}
                onClick={() => void handleRefreshSummaries()}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshingSummaryKey === "all" ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>
                  {refreshingSummaryKey === "all"
                    ? isEn
                      ? "Summarizing..."
                      : "กำลังสรุปด้วย AI..."
                    : isEn
                      ? "Refresh Daily AI Summaries"
                      : "อัปเดตสรุปรายวัน"}
                </span>
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExportJson()}
                className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {exporting
                    ? isEn
                      ? "Exporting..."
                      : "กำลังส่งออก..."
                    : isEn
                      ? "Export JSON"
                      : "ส่งออก JSON"}
                </span>
              </button>
            </div>
          </div>

          {vault.dailySummaries.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {isEn
                ? "No conversations recorded yet. Daily summaries will appear here automatically."
                : "ยังไม่มีบันทึกการสนทนาในระบบ เมื่อเริ่มพูดคุยกับน้องอุ่นใจ สรุปประจำวันจะปรากฏที่นี่โดยอัตโนมัติ"}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {vault.dailySummaries.map((day) => {
                const isToday = day.date === todayIso;
                const isRefreshingThis =
                  refreshingSummaryKey === day.date || refreshingSummaryKey === "all";
                const isSelectedDate = selectedDateFilter === day.date;
                return (
                  <div key={day.date} className="px-6 py-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                          <Calendar className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                          <span>
                            {isToday
                              ? `${isEn ? "Today" : "วันนี้"} · ${day.thaiDateLabel}`
                              : day.thaiDateLabel}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                          <span className="text-rose-600 font-semibold">
                            {isEn ? "Mood" : "อารมณ์"} {day.moodScore ?? 3}/5 · {day.moodLabel || (isEn ? "Steady" : "ปกติ")}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {isEn ? `${day.sessionCount} chats` : `สนทนา ${day.sessionCount} ครั้ง`}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {isEn ? `${day.messageCount} msgs` : `${day.messageCount} ข้อความ`}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {day.sources.map((s) => s.toUpperCase()).join(", ")}
                          </span>
                          {day.alertCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-rose-600 font-medium">
                                {isEn ? `${day.alertCount} alerts` : `แจ้งเตือน ${day.alertCount} รายการ`}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedDateFilter(isSelectedDate ? "all" : day.date)
                          }
                          className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                            isSelectedDate
                              ? "border-rose-600 bg-rose-50 text-rose-700"
                              : "border-slate-200 hover:bg-slate-50 text-slate-700"
                          }`}
                        >
                          {isSelectedDate
                            ? isEn
                              ? "Show All Days"
                              : "แสดงทุกวัน"
                            : isEn
                              ? "Filter Chat"
                              : "ดูแชทวันนี้"}
                        </button>
                        <button
                          type="button"
                          disabled={refreshingSummaryKey !== null}
                          onClick={() => void handleRefreshSummaries(day.date)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${isRefreshingThis ? "animate-spin" : ""}`}
                            aria-hidden="true"
                          />
                          <span>
                            {isRefreshingThis
                              ? isEn
                                ? "Summarizing..."
                                : "กำลังสรุป..."
                              : isEn
                                ? "Re-analyze AI"
                                : "สรุปใหม่ด้วย AI"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDay(day.date)}
                          aria-label={isEn ? `Delete day ${day.date}` : `ลบข้อมูลวันที่ ${day.date}`}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <p className="text-sm text-slate-800 leading-relaxed">{day.summaryText}</p>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-x-6 gap-y-1 text-xs text-slate-600">
                      <div>
                        <span className="font-medium text-slate-700">
                          {isEn ? "Topics: " : "หัวข้อที่คุย: "}
                        </span>
                        <span>{day.topics.join(" · ")}</span>
                      </div>
                      <div>
                        <span className="font-medium text-slate-700">
                          {isEn ? "Wellbeing: " : "ภาพรวมอารมณ์: "}
                        </span>
                        <span>{day.moodOrWellbeing}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 2: Full Encrypted Chat History for Family */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  ประวัติการสนทนาระหว่าง {patientDisplayName} และน้องอุ่นใจ
                </h2>
                <p className="text-xs text-slate-500">
                  แสดงบทสนทนาจริงทั้งหมด (ระบบซ่อนเลขบัตรประชาชน เลขบัญชี และรหัส OTP อัตโนมัติ)
                </p>
              </div>
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
                {(
                  [
                    { id: "all", label: "ทั้งหมด" },
                    { id: "web", label: "WEB" },
                    { id: "esp32", label: "ESP32" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSessionFilter(opt.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                      sessionFilter === opt.id
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-4">
                <select
                  aria-label="กรองตามวันที่"
                  value={selectedDateFilter}
                  onChange={(e) => setSelectedDateFilter(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:bg-white focus:outline-none focus:border-rose-500"
                >
                  <option value="all">ทุกวันที่ ({vault.sessions.length} ครั้ง)</option>
                  {vault.dailySummaries.map((d) => (
                    <option key={d.date} value={d.date}>
                      {d.date === todayIso ? `วันนี้ (${d.date})` : d.thaiDateLabel} · {d.sessionCount} ครั้ง
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-8 relative">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="ค้นหาคำพูดหรือหัวข้อที่คุย..."
                  className="w-full h-9 pl-8 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>
          </div>

          {filteredSessions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              ไม่พบประวัติการสนทนาที่ตรงกับตัวกรอง
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {filteredSessions.map((sess, idx) => {
                const isOpen = expandedSessionMap[sess.id] ?? idx === 0;
                const toggleOpen = () =>
                  setExpandedSessionMap((prev) => ({
                    ...prev,
                    [sess.id]: !(prev[sess.id] ?? idx === 0),
                  }));

                return (
                  <div key={sess.id} className="px-6 py-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={toggleOpen}
                        className="text-left space-y-0.5 cursor-pointer flex-1 min-w-0"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                          <span className="font-semibold text-slate-900">
                            {sess.source === "esp32" ? "ESP32" : "WEB"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {new Date(sess.startedAt).toLocaleString("th-TH", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{sess.messages.length} ข้อความ</span>
                          {sess.alertCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-rose-600 font-medium">
                                {sess.alertCount} แจ้งเตือน
                              </span>
                            </>
                          )}
                        </div>
                        {!isOpen && (
                          <p className="text-sm text-slate-700 truncate">
                            {sess.messages[0]?.text || "สนทนาด้วยเสียง"}
                          </p>
                        )}
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={toggleOpen}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs text-slate-700 cursor-pointer"
                        >
                          {isOpen ? "ย่อบทสนทนา" : "ดูบทสนทนา"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSession(sess.id)}
                          aria-label="ลบประวัติสนทนา"
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-500 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="pt-3 border-t border-slate-200 space-y-3">
                        {sess.messages.map((m) => (
                          <div
                            key={m.id}
                            className={`flex flex-col ${
                              m.role === "user" ? "items-end" : "items-start"
                            }`}
                          >
                            <div className="flex items-center gap-2 text-[11px] text-slate-500 mb-1 tabular-nums">
                              <span className="font-medium text-slate-700">
                                {m.role === "user" ? patientDisplayName : "น้องอุ่นใจ (AI)"}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {new Date(m.timestamp).toLocaleTimeString("th-TH", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                              {(m.redactedCount ?? 0) > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-700">
                                    ซ่อนข้อมูลลับอัตโนมัติ ({m.redactedCount})
                                  </span>
                                </>
                              )}
                            </div>
                            <div
                              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                                m.role === "user"
                                  ? "bg-slate-900 text-white"
                                  : "bg-slate-100 text-slate-900"
                              }`}
                            >
                              {m.text}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 3: Caregiver Alerts */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              การแจ้งเตือนผู้ดูแล (Caregiver Alerts)
            </h2>
            <p className="text-xs text-slate-500">
              ระบบตรวจจับคำพูดเกี่ยวกับอาการป่วย ภาวะหลงทาง มิจฉาชีพ และปุ่ม SOS อัตโนมัติ
            </p>
          </div>

          {vault.alerts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              ยังไม่พบการแจ้งเตือนฉุกเฉิน
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {vault.alerts.map((al) => (
                <div
                  key={al.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                      <span
                        className={
                          al.acknowledged ? "text-slate-500" : "text-rose-600 font-semibold"
                        }
                      >
                        {SEVERITY_LABELS[al.severity] || al.severity}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ALERT_CATEGORY_LABELS[al.category] || al.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{al.source === "esp32" ? "ESP32" : "WEB"}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {new Date(al.timestamp).toLocaleString("th-TH", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{al.acknowledged ? "รับทราบแล้ว" : "รอผู้ดูแลตรวจสอบ"}</span>
                    </div>
                    <p className="text-sm font-medium text-slate-900">{al.summary}</p>
                    {al.excerpt && (
                      <p className="text-xs text-slate-600">“{al.excerpt}”</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!al.acknowledged && (
                      <button
                        type="button"
                        onClick={() => void handleAcknowledge(al.id)}
                        className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium shrink-0 cursor-pointer transition-colors"
                      >
                        รับทราบแจ้งเตือน
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteAlert(al.id)}
                      aria-label="ลบแจ้งเตือนนี้"
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  if (activeTab === "eval") {
    return (
      <ProjectEvaluationPanel
        vault={vault}
        language={language}
        onAuthFetch={onAuthFetch}
        onRefreshVault={onRefreshVault}
      />
    );
  }

  if (activeTab === "architecture") {
    return (
      <CognitiveSecurityArchitecturePanel
        language={language}
        careToken={careToken}
        patientDisplayName={vault?.profile?.nickname || vault?.profile?.fullName || "คุณยาย"}
        onAuthFetch={onAuthFetch}
      />
    );
  }

  // ============================================================================
  // Tab 5: ESP32-S3 & ESP32-C6 Dual Speaker Integration + Drivers Guide
  // ============================================================================
  const currentHost =
    typeof window !== "undefined" ? window.location.host : "your-app.run.app";
  const currentUseSsl =
    typeof window !== "undefined" ? window.location.protocol === "https:" : true;
  const currentPort =
    typeof window !== "undefined"
      ? Number(window.location.port) || (currentUseSsl ? 443 : 80)
      : 443;
  const arduinoCode = buildEsp32ArduinoSnippet(
    currentHost,
    revealedToken?.token || "",
    selectedBoardModel,
    currentUseSsl,
    currentPort
  );
  const isC6 = selectedBoardModel === "esp32-c6";

  const handleGenerateEsp32Token = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviceNameInput.trim()) return;
    setCreatingDevice(true);
    try {
      const res = await onAuthFetch("/api/care/esp32/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: deviceNameInput.trim(),
          boardModel: selectedBoardModel,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        rawToken?: string;
        device?: { name: string; boardModel?: Esp32BoardModel };
      };
      if (res.ok && data.rawToken) {
        setRevealedToken({
          name: data.device?.name || deviceNameInput.trim(),
          boardModel: data.device?.boardModel || selectedBoardModel,
          token: data.rawToken,
        });
        await onRefreshVault();
        await onRefreshSummary();
      }
    } finally {
      setCreatingDevice(false);
    }
  };

  const handleRevokeDevice = async (id: string) => {
    await onAuthFetch(`/api/care/esp32/tokens/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefreshVault();
    await onRefreshSummary();
  };

  const playSpokenPhrase = (text: string, wavBase64: string | null) => {
    if (simAudioRef.current) {
      try {
        simAudioRef.current.pause();
      } catch {
        // ignore
      }
      simAudioRef.current = null;
    }
    if (wavBase64) {
      try {
        const audio = new Audio(`data:audio/wav;base64,${wavBase64}`);
        simAudioRef.current = audio;
        void audio.play().catch(() => {
          if (typeof window !== "undefined" && "speechSynthesis" in window) {
            window.speechSynthesis.cancel();
            const u = new SpeechSynthesisUtterance(text);
            u.lang = "th-TH";
            u.rate = 0.92;
            window.speechSynthesis.speak(u);
          }
        });
        return;
      } catch {
        // fall through to speechSynthesis
      }
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "th-TH";
      u.rate = 0.92;
      window.speechSynthesis.speak(u);
    }
  };

  const triggerSimulatedButtonAction = async (action: "start" | "stop" | "sos") => {
    setSimBusy(true);
    try {
      const res = await onAuthFetch("/api/care/esp32/button-simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        active?: boolean;
        spokenText?: string;
        audioBase64?: string | null;
      };
      if (res.ok && data.ok) {
        if (action === "sos") {
          setSimStatusMsg("เปิดเสียงไซเรนและแจ้งเตือนผู้ดูแลเรียบร้อยแล้ว (SOS ค้าง 3 วินาที)");
          await onRefreshVault();
          await onRefreshSummary();
        } else {
          const nextActive = action === "start";
          setSimConversationActive(nextActive);
          const spoken = data.spokenText || (nextActive ? "เริ่มการสนทนา" : "หยุดสนทนา");
          setSimStatusMsg(`ลำโพงพูด: "${spoken}"`);
          playSpokenPhrase(spoken, data.audioBase64 ?? null);
        }
      }
    } finally {
      setSimBusy(false);
    }
  };

  const handleMultiBtnDown = () => {
    if (simBusy) return;
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdSosFiredRef.current = false;
    holdStartRef.current = Date.now();
    setHoldElapsedMs(1);
    holdTimerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - holdStartRef.current;
      setHoldElapsedMs(Math.min(3000, elapsed));
      if (elapsed >= 3000 && !holdSosFiredRef.current) {
        holdSosFiredRef.current = true;
        if (holdTimerRef.current !== null) {
          window.clearInterval(holdTimerRef.current);
          holdTimerRef.current = null;
        }
        setHoldElapsedMs(0);
        void triggerSimulatedButtonAction("sos");
      }
    }, 50);
  };

  const handleMultiBtnUp = () => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    const hadPress = holdStartRef.current > 0;
    const sosAlreadyFired = holdSosFiredRef.current;
    holdStartRef.current = 0;
    setHoldElapsedMs(0);
    if (hadPress && !sosAlreadyFired && !simBusy) {
      void triggerSimulatedButtonAction(simConversationActive ? "stop" : "start");
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Architecture Flow + Dual Board Switcher */}
      <section className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-lg sm:text-xl font-semibold text-slate-900">
              {isEn
                ? "Smart Home Speakers: ESP32-S3 & ESP32-C6"
                : "อุปกรณ์ลำโพงบ้าน: รองรับทั้ง ESP32-S3 และ ESP32-C6"}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              เชื่อมต่อที่{" "}
              <span className="font-mono text-slate-800">
                wss://{currentHost}/ws/esp32?rate=16000&amp;mic=1&amp;board={selectedBoardModel}&amp;token=...
              </span>{" "}
              รองรับทั้งไมค์ <span className="font-semibold text-slate-900">INMP441</span> และลำโพง{" "}
              <span className="font-semibold text-slate-900">MAX98357A</span> พร้อมระบบกันเสียงสะท้อน 3 ชั้นและ Ring Buffer กัน Wi-Fi สะดุด
            </p>
          </div>

          {/* Board Selector */}
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-2xl shrink-0 self-start">
            {(
              [
                { id: "esp32-s3", label: "ESP32-S3" },
                { id: "esp32-c6", label: "ESP32-C6" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectBoard(opt.id)}
                className={`min-h-[42px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                  selectedBoardModel === opt.id
                    ? "bg-white text-rose-600 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Driver & Software Installation Guide ("ต้องลง Driver อะไรของใครบ้าง") */}
        <div className="pt-4 border-t border-slate-200/80 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {isEn
              ? "Required Drivers, Board Packages & Libraries"
              : "ต้องลง Driver, Board Package และ Library อะไรของใครบ้าง"}
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">รายการ</th>
                  <th className="py-2 pr-3 font-medium">ผู้พัฒนา / เจ้าของ</th>
                  <th className="py-2 font-medium">ใช้เมื่อไร / รองรับบอร์ด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-slate-700">
                <tr>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">
                    บอร์ดแพ็กเกจ <span className="font-mono">esp32</span> (v3.0.0+)
                  </td>
                  <td className="py-2.5 pr-3 font-medium">Espressif Systems</td>
                  <td className="py-2.5">
                    จำเป็นใน Arduino IDE (รวมไลบรารี <span className="font-mono">ESP_I2S</span> แล้ว ใช้ได้ทั้ง S3 และ C6)
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">
                    USB CDC / Serial-JTAG (ใน OS)
                  </td>
                  <td className="py-2.5 pr-3">Microsoft / Apple (มาพร้อม Windows 10/11 &amp; macOS)</td>
                  <td className="py-2.5">
                    ไม่ต้องลง Driver เพิ่มเมื่อเสียบช่อง Native USB ของ ESP32-S3 และ ESP32-C6 (เปิด USB CDC On Boot)
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">
                    CP210x Universal / VCP Driver
                  </td>
                  <td className="py-2.5 pr-3 font-medium">Silicon Labs</td>
                  <td className="py-2.5">
                    ลงเพิ่มเฉพาะบอร์ด S3/C6 ที่เสียบช่อง UART และใช้ชิป <span className="font-mono">CP2102 / CP2104</span>
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">
                    CH340 / CH341 / CH343 Driver
                  </td>
                  <td className="py-2.5 pr-3 font-medium">WCH (Nanjing Qinheng)</td>
                  <td className="py-2.5">
                    ลงเพิ่มเฉพาะบอร์ด S3/C6 ที่เสียบช่อง UART และใช้ชิป <span className="font-mono">CH340 / CH343</span>
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-3 font-medium text-slate-900">
                    Library: <span className="font-mono">WebSockets</span>
                  </td>
                  <td className="py-2.5 pr-3 font-medium">Markus Sattler (Links2004)</td>
                  <td className="py-2.5">
                    ติดตั้งผ่าน Arduino Library Manager สำหรับเชื่อมต่อ <span className="font-mono">wss://</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500 font-mono break-all">
            Board Manager URL: https://espressif.github.io/arduino-esp32/package_esp32_index.json
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* Device Token Manager & Dynamic I2S Pinout */}
        <div className="lg:col-span-5 space-y-5">
          <section className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900">
                สร้างรหัสเชื่อมต่อบอร์ด ({isC6 ? "ESP32-C6" : "ESP32-S3"})
              </h2>
              <p className="text-xs text-slate-500">
                รหัสเชื่อมต่อจะถูกบันทึกถาวรในคลังเข้ารหัส แม้ปิดแอปหรือรีเฟรชหน้าเว็บก็ยังอยู่ครบครับ
              </p>
            </div>
            <form onSubmit={handleGenerateEsp32Token} className="flex items-center gap-2">
              <input
                type="text"
                value={deviceNameInput}
                onChange={(e) => setDeviceNameInput(e.target.value)}
                placeholder="ชื่อห้องหรือบอร์ด"
                className="flex-1 min-w-0 h-11 px-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-base sm:text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
              <button
                type="submit"
                disabled={creatingDevice}
                className="min-h-[44px] px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium shrink-0 cursor-pointer disabled:opacity-50"
              >
                {creatingDevice ? "กำลังสร้าง..." : "สร้างโทเคน"}
              </button>
            </form>

            {revealedToken && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-amber-900 font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      คัดลอกทันที ({revealedToken.boardModel === "esp32-c6" ? "ESP32-C6" : "ESP32-S3"}):{" "}
                      {revealedToken.name}
                    </span>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 truncate font-mono text-xs bg-white px-2.5 py-1.5 rounded-xl border border-amber-200 text-slate-900">
                    {revealedToken.token}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopy("token", revealedToken.token)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-medium text-amber-900 inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{copiedKey === "token" ? "คัดลอกแล้ว" : "คัดลอก"}</span>
                  </button>
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-200 pt-2 border-t border-slate-200">
              {vault.esp32Devices.length === 0 ? (
                <p className="py-4 text-xs text-slate-500 text-center">
                  ยังไม่มีบอร์ด ESP32 ที่ลงทะเบียนไว้
                </p>
              ) : (
                vault.esp32Devices.map((dev) => (
                  <div
                    key={dev.id}
                    className="py-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {dev.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                        <span className="font-mono text-slate-700">
                          {dev.boardModel === "esp32-c6" ? "ESP32-C6" : "ESP32-S3"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{dev.tokenPrefix}…</span>
                        <span aria-hidden="true">·</span>
                        <span className={dev.connected ? "text-emerald-700 font-medium" : ""}>
                          {dev.connected ? "ออนไลน์" : "ออฟไลน์"}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {dev.rawToken && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRevealedToken({
                                name: dev.name,
                                boardModel: dev.boardModel === "esp32-c6" ? "esp32-c6" : "esp32-s3",
                                token: dev.rawToken!,
                              });
                              void handleCopy(`dev-${dev.id}`, dev.rawToken!);
                            }}
                            className="min-h-[38px] px-2.5 py-1 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs text-slate-700 cursor-pointer inline-flex items-center gap-1"
                          >
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            <span>{copiedKey === `dev-${dev.id}` ? "คัดลอกแล้ว" : "ใช้/คัดลอก"}</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleRevokeDevice(dev.id)}
                        className="min-h-[38px] px-2.5 py-1 rounded-xl border border-slate-200 hover:bg-red-50 hover:border-red-200 text-xs text-slate-600 hover:text-red-700 cursor-pointer"
                      >
                        เพิกถอน
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Dynamic I2S Pinout Table for ESP32-S3 and ESP32-C6 (MAX98357A + INMP441) */}
          <section className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              ตารางต่อสาย {isC6 ? "ESP32-C6" : "ESP32-S3"} + ลำโพง MAX98357A + ไมค์ INMP441
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 font-medium">อุปกรณ์</th>
                    <th className="py-2 font-medium">ขาโมดูล / ช่องทาง</th>
                    <th className="py-2 font-medium text-right">
                      {isC6 ? "GPIO ESP32-C6" : "GPIO ESP32-S3"}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono text-slate-700">
                  <tr>
                    <td className="py-2 font-sans">ไมค์ INMP441 (I2S RX)</td>
                    <td className="py-2">SCK / WS / SD</td>
                    <td className="py-2 text-right tabular-nums text-emerald-700 font-semibold">
                      {isC6 ? "6 (แชร์ BCLK) / 7 (แชร์ LRC) / 2" : "4 / 5 / 6 (แยกบัส I2S1)"}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans">INMP441 (ไฟเลี้ยง/ช่อง)</td>
                    <td className="py-2">VDD / GND / L/R</td>
                    <td className="py-2 text-right font-sans">VDD → 3.3V · L/R → GND (Left)</td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans">แอมป์ลำโพง MAX98357A</td>
                    <td className="py-2">LRC / BCLK / DIN</td>
                    <td className="py-2 text-right tabular-nums">
                      {isC6 ? "7 / 6 / 8" : "15 / 18 / 21"}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans">MAX98357A (เปิดเสียง/เกน)</td>
                    <td className="py-2">SD / GAIN / VIN</td>
                    <td className="py-2 text-right font-sans">SD → 3.3V · GAIN ลอย · VIN → 5V</td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans">ปุ่มอเนกประสงค์ (1 ครั้ง / ค้าง 3 วิ)</td>
                    <td className="py-2">Button → GND</td>
                    <td className="py-2 text-right tabular-nums">
                      {isC6 ? "GPIO 9 (BOOT)" : "GPIO 0 (BOOT)"}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1.5 leading-relaxed">
              <p className="font-semibold">
                สถาปัตยกรรม MindClip (INMP441 + MAX98357A แบบ I2S 32-bit Mono Left 16kHz):
              </p>
              <p>
                1. <span className="font-semibold">แปลงเสียงชัดระดับ Loopback:</span> อ่าน <span className="font-mono">int32_t</span> ตรงกับขาเดิม (SD=GPIO2, DIN=GPIO8, BCLK=6, LRC=7) แปลงเป็น PCM16 16kHz ส่งทีละ 512 ตัวอย่าง (<span className="font-mono">1,024 bytes / 32ms</span>) พร้อมตัวกันเสียงแตก (Soft-Limiter)
              </p>
              <p>
                2. <span className="font-semibold">ไม่บล็อก Wi-Fi / WebSocket:</span> ใช้ไดรเวอร์ ESP-IDF <span className="font-mono">driver/i2s_std.h</span> ตั้ง Timeout สั้น (5–8ms แทน <span className="font-mono">portMAX_DELAY</span>) + Ring Buffer แยก TX/RX และปิด Wi-Fi Sleep
              </p>
              <p>
                3. <span className="font-semibold">กันเสียงสะท้อน &amp; ปิดเสียงเงียบทันที:</span> ระหว่าง AI พูดหรือได้รับ <span className="font-mono">mic_gate</span>/<span className="font-mono">conversation_stop</span> บอร์ดจะล้างบัฟเฟอร์ลำโพงและระบาย RX DMA ทิ้งอัตโนมัติ (หันรู INMP441 ออกจากลำโพง ปล่อย GAIN ลอย)
              </p>
            </div>
          </section>

          {/* Interactive Multifunction ESP32 Button Simulator */}
          <section className="bg-white border border-slate-200/80 rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                จำลองปุ่มบน ESP32 (กด 1 ครั้ง / ค้าง 3 วิ)
              </h2>
              <span
                className={`text-xs font-medium inline-flex items-center gap-1.5 ${
                  simConversationActive ? "text-emerald-700" : "text-slate-500"
                }`}
              >
                {simConversationActive ? (
                  <>
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>กำลังสนทนา</span>
                  </>
                ) : (
                  <>
                    <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>หยุดสนทนา</span>
                  </>
                )}
              </span>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onPointerDown={handleMultiBtnDown}
                onPointerUp={handleMultiBtnUp}
                onPointerCancel={handleMultiBtnUp}
                onPointerLeave={() => {
                  if (holdStartRef.current > 0 && !holdSosFiredRef.current) {
                    if (holdTimerRef.current !== null) {
                      window.clearInterval(holdTimerRef.current);
                      holdTimerRef.current = null;
                    }
                    holdStartRef.current = 0;
                    setHoldElapsedMs(0);
                  }
                }}
                disabled={simBusy}
                className={`w-full min-h-[48px] py-3 px-4 rounded-2xl text-sm font-semibold transition-colors cursor-pointer select-none flex items-center justify-center gap-2 ${
                  holdElapsedMs > 0
                    ? "bg-red-700 text-white"
                    : simConversationActive
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-slate-900 hover:bg-slate-800 text-white"
                } disabled:opacity-60`}
              >
                <Siren className="w-4 h-4" aria-hidden="true" />
                <span>
                  {holdElapsedMs > 0
                    ? `กดค้างฉุกเฉิน ${(holdElapsedMs / 1000).toFixed(1)} / 3.0 วินาที...`
                    : simConversationActive
                      ? "กด 1 ครั้ง: หยุดสนทนา · กดค้าง 3 วิ: ฉุกเฉินไซเรน"
                      : "กด 1 ครั้ง: เริ่มการสนทนา · กดค้าง 3 วิ: ฉุกเฉินไซเรน"}
                </span>
              </button>

              {holdElapsedMs > 0 && (
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-red-600 transition-all duration-75"
                    style={{ width: `${Math.min(100, (holdElapsedMs / 3000) * 100)}%` }}
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={simBusy}
                  onClick={() =>
                    void triggerSimulatedButtonAction(simConversationActive ? "stop" : "start")
                  }
                  className="min-h-[44px] py-2 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50"
                >
                  {simConversationActive ? 'ทดสอบพูด "หยุดสนทนา"' : 'ทดสอบพูด "เริ่มการสนทนา"'}
                </button>
                <button
                  type="button"
                  disabled={simBusy}
                  onClick={() => void triggerSimulatedButtonAction("sos")}
                  className="min-h-[44px] py-2 px-3 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-medium text-red-700 cursor-pointer disabled:opacity-50"
                >
                  ทดสอบไซเรน SOS (3 วิ)
                </button>
              </div>

              {simStatusMsg && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                  {simStatusMsg}
                </p>
              )}
            </div>
          </section>
        </div>

        {/* Arduino Firmware Snippet */}
        <section className="lg:col-span-7 bg-white border border-slate-200/80 rounded-3xl overflow-hidden flex flex-col">
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                โค้ด MindClip สำหรับ {isC6 ? "ESP32-C6" : "ESP32-S3"} (INMP441 + MAX98357A · Non-Blocking I2S)
              </h2>
              <p className="text-xs text-slate-500">
                {isC6
                  ? "ESP32-C6 driver/i2s_std.h Full-Duplex 32-bit Mono Left 16kHz · Ring Buffer ไม่มี portMAX_DELAY + Anti-Echo"
                  : "ESP32-S3 แยกบัส TX/RX อิสระ 32-bit Mono Left 16kHz · Ring Buffer ไม่มี portMAX_DELAY + Anti-Echo"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy("sketch", arduinoCode)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{copiedKey === "sketch" ? "คัดลอกโค้ดแล้ว" : "คัดลอกโค้ด"}</span>
            </button>
          </div>
          <pre className="p-5 bg-slate-900 text-slate-100 text-xs font-mono leading-relaxed overflow-x-auto flex-1">
            <code>{arduinoCode}</code>
          </pre>
        </section>
      </div>
    </div>
  );
  };

  const handleVaultSwitchProfile = async (profileId: string) => {
    if (!profileId || profileId === vault.activeProfileId || profileActionBusy) return;
    setProfileActionBusy(true);
    setProfileActionMsg(null);
    try {
      if (onSwitchProfile) {
        await onSwitchProfile(profileId);
      } else {
        const res = await fetch("/api/care/profiles/switch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify({ profileId }),
        });
        if (res.ok) {
          await onRefreshVault();
          await onRefreshSummary();
        }
      }
    } finally {
      setProfileActionBusy(false);
    }
  };

  const handleCreateNewProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileNickname.trim() && !newProfileFullName.trim()) {
      setProfileActionMsg({
        type: "err",
        text: isEn
          ? "Please enter a nickname or full name for the new profile."
          : "กรุณากรอกชื่อเล่นหรือชื่อ-นามสกุลของโปรไฟล์ใหม่",
      });
      return;
    }
    setProfileActionBusy(true);
    setProfileActionMsg(null);
    try {
      const parsedAge = newProfileAge.trim() ? Number(newProfileAge) : null;
      const res = await onAuthFetch("/api/care/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          honorific: newProfileHonorific.trim() || "คุณ",
          nickname: newProfileNickname.trim(),
          fullName: newProfileFullName.trim(),
          age: parsedAge && !Number.isNaN(parsedAge) ? parsedAge : null,
          aiPersonalityPreset: newProfilePreset,
          aiVoiceRoleLabel: newProfileRoleLabel.trim() || "น้องอุ่นใจ",
          aiPersonalityCustomPrompt: newProfileCustomPrompt.trim(),
          includeDefaultRoutines: newProfileIncludeRoutines,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setProfileActionMsg({
          type: "err",
          text: data.error || "สร้างโปรไฟล์ไม่สำเร็จ",
        });
        return;
      }
      setNewProfileNickname("");
      setNewProfileFullName("");
      setNewProfileCustomPrompt("");
      setShowCreateProfileForm(false);
      await onRefreshVault();
      await onRefreshSummary();
      setProfileActionMsg({
        type: "ok",
        text: isEn
          ? "Created isolated profile & switched active workspace."
          : "สร้างโปรไฟล์ใหม่แบบแยกข้อมูลอิสระ และสลับใช้งานเรียบร้อยแล้ว",
      });
    } catch {
      setProfileActionMsg({
        type: "err",
        text: isEn ? "Server connection error." : "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้",
      });
    } finally {
      setProfileActionBusy(false);
    }
  };

  const handleDeleteProfile = async (profileId: string) => {
    if (profileActionBusy || (vault.profiles?.length || 0) <= 1) return;
    setProfileActionBusy(true);
    setProfileActionMsg(null);
    try {
      const res = await onAuthFetch(`/api/care/profiles/${encodeURIComponent(profileId)}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setProfileActionMsg({
          type: "err",
          text: data.error || "ลบโปรไฟล์ไม่สำเร็จ",
        });
        return;
      }
      setConfirmDeleteProfileId(null);
      await onRefreshVault();
      await onRefreshSummary();
      setProfileActionMsg({
        type: "ok",
        text: isEn ? "Profile deleted." : "ลบโปรไฟล์เรียบร้อยแล้ว",
      });
    } catch {
      setProfileActionMsg({
        type: "err",
        text: isEn ? "Failed to delete profile." : "เกิดข้อผิดพลาดในการลบโปรไฟล์",
      });
    } finally {
      setProfileActionBusy(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Isolated Multi-Profile Switcher & Manager */}
      <section className="bg-white border border-slate-200/80 rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Users className="w-4 h-4 text-rose-600" aria-hidden="true" />
              <span>
                {isEn
                  ? "Isolated Multi-Profile Mode (Zero Cross-Profile Data Access)"
                  : "โหมดหลายโปรไฟล์ (แยกประวัติคุย ความจำ กิจวัตร และบุคลิก AI อิสระไม่ปะปนกัน)"}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              {isEn
                ? "Switching profiles changes chat history, daily summaries, routines, and AI persona immediately."
                : "เมื่อสลับโปรไฟล์ ระบบจะสลับประวัติการคุย กราฟอารมณ์ กิจวัตร และบุคลิกของ AI ตามโปรไฟล์นั้นทันที"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowCreateProfileForm((v) => !v);
              setProfileActionMsg(null);
            }}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showCreateProfileForm ? "ปิดฟอร์ม" : "เพิ่มโปรไฟล์ใหม่"}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(vault.profiles || []).map((prof) => {
            const isSelected = prof.id === vault.activeProfileId;
            const presetMeta = AI_PERSONALITY_OPTIONS.find((o) => o.id === prof.aiPersonalityPreset);
            return (
              <div
                key={prof.id}
                className={`inline-flex items-center gap-1 rounded-2xl border p-1 transition-colors ${
                  isSelected
                    ? "bg-slate-900 border-slate-900 text-white"
                    : "bg-slate-50 border-slate-200 text-slate-800"
                }`}
              >
                <button
                  type="button"
                  disabled={profileActionBusy || isSelected}
                  onClick={() => void handleVaultSwitchProfile(prof.id)}
                  className="px-2.5 py-1.5 text-left rounded-xl cursor-pointer disabled:cursor-default"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <span>{prof.label}</span>
                    {prof.age ? (
                      <span className={isSelected ? "text-slate-300" : "text-slate-500"}>
                        ({prof.age})
                      </span>
                    ) : null}
                  </div>
                  <div
                    className={`text-[10px] ${
                      isSelected ? "text-rose-200" : "text-slate-500"
                    }`}
                  >
                    AI: {prof.aiVoiceRoleLabel} ({isEn ? presetMeta?.enTitle : presetMeta?.thTitle || prof.aiPersonalityPreset}) ·{" "}
                    {prof.sessionCount} คุย · {prof.routineCount} กิจวัตร
                  </div>
                </button>
                {(vault.profiles?.length || 0) > 1 && (
                  <div className="pr-1">
                    {confirmDeleteProfileId === prof.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={profileActionBusy}
                          onClick={() => void handleDeleteProfile(prof.id)}
                          className="px-2 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[10px] font-medium cursor-pointer"
                        >
                          ยืนยันลบ
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProfileId(null)}
                          className={`px-2 py-1 rounded-lg text-[10px] cursor-pointer ${
                            isSelected ? "text-slate-300 hover:text-white" : "text-slate-500 hover:text-slate-800"
                          }`}
                        >
                          ยกเลิก
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProfileId(prof.id)}
                        title="ลบโปรไฟล์นี้"
                        aria-label={`ลบโปรไฟล์ ${prof.label}`}
                        className={`p-1.5 rounded-xl cursor-pointer transition-colors ${
                          isSelected
                            ? "text-slate-400 hover:text-red-300"
                            : "text-slate-400 hover:text-red-600"
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {profileActionMsg && (
          <div
            role="status"
            className={`p-3 rounded-xl border text-xs ${
              profileActionMsg.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            {profileActionMsg.text}
          </div>
        )}

        {showCreateProfileForm && (
          <form
            onSubmit={handleCreateNewProfile}
            className="pt-3 border-t border-slate-200 space-y-3 bg-slate-50/70 rounded-2xl p-4"
          >
            <p className="text-xs font-semibold text-slate-900">
              {isEn ? "Create New Isolated Profile" : "สร้างโปรไฟล์ผู้สูงอายุใหม่ (ข้อมูลแยกอิสระจากโปรไฟล์อื่น 100%)"}
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">คำนำหน้า</label>
                <input
                  type="text"
                  value={newProfileHonorific}
                  onChange={(e) => setNewProfileHonorific(e.target.value)}
                  placeholder="คุณตา / คุณยาย"
                  className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">ชื่อเล่น</label>
                <input
                  type="text"
                  value={newProfileNickname}
                  onChange={(e) => setNewProfileNickname(e.target.value)}
                  placeholder="เช่น ตาสมชาย"
                  className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">ชื่อ-นามสกุล</label>
                <input
                  type="text"
                  value={newProfileFullName}
                  onChange={(e) => setNewProfileFullName(e.target.value)}
                  placeholder="ระบุชื่อเต็ม"
                  className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">อายุ</label>
                <input
                  type="number"
                  min={1}
                  max={130}
                  value={newProfileAge}
                  onChange={(e) => setNewProfileAge(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">บุคลิกภาพ AI ประจำโปรไฟล์</label>
                <select
                  value={newProfilePreset}
                  onChange={(e) => {
                    const preset = e.target.value as AiPersonalityPreset;
                    setNewProfilePreset(preset);
                    const found = AI_PERSONALITY_OPTIONS.find((o) => o.id === preset);
                    if (found) setNewProfileRoleLabel(found.defaultRoleTh);
                  }}
                  className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs"
                >
                  {AI_PERSONALITY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.thTitle}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">ชื่อเรียกแทนตัว AI</label>
                <input
                  type="text"
                  value={newProfileRoleLabel}
                  onChange={(e) => setNewProfileRoleLabel(e.target.value)}
                  placeholder="เช่น น้องอุ่นใจ / พี่ใจดี"
                  className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">สไตล์การพูดเพิ่มเติม (ถ้ามี)</label>
                <input
                  type="text"
                  value={newProfileCustomPrompt}
                  onChange={(e) => setNewProfileCustomPrompt(e.target.value)}
                  placeholder="เช่น ชอบคุยเรื่องธรรมะ/กีฬา ถามสั้นๆ"
                  className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newProfileIncludeRoutines}
                  onChange={(e) => setNewProfileIncludeRoutines(e.target.checked)}
                  className="rounded border-slate-300 text-rose-600"
                />
                <span>ใส่กิจวัตรตั้งต้น (ทานยา/ดื่มน้ำ/ทานอาหาร) ให้โปรไฟล์นี้</span>
              </label>
              <button
                type="submit"
                disabled={profileActionBusy}
                className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{profileActionBusy ? "กำลังสร้าง..." : "สร้างและสลับใช้โปรไฟล์นี้"}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Smart Home Room Sub-Navigation inside Caregiver Views */}
      <nav
        aria-label={isEn ? "Home Studio Sections" : "ห้องย่อยผู้ดูแล"}
        className="bg-white border border-slate-200/80 rounded-3xl p-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar"
      >
        {CARE_ROOM_TABS.map((room) => {
          const active = activeTab === room.id;
          return (
            <button
              key={room.id}
              type="button"
              onClick={() => onSelectTab?.(room.id)}
              className={`min-h-[42px] px-3.5 py-2 rounded-2xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/70"
              }`}
            >
              {isEn ? room.en : room.th}
            </button>
          );
        })}
      </nav>

      {renderCareTabContent()}
    </div>
  );
}
