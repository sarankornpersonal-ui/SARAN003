import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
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
  Trash2,
} from "lucide-react";
import { MoodTrendChart } from "./MoodTrendChart";
import { ProjectEvaluationPanel } from "./ProjectEvaluationPanel";
import { CognitiveSecurityArchitecturePanel } from "./CognitiveSecurityArchitecturePanel";
import type {
  CareVaultSnapshot,
  FactCheckVerdict,
  MemoryTestForm,
  MemoryTestPhase,
  PatientProfile,
  RoutineCategory,
  SpokenLanguage,
} from "../types/assistant";

export type CareTabId = "profile" | "routines" | "logs" | "esp32" | "eval" | "architecture";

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

function buildEsp32ArduinoSnippet(host: string, sampleToken: string): string {
  const cleanHost = host || "your-app-domain.run.app";
  const tokenVal = sampleToken || "YOUR_DEVICE_TOKEN_FROM_OUNJAI_CARE";
  return `#include <WiFi.h>
#include <WebSocketsClient.h>
#include <driver/i2s.h>
#include <math.h>

// 1. ตั้งค่า Wi-Fi และเซิร์ฟเวอร์ อุ่นใจ Care (Gemini 3.8 Live Bridge)
const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASS = "YOUR_WIFI_PASSWORD";
const char* OUNJAI_HOST = "${cleanHost}";
const uint16_t OUNJAI_PORT = 443; // ใช้ 443 (wss) บน Cloud หรือ 3000 (ws) บน LAN
const char* DEVICE_TOKEN = "${tokenVal}";

// 2. ขา I2S มาตรฐาน ใช้ได้ทั้ง ESP32 (30-pin) และ ESP32-S3 (หลีกเลี่ยงขา 16/17 และขา Flash 6-11)
#define MIC_WS     4
#define MIC_SCK    5
#define MIC_SD     13
#define SPK_LRC    15
#define SPK_BCLK   18
#define SPK_DIN    21
#define ACTION_BTN 0  // ปุ่มอเนกประสงค์ (BOOT หรือต่อปุ่มกับ GND): กด 1 ครั้ง = เปิด/ปิดสนทนา, กดค้าง 3 วิ = ฉุกเฉิน + ไซเรน

WebSocketsClient webSocket;
bool liveReady = false;
bool conversationActive = false; // เริ่มโหมดรอคำสั่ง: กด 1 ครั้ง -> "เริ่มการสนทนา", กดซ้ำ -> "หยุดสนทนา"
int16_t micBuffer[512];          // 32ms @ 16kHz PCM16
int16_t sirenBuffer[512];        // บัฟเฟอร์สร้างเสียงไซเรนออก I2S

// ตัวแปรจับเวลาปุ่มกด (แยกกดสั้น 1 ครั้ง vs กดค้าง 3 วินาทีแบบ Non-blocking)
bool btnLastRaw = HIGH;
bool btnStableState = HIGH;
unsigned long btnLastDebounceAt = 0;
unsigned long btnPressedAt = 0;
bool sosTriggeredDuringHold = false;
const unsigned long BTN_DEBOUNCE_MS = 45;
const unsigned long SOS_HOLD_MS = 3000;

// ตัวแปรเสียงไซเรนฉุกเฉินผ่าน MAX98357A
unsigned long sirenActiveUntil = 0;
float sirenCarrierPhase = 0.0f;
float sirenLfoPhase = 0.0f;

void writeHardwareSirenChunk() {
  const float sampleRate = 16000.0f;
  for (int i = 0; i < 512; i++) {
    sirenLfoPhase += (2.0f * (float)M_PI * 2.4f) / sampleRate;
    if (sirenLfoPhase > 2.0f * (float)M_PI) sirenLfoPhase -= 2.0f * (float)M_PI;
    float lfo = 0.5f - 0.5f * cosf(sirenLfoPhase);
    float freq = 740.0f + lfo * 640.0f; // กวาดความถี่ 740Hz <-> 1380Hz
    sirenCarrierPhase += (2.0f * (float)M_PI * freq) / sampleRate;
    if (sirenCarrierPhase > 2.0f * (float)M_PI) sirenCarrierPhase -= 2.0f * (float)M_PI;
    sirenBuffer[i] = (int16_t)(sinf(sirenCarrierPhase) * 20000.0f);
  }
  size_t written = 0;
  i2s_write(I2S_NUM_1, sirenBuffer, sizeof(sirenBuffer), &written, portMAX_DELAY);
}

void setupI2SMic() {
  i2s_config_t cfg = {
    .mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX),
    .sample_rate = 16000,
    .bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT,
    .channel_format = I2S_CHANNEL_FMT_ONLY_LEFT,
    .communication_format = I2S_COMM_FORMAT_STAND_I2S,
    .intr_alloc_flags = ESP_INTR_FLAG_LEVEL1,
    .dma_buf_count = 4,
    .dma_buf_len = 512
  };
  i2s_pin_config_t pins = { .bck_io_num = MIC_SCK, .ws_io_num = MIC_WS, .data_out_num = -1, .data_in_num = MIC_SD };
  i2s_driver_install(I2S_NUM_0, &cfg, 0, NULL);
  i2s_set_pin(I2S_NUM_0, &pins);
}

void setupI2SSpeaker() {
  i2s_config_t cfg = {
    .mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_TX),
    .sample_rate = 16000,
    .bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT,
    .channel_format = I2S_CHANNEL_FMT_ONLY_LEFT,
    .communication_format = I2S_COMM_FORMAT_STAND_I2S,
    .intr_alloc_flags = ESP_INTR_FLAG_LEVEL1,
    .dma_buf_count = 6,
    .dma_buf_len = 512
  };
  i2s_pin_config_t pins = { .bck_io_num = SPK_BCLK, .ws_io_num = SPK_LRC, .data_out_num = SPK_DIN, .data_in_num = -1 };
  i2s_driver_install(I2S_NUM_1, &cfg, 0, NULL);
  i2s_set_pin(I2S_NUM_1, &pins);
}

void onWebSocketEvent(WStype_t type, uint8_t* payload, size_t length) {
  if (type == WStype_CONNECTED) {
    liveReady = true;
    conversationActive = false;
    // ตั้งค่าเริ่มต้นในโหมดพร้อมรอผู้สูงอายุกดปุ่มเริ่มสนทนา
    webSocket.sendTXT("{\\"type\\":\\"conversation_stop\\",\\"silent\\":true}");
  } else if (type == WStype_DISCONNECTED) {
    liveReady = false;
  } else if (type == WStype_BIN && length > 0) {
    if (millis() >= sirenActiveUntil) {
      size_t written = 0;
      i2s_write(I2S_NUM_1, payload, length, &written, portMAX_DELAY);
    }
  }
}

void handleActionButton() {
  unsigned long now = millis();
  bool raw = digitalRead(ACTION_BTN);
  if (raw != btnLastRaw) {
    btnLastDebounceAt = now;
    btnLastRaw = raw;
  }

  if ((now - btnLastDebounceAt) >= BTN_DEBOUNCE_MS && raw != btnStableState) {
    btnStableState = raw;
    if (btnStableState == LOW) {
      // เริ่มกดปุ่มลง
      btnPressedAt = now;
      sosTriggeredDuringHold = false;
    } else {
      // ปล่อยปุ่ม: ถ้ายังกดไม่ถึง 3 วินาที = กดสั้น 1 ครั้งเพื่อเปิด/ปิดการสนทนา
      if (!sosTriggeredDuringHold && (now - btnPressedAt >= BTN_DEBOUNCE_MS)) {
        conversationActive = !conversationActive;
        if (liveReady) {
          if (conversationActive) {
            // เซิร์ฟเวอร์จะส่งเสียงพูด "เริ่มการสนทนา" ออกลำโพง และเปิดรับเสียงไมค์ทันที
            webSocket.sendTXT("{\\"type\\":\\"conversation_start\\"}");
          } else {
            // เซิร์ฟเวอร์จะส่งเสียงพูด "หยุดสนทนา" ออกลำโพง และหยุดฟังไมค์ชั่วคราว
            webSocket.sendTXT("{\\"type\\":\\"conversation_stop\\"}");
          }
        }
      }
    }
  }

  // ถ้ากดค้างถึง 3 วินาที -> ทำงานเป็นปุ่มฉุกเฉิน SOS + เปิดเสียงไซเรนทันที
  if (btnStableState == LOW && !sosTriggeredDuringHold && (now - btnPressedAt >= SOS_HOLD_MS)) {
    sosTriggeredDuringHold = true;
    sirenActiveUntil = now + 7000; // ดังไซเรนผ่าน MAX98357A นาน 7 วินาทีทันที
    if (liveReady) {
      webSocket.sendTXT("{\\"type\\":\\"button_sos\\",\\"holdDurationMs\\":3000,\\"localSiren\\":true}");
    }
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(ACTION_BTN, INPUT_PULLUP);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(300);

  setupI2SMic();
  setupI2SSpeaker();

  String path = String("/ws/esp32?rate=16000&token=") + DEVICE_TOKEN;
  webSocket.beginSSL(OUNJAI_HOST, OUNJAI_PORT, path.c_str());
  webSocket.onEvent(onWebSocketEvent);
  webSocket.setReconnectInterval(3000);
}

void loop() {
  webSocket.loop();
  handleActionButton();

  if (millis() < sirenActiveUntil) {
    // ขณะเปิดเสียงไซเรนฉุกเฉิน ให้สร้างคลื่นไซเรนออกลำโพงและพักการส่งไมค์ชั่วคราว
    writeHardwareSirenChunk();
    return;
  }

  if (liveReady && conversationActive) {
    size_t bytesRead = 0;
    i2s_read(I2S_NUM_0, micBuffer, sizeof(micBuffer), &bytesRead, 20);
    if (bytesRead > 0) {
      webSocket.sendBIN((uint8_t*)micBuffer, bytesRead);
    }
  } else {
    delay(10);
  }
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
}: CaregiverVaultPanelProps) {
  const isEn = language === "en";
  // Passcode Gate State
  const [passcodeInput, setPasscodeInput] = useState("");
  const [confirmPasscodeInput, setConfirmPasscodeInput] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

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

  // ESP32 State
  const [deviceNameInput, setDeviceNameInput] = useState("ห้องนั่งเล่นคุณยาย (ESP32-S3)");
  const [creatingDevice, setCreatingDevice] = useState(false);
  const [revealedToken, setRevealedToken] = useState<{
    name: string;
    token: string;
  } | null>(null);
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
    if (vault?.profile) {
      setProfileDraft(vault.profile);
      setDeceasedText(vault.profile.deceasedLovedOnes.join(", "));
      setSensitiveTopicsText(vault.profile.sensitiveTopicsToAvoid.join(", "));
    }
  }, [vault?.profile]);

  // Automatically generate AI daily summaries when opening the history tab if any day is stale
  useEffect(() => {
    if (activeTab !== "logs" || !careToken || !vault?.dailySummaries?.length) return;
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

                  {!al.acknowledged && (
                    <button
                      type="button"
                      onClick={() => void handleAcknowledge(al.id)}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium shrink-0 cursor-pointer transition-colors"
                    >
                      รับทราบแจ้งเตือน
                    </button>
                  )}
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
  // Tab 5: ESP32-S3 + Mic + Speaker <-> Gemini 3.8 Live Integration
  // ============================================================================
  const currentHost =
    typeof window !== "undefined" ? window.location.host : "your-app.run.app";
  const arduinoCode = buildEsp32ArduinoSnippet(
    currentHost,
    revealedToken?.token || ""
  );

  const handleGenerateEsp32Token = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deviceNameInput.trim()) return;
    setCreatingDevice(true);
    try {
      const res = await onAuthFetch("/api/care/esp32/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: deviceNameInput.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        rawToken?: string;
        device?: { name: string };
      };
      if (res.ok && data.rawToken) {
        setRevealedToken({
          name: data.device?.name || deviceNameInput.trim(),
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
    <div className="space-y-6">
      {/* Architecture Flow */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-slate-900">
            การเชื่อมต่อ ESP32 + ไมโครโฟน + ลำโพง เข้ากับ Gemini 3.8 Live
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            ESP32 เชื่อมต่อผ่าน WebSocket Proxy ของเซิร์ฟเวอร์นี้ (<span className="font-mono">wss://{currentHost}/ws/esp32?rate=16000&amp;token=...</span>) เพื่อส่งเสียง PCM16 16kHz เข้า <span className="font-mono">gemini-3.8-live</span> โดย <span className="font-semibold text-slate-900">GEMINI_API_KEY จะอยู่บนเซิร์ฟเวอร์เท่านั้น ไม่หลุดไปที่ตัวบอร์ด</span>
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-200">
          <div className="space-y-1">
            <p className="text-xs font-medium text-rose-600">ขั้นตอนที่ 1 · ฮาร์ดแวร์</p>
            <p className="text-sm font-semibold text-slate-900">ESP32-S3 + INMP441 + MAX98357A</p>
            <p className="text-xs text-slate-600">
              อ่านเสียงไมค์ I2S 16kHz Mono 16-bit ส่งเป็น Binary WebSocket Frames และเล่นเสียงที่ได้รับออกลำโพง I2S 16kHz
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-medium text-rose-600">ขั้นตอนที่ 2 · Secure Bridge</p>
            <p className="text-sm font-semibold text-slate-900">Ounjai Server (/ws/esp32)</p>
            <p className="text-xs text-slate-600">
              ตรวจสอบ Device Token (SHA-256) โหลดโปรไฟล์และตารางยาจากคลังเข้ารหัส และบันทึกแชทลง Vault อัตโนมัติ
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-medium text-rose-600">ขั้นตอนที่ 3 · Gemini 3.8 Live</p>
            <p className="text-sm font-semibold text-slate-900">Bidirectional Audio + Tools</p>
            <p className="text-xs text-slate-600">
              ประมวลผลเสียงพูดแบบเรียลไทม์ ลดความถี่เสียงตอบกลับ 24kHz → 16kHz ให้บอร์ด พร้อมสั่งเตือนผู้ดูแลและเช็กอินยา
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Device Token Manager & I2S Pinout */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">
              สร้างรหัสเชื่อมต่อบอร์ด (ESP32 Device Token)
            </h2>
            <form onSubmit={handleGenerateEsp32Token} className="flex items-center gap-2">
              <input
                type="text"
                value={deviceNameInput}
                onChange={(e) => setDeviceNameInput(e.target.value)}
                placeholder="ชื่อห้องหรือบอร์ด"
                className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:border-rose-500"
              />
              <button
                type="submit"
                disabled={creatingDevice}
                className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium shrink-0 cursor-pointer disabled:opacity-50"
              >
                {creatingDevice ? "กำลังสร้าง..." : "สร้างโทเคน"}
              </button>
            </form>

            {revealedToken && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-amber-900 font-medium">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>คัดลอกโทเคนนี้ทันที (แสดงครั้งเดียวเท่านั้น): {revealedToken.name}</span>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 truncate font-mono text-xs bg-white px-2.5 py-1.5 rounded-lg border border-amber-200 text-slate-900">
                    {revealedToken.token}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopy("token", revealedToken.token)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-medium text-amber-900 inline-flex items-center gap-1 cursor-pointer shrink-0"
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
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {dev.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                        <span className="font-mono">{dev.tokenPrefix}…</span>
                        <span aria-hidden="true">·</span>
                        <span className={dev.connected ? "text-emerald-700 font-medium" : ""}>
                          {dev.connected ? "ออนไลน์" : "ออฟไลน์"}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRevokeDevice(dev.id)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-xs text-slate-600 hover:text-red-700 cursor-pointer shrink-0"
                    >
                      เพิกถอน
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* I2S Pinout Table */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              ตารางต่อสาย I2S (ใช้ได้ทั้ง ESP32 30-pin และ ESP32-S3)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 font-medium">อุปกรณ์</th>
                    <th className="py-2 font-medium">ขาโมดูล</th>
                    <th className="py-2 font-medium text-right">GPIO ESP32 / S3</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono text-slate-700">
                  <tr>
                    <td className="py-2 font-sans">ไมค์ INMP441</td>
                    <td className="py-2">WS / SCK / SD</td>
                    <td className="py-2 text-right tabular-nums">4 / 5 / 13</td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans">แอมป์ MAX98357A</td>
                    <td className="py-2">LRC / BCLK / DIN</td>
                    <td className="py-2 text-right tabular-nums">15 / 18 / 21</td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans">MAX98357A (เสียง/ช่อง)</td>
                    <td className="py-2">SD / GAIN</td>
                    <td className="py-2 text-right font-sans">SD → 3.3V · GAIN ปล่อยลอย</td>
                  </tr>
                  <tr>
                    <td className="py-2 font-sans">ปุ่มเปิด-ปิด / ฉุกเฉิน (กด 1 ครั้ง · ค้าง 3 วิ)</td>
                    <td className="py-2">Button → GND</td>
                    <td className="py-2 text-right tabular-nums">GPIO 0 (BOOT)</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              หลีกเลี่ยงขา 16, 17 (ไม่มีบนบอร์ด 30-pin / ชน PSRAM) และขา 6–11 (Flash) แล้ว กดสั้น 1 ครั้งเพื่อสลับ &quot;เริ่มการสนทนา / หยุดสนทนา&quot; และกดค้าง 3 วินาทีเพื่อส่ง SOS + เสียงไซเรน
            </p>
          </section>

          {/* Interactive Multifunction ESP32 Button Simulator */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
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
                className={`w-full py-3.5 px-4 rounded-xl text-sm font-semibold transition-colors cursor-pointer select-none flex items-center justify-center gap-2 ${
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
                  className="py-2 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer disabled:opacity-50"
                >
                  {simConversationActive ? 'ทดสอบพูด "หยุดสนทนา"' : 'ทดสอบพูด "เริ่มการสนทนา"'}
                </button>
                <button
                  type="button"
                  disabled={simBusy}
                  onClick={() => void triggerSimulatedButtonAction("sos")}
                  className="py-2 px-3 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-medium text-red-700 cursor-pointer disabled:opacity-50"
                >
                  ทดสอบไซเรน SOS (3 วิ)
                </button>
              </div>

              {simStatusMsg && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  {simStatusMsg}
                </p>
              )}
            </div>
          </section>
        </div>

        {/* Arduino Firmware Snippet */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                โค้ด Arduino C++ สำหรับ ESP32 / ESP32-S3 (ปุ่มเริ่ม-หยุด + กดค้าง 3 วิ ไซเรน SOS)
              </h2>
              <p className="text-xs text-slate-500">
                กดปุ่ม 1 ครั้งพูดเริ่ม/หยุดสนทนา · กดค้าง 3 วินาทีเปิดเสียงไซเรนผ่าน MAX98357A และแจ้งเตือนผู้ดูแล
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy("sketch", arduinoCode)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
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
}
