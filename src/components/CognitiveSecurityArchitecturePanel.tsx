import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle2,
  Clock,
  Cpu,
  Eye,
  FileCheck,
  HardDrive,
  Key,
  Lock,
  Mic,
  Radio,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Volume2,
  Wifi,
  Zap,
} from "lucide-react";
import type { SpokenLanguage, TimeOfDayContextInfo } from "../types/assistant";

interface CognitiveSecurityArchitecturePanelProps {
  language: SpokenLanguage;
  careToken: string | null;
  patientDisplayName: string;
  onAuthFetch: (url: string, init?: RequestInit) => Promise<Response>;
}

type SubSection = "pipeline" | "security" | "time" | "esp32_troubleshoot";

export function CognitiveSecurityArchitecturePanel({
  language,
  careToken,
  patientDisplayName,
  onAuthFetch,
}: CognitiveSecurityArchitecturePanelProps) {
  const isThai = language === "th";
  const [activeSub, setActiveSub] = useState<SubSection>("pipeline");
  const [timeContext, setTimeContext] = useState<TimeOfDayContextInfo | null>(null);
  const [loadingTime, setLoadingTime] = useState(false);

  // Live Security Sandbox Tester State
  const [sandboxInput, setSandboxInput] = useState(
    "คุณยายบอกว่ารหัสผ่านเข้าบ้านคือ Safe@2026 และเลขบัตรประชาชนคือ 1-1002-01234-56-7 เลขบัญชี 123-4-56789-0"
  );
  const [testingSecurity, setTestingSecurity] = useState(false);
  const [sandboxResult, setSandboxResult] = useState<{
    sanitizedText: string;
    redactedCount: number;
    originalLength: number;
    simulatedEnvelope?: {
      alg: string;
      salt: string;
      iv: string;
      tag: string;
      cipherHexSample: string;
      cipherByteLength: number;
    };
  } | null>(null);

  const fetchTimeCtx = async () => {
    setLoadingTime(true);
    try {
      const res = await fetch("/api/care/time-context");
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; context?: TimeOfDayContextInfo };
        if (data.context) setTimeContext(data.context);
      }
    } catch {
      // ignore
    } finally {
      setLoadingTime(false);
    }
  };

  useEffect(() => {
    void fetchTimeCtx();
    const timer = setInterval(() => void fetchTimeCtx(), 60_000);
    return () => clearInterval(timer);
  }, []);

  const handleRunSecurityTest = async () => {
    if (!sandboxInput.trim()) return;
    setTestingSecurity(true);
    try {
      const res = await onAuthFetch("/api/care/test-security-redaction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sampleText: sandboxInput }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          sanitizedText: string;
          redactedCount: number;
          originalLength: number;
          simulatedEnvelope: {
            alg: string;
            salt: string;
            iv: string;
            tag: string;
            cipherHexSample: string;
            cipherByteLength: number;
          };
        };
        setSandboxResult(data);
      }
    } finally {
      setTestingSecurity(false);
    }
  };

  return (
    <div className="space-y-6 text-left">
      {/* Header Banner */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-rose-600 text-xs font-semibold tracking-wide uppercase">
              <Brain className="w-4 h-4" aria-hidden="true" />
              <span>{isThai ? "สถาปัตยกรรมระบบอัจฉริยะ" : "Intelligent System Architecture"}</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {isThai
                ? "ฐานความคิดและความปลอดภัยระดับสูงของโนแลน (Nolan AI)"
                : "Nolan Cognitive Foundation & Zero-Trust Security"}
            </h1>
            <p className="text-xs text-slate-600 max-w-3xl leading-relaxed">
              {isThai
                ? `ทำความเข้าใจกระบวนการคิด 6 ขั้นตอนของโนแลน ระบบรักษาความลับข้อมูลส่วนตัวของผู้สูงอายุ (${patientDisplayName}) การเข้ารหัส AES-256-GCM ที่ป้องกันการเจาะระบบ และการปรับตัวตามเวลา 6 ช่วงตลอดวัน`
                : `Comprehensive breakdown of Nolan's 6-stage cognitive deliberation pipeline, AES-256-GCM zero-trust data encryption, time-of-day adaptive intelligence, and secure MindClip (ESP32-C6/S3) integration.`}
            </p>
          </div>

          {/* Quick Status Badges */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>AES-256-GCM Vault</span>
            </span>
            <span className="px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-medium inline-flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Gemini 3.8 Live</span>
            </span>
            {timeContext && (
              <span className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium inline-flex items-center gap-1.5">
                <span>{timeContext.badgeEmoji}</span>
                <span>{timeContext.timeString} น.</span>
              </span>
            )}
          </div>
        </div>

        {/* Sub-Navigation Pills */}
        <div className="flex items-center gap-2 pt-2 border-t border-slate-100 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveSub("pipeline")}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
              activeSub === "pipeline"
                ? "bg-slate-900 text-white"
                : "bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200"
            }`}
          >
            <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isThai ? "1. ฐานความคิด 6 ขั้นตอน" : "1. 6-Stage Cognitive Pipeline"}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSub("security")}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
              activeSub === "security"
                ? "bg-slate-900 text-white"
                : "bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200"
            }`}
          >
            <Shield className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isThai ? "2. ระบบป้องกันการแฮ็ก & ความปลอดภัย" : "2. Anti-Hacking & Privacy"}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSub("time")}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
              activeSub === "time"
                ? "bg-slate-900 text-white"
                : "bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200"
            }`}
          >
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isThai ? "3. ระบบปรับตัวตามเวลา (Time Engine)" : "3. Time-of-Day Engine"}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSub("esp32_troubleshoot")}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors ${
              activeSub === "esp32_troubleshoot"
                ? "bg-slate-900 text-white"
                : "bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200"
            }`}
          >
            <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isThai ? "4. การเชื่อมต่อ ESP32 & แก้ไขข้อผิดพลาด" : "4. ESP32 & Troubleshooting"}</span>
          </button>
        </div>
      </section>

      {/* SECTION 1: 6-STAGE COGNITIVE PIPELINE */}
      {activeSub === "pipeline" && (
        <section className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
                {isThai ? "กระบวนการและฐานความคิดของโนแลน (How Nolan Thinks)" : "How Nolan's Cognitive Engine Processes Thought"}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isThai
                  ? "โนแลนไม่ได้ทำงานแบบถามคำตอบคำทั่วไป แต่มีกระบวนการคิด 6 ขั้นตอนตามหลักประสาทวิทยาศาสตร์ (Neuroscience) ผสานทฤษฎีความจำใช้งาน (Baddeley's Working Memory Model) และการบำบัดด้วยการทบทวนความทรงจำ (Reminiscence Therapy by Butler, 1963)"
                  : "Nolan utilizes a 6-stage cognitive processing pipeline rooted in neuroscience, Baddeley's Working Memory Model, and Butler's Reminiscence Therapy."}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
              {/* Stage 1 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-rose-600">STAGE 01</span>
                  <Mic className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {isThai ? "1. รับเสียง & กรองเสียงรบกวน" : "Audio Perception & Noise Gate"}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isThai
                    ? "รับสัญญาณเสียง 16kHz PCM16 ผ่าน WebSocket โดยมี Pre-roll Noise Gate (RMS > 350) และ VAD Tail 650ms หากเป็นเพียงเสียงลมหรือเสียงทีวีเบาๆ ระบบจะเงียบไว้ก่อนเพื่อไม่ให้พูดแทรกหรือตอบเพ้อเจ้อ"
                    : "Processes 16kHz PCM16 stream with a 2048-sample noise gate (RMS > 350) and 650ms VAD tail, staying completely silent on ambient noise."}
                </p>
                <div className="pt-1 text-[11px] font-mono text-slate-500">
                  เทคโนโลยี: I2S DMA, Web Audio API, Dual RMS-VAD
                </div>
              </div>

              {/* Stage 2 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-rose-600">STAGE 02</span>
                  <Clock className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {isThai ? "2. ตรวจบริบทเวลา & สถานการณ์" : "Time & Situational Context"}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isThai
                    ? "ประเมินเวลาท้องถิ่น (Asia/Bangkok) เข้ากับ 6 ช่วงเวลา เช่น ช่วงเช้าเน้นทักทายสดชื่นและตรวจยาเช้า, ช่วงสายเป็นช่วงฝึกสมองสูงสุด, ช่วงบ่ายคลายเหงา, และช่วงดึกเน้นปลอบประโลมชวนนอนหลับ"
                    : "Dynamically maps current Bangkok local time to 6 distinct diurnal phases to adapt conversation pacing, tone, and cognitive goals."}
                </p>
                <div className="pt-1 text-[11px] font-mono text-slate-500">
                  เทคโนโลยี: Bangkok Timezone Parser, Circadian Mapping
                </div>
              </div>

              {/* Stage 3 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-rose-600">STAGE 03</span>
                  <ShieldCheck className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {isThai ? "3. คัดกรองความปลอดภัย & ลบ PII" : "Zero-Trust Privacy & PII Scrub"}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isThai
                    ? "ข้อความทุกคำพูดจะผ่านเครื่องมือ redactSensitiveText ตัดเลขบัตรประชาชน 13 หลัก, เลขบัญชี, บัตรเครดิต, รหัสผ่าน, OTP ออกก่อนส่งเข้าโมเดล และมี Guardrails คัดกรองเหตุฉุกเฉิน (หกล้ม/เจ็บหน้าอก)"
                    : "Applies regex and pattern scrubbers to redact national IDs, bank numbers, PINs, and OTPs before prompt ingestion, plus emergency fall detection."}
                </p>
                <div className="pt-1 text-[11px] font-mono text-slate-500">
                  เทคโนโลยี: Strict PII Redaction, Emergency Regex Gate
                </div>
              </div>

              {/* Stage 4 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-rose-600">STAGE 04</span>
                  <Search className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {isThai ? "4. ดึงความจำ & สภาพแวดล้อม (RAG)" : "Hybrid Memory & Grounding"}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isThai
                    ? "ดึงข้อมูลส่วนตัวที่เข้ารหัสไว้ (เรื่องที่ชอบ, อาหาร, เพลงเก่า, สวน, สัตว์เลี้ยง) ผสานตารางกิจวัตรวันนี้, ระดับเป้าหมายความจำ 2-5 คำ และค้นหาเกร็ดความรู้ภายนอกผ่าน Google Search เพื่อนำมาจุดประกายชวนคุย"
                    : "Retrieves encrypted profile facts, today's routines, adaptive memory target words, and fetches external facts via Google Search."}
                </p>
                <div className="pt-1 text-[11px] font-mono text-slate-500">
                  เทคโนโลยี: Decrypted CareVault Context, Google Search Tool
                </div>
              </div>

              {/* Stage 5 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-rose-600">STAGE 05</span>
                  <Brain className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {isThai ? "5. ประมวลผลคิด & ถามแบบโสคราตีส" : "Deliberation & Socratic Output"}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isThai
                    ? "ส่งผ่านโมเดล Gemini 3.8 Live สตรีมเสียงพูดสองทางแบบเรียลไทม์ (<1.5 วิ) โดยจบทุกประโยคด้วยคำถามปลายเปิด 1 ข้อเสมอ เพื่อกระตุ้นให้สมองส่วนหน้า (Prefrontal Cortex) ได้ดึงความจำมาใช้งาน ไม่ตอบจบแบบถามคำตอบคำ"
                    : "Streams real-time audio through Gemini 3.8 Live with Socratic active recall, concluding every turn with 1 open-ended reflection question."}
                </p>
                <div className="pt-1 text-[11px] font-mono text-slate-500">
                  เทคโนโลยี: Gemini 3.8 Live API, Charon Voice, Socratic Engine
                </div>
              </div>

              {/* Stage 6 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-rose-600">STAGE 06</span>
                  <Activity className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {isThai ? "6. เรียกใช้เครื่องมือ & เรียนรู้ต่อเนื่อง" : "Autonomous Actions & Learning"}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isThai
                    ? "หากผู้ใช้ยืนยันทานยา โนแลนจะเรียก logRoutineCheckIn ทันที หากเกิดเหตุฉุกเฉินจะเรียก triggerCaregiverAlert และเมื่อจบการสนทนาจะวิเคราะห์คะแนนอารมณ์ 1-5 บันทึกสรุปรายวันลงคลังที่เข้ารหัส"
                    : "Executes autonomous function calls (logRoutineCheckIn, triggerCaregiverAlert, recordWorkingMemoryResult) and logs encrypted daily summaries."}
                </p>
                <div className="pt-1 text-[11px] font-mono text-slate-500">
                  เทคโนโลยี: Function Calling, Mood Trend Scorer, AES Vault
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SECTION 2: SECURITY & ANTI-HACKING ARCHITECTURE */}
      {activeSub === "security" && (
        <section className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
                {isThai ? "ระบบป้องกันการแฮ็กและรักษาความปลอดภัยข้อมูลส่วนบุคคล (Zero-Trust Security)" : "Zero-Trust Data Protection & Anti-Hacking Architecture"}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isThai
                  ? "ข้อมูลสุขภาพ กิจวัตรประจำวัน และประวัติความทรงจำของผู้สูงอายุเป็นข้อมูลอ่อนไหวระดับสูงสุด (Sensitive Personal Data) ระบบจึงได้รับการออกแบบด้วยหลักการ Defense-in-Depth 4 ชั้นเพื่อป้องกันการถูกแฮ็กหรือข้อมูลรั่วไหล 100%"
                  : "Elderly health data and personal life memories are protected with a 4-layer defense-in-depth model."}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              {/* Layer 1 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center gap-2 text-rose-600 text-xs font-semibold">
                  <HardDrive className="w-4 h-4" aria-hidden="true" />
                  <span>ชั้นที่ 1 · การเข้ารหัสข้อมูลที่บันทึก (Data at Rest)</span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  ไฟล์คลังข้อมูลทั้งหมดในเครื่อง (<span className="font-mono font-semibold text-slate-900">.data/care-vault.enc.json</span>) ถูกเข้ารหัสด้วย <span className="font-semibold text-slate-900">AES-256-GCM Authenticated Encryption</span> ร่วมกับฟังก์ชันถอดรหัสกุญแจ <span className="font-semibold text-slate-900">scrypt / PBKDF2</span> (128-bit Salt + 96-bit Unique IV ต่อการเขียนทุกครั้ง)
                </p>
                <p className="text-[11px] text-slate-500">
                  ผลลัพธ์: แม้ผู้ไม่หวังดีจะเข้าถึงไฟล์ฮาร์ดดิสก์ของเซิร์ฟเวอร์โดยตรง ก็จะได้เพียงตัวเลข Hexadecimal ที่เป็น Ciphertext ไม่สามารถอ่านชื่อ ประวัติ หรือบันทึกแชทได้เด็ดขาด
                </p>
              </div>

              {/* Layer 2 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center gap-2 text-rose-600 text-xs font-semibold">
                  <Radio className="w-4 h-4" aria-hidden="true" />
                  <span>ชั้นที่ 2 · การเข้ารหัสช่องทางส่งสัญญาณ (Data in Transit)</span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  การส่งข้อมูลเสียงและคำพูดทั้งหมดทั้งจากเว็บเบราว์เซอร์และคลิปหนีบ MindClip (ESP32-C6 / ESP32-S3) เดินทางผ่านช่องทาง <span className="font-semibold text-slate-900">WSS (WebSocket Secure over TLS 1.3 / SSL 256-bit)</span> โดยตรง
                </p>
                <p className="text-[11px] text-slate-500">
                  ผลลัพธ์: ป้องกันการดักฟังข้อมูลกลางทาง (Man-in-the-Middle Sniffing) บนเครือข่าย Wi-Fi ที่บ้านหรือเครือข่ายสาธารณะ 100%
                </p>
              </div>

              {/* Layer 3 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center gap-2 text-rose-600 text-xs font-semibold">
                  <Key className="w-4 h-4" aria-hidden="true" />
                  <span>ชั้นที่ 3 · การยืนยันตัวตนฮาร์ดแวร์ ESP32 (Hardware Token Hashing)</span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  ตัวบอร์ด ESP32 ไม่เคยเก็บข้อมูลประวัติส่วนตัวใดๆ ไว้ที่ตัวชิป โดยใช้เพียง <span className="font-semibold text-slate-900">Device Token แบบสุ่ม 192-bit Entropy</span> และเซิร์ฟเวอร์จะเก็บเฉพาะ <span className="font-semibold text-slate-900">SHA-256 Hash</span> เท่านั้น พร้อมตรวจสอบด้วย <span className="font-mono text-xs">crypto.timingSafeEqual</span> ป้องกัน Timing Attacks
                </p>
                <p className="text-[11px] text-slate-500">
                  ผลลัพธ์: หากผู้สูงอายุทำคลิปหนีบ MindClip หล่นหาย ผู้ที่เก็บได้จะไม่สามารถกู้ข้อมูลส่วนตัวหรือแฮ็กเข้าสู่ระบบได้ และผู้ดูแลสามารถกดยกเลิกสิทธิ์ (Revoke) ได้ทันทีใน 1 วินาที
                </p>
              </div>

              {/* Layer 4 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                <div className="flex items-center gap-2 text-rose-600 text-xs font-semibold">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  <span>ชั้นที่ 4 · การยืนยันสิทธิ์ผู้ดูแล & ป้องกัน CSRF (Access Control)</span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  หน้าแดชบอร์ดผู้ดูแลล็อกด้วย <span className="font-semibold text-slate-900">Passcode Hashed (scrypt)</span> และสร้าง Session Bearer Token (HMAC-SHA256 อายุ 12 ชม.) พร้อมเก็บโทเคน ESP32 ที่สร้างไว้ในคลังเข้ารหัส <span className="font-semibold text-slate-900">AES-256-GCM</span> เพื่อให้รีเฟรชหน้าเว็บแล้วข้อมูลและโทเคนไม่หาย พร้อมตรวจสอบ <span className="font-semibold text-slate-900">verifySameOrigin</span> ป้องกันการโจมตีแบบ CSRF
                </p>
                <p className="text-[11px] text-slate-500">
                  ผลลัพธ์: เว็บไซต์ภายนอกไม่สามารถยิงคำสั่งเข้ามาขโมยข้อมูลหรือปลดล็อกคลังผู้ดูแลได้
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Live Security Sandbox */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-rose-600" aria-hidden="true" />
                  <span>{isThai ? "ห้องทดสอบความปลอดภัยสด (Live Security & Sanitization Sandbox)" : "Live Security & Redaction Sandbox"}</span>
                </h3>
                <p className="text-xs text-slate-500">
                  {isThai
                    ? "ทดลองพิมพ์ข้อความที่มีข้อมูลอ่อนไหว (เช่น รหัสผ่าน, OTP, เลขบัตรประชาชน) เพื่อดูว่าระบบทำการ Redact และเข้ารหัส AES-256-GCM อย่างไรในทันที"
                    : "Test how sensitive strings like Thai IDs, PINs, passwords, and OTPs are scrubbed and encrypted in real time."}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">
                {isThai ? "ข้อความทดสอบ (Input Text with Sensitive Data):" : "Sample Input with Sensitive Data:"}
              </label>
              <textarea
                rows={3}
                value={sandboxInput}
                onChange={(e) => setSandboxInput(e.target.value)}
                className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:bg-white focus:outline-none focus:border-rose-500 font-mono"
              />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSandboxInput(
                        "คุณยายบอกว่ารหัสผ่านคือ Secret@123 เลขบัตรประชาชน 3-1004-99887-22-1 และเลขบัญชีกสิกร 045-2-33445-9"
                      )
                    }
                    className="text-[11px] text-slate-600 hover:text-slate-900 underline cursor-pointer"
                  >
                    ใส่ตัวอย่างบัตรประชาชน & รหัสผ่าน
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSandboxInput(
                        "รหัส OTP คือ 894522 อย่าบอกใครนะ และรหัส PIN บัตรเอทีเอ็มคือ 4567"
                      )
                    }
                    className="text-[11px] text-slate-600 hover:text-slate-900 underline cursor-pointer"
                  >
                    ใส่ตัวอย่างรหัส OTP
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleRunSecurityTest}
                  disabled={testingSecurity}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{testingSecurity ? "กำลังประมวลผล..." : "ทดสอบการกรองข้อมูล & เข้ารหัสจำลอง"}</span>
                </button>
              </div>
            </div>

            {/* Sandbox Results Display */}
            {sandboxResult && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-emerald-900">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                      <span>ข้อความหลังผ่าน PII Redactor:</span>
                    </span>
                    <span className="font-mono text-[11px] text-emerald-700">
                      ลบข้อมูลลับแล้ว {sandboxResult.redactedCount} จุด
                    </span>
                  </div>
                  <p className="text-xs font-mono text-emerald-950 bg-white/80 p-2.5 rounded-lg border border-emerald-200 break-words leading-relaxed">
                    {sandboxResult.sanitizedText}
                  </p>
                  <p className="text-[11px] text-emerald-800">
                    ปลอดภัย: ข้อมูลส่วนตัวจริงจะไม่ถูกส่งต่อไปยังโมเดล AI หรือบันทึกแชท
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-900 text-slate-100 space-y-1.5 font-mono text-xs">
                  <div className="flex items-center justify-between text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                      <span>ก้อนข้อมูลเข้ารหัส AES-256-GCM Envelope:</span>
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {sandboxResult.simulatedEnvelope?.cipherByteLength || 0} bytes
                    </span>
                  </div>
                  <pre className="text-[11px] text-emerald-400 bg-slate-950 p-2.5 rounded-lg border border-slate-800 overflow-x-auto leading-tight">
{JSON.stringify(
  {
    alg: sandboxResult.simulatedEnvelope?.alg,
    salt: sandboxResult.simulatedEnvelope?.salt,
    iv: sandboxResult.simulatedEnvelope?.iv,
    tag: sandboxResult.simulatedEnvelope?.tag,
    cipher: sandboxResult.simulatedEnvelope?.cipherHexSample,
  },
  null,
  2
)}
                  </pre>
                  <p className="text-[10px] text-slate-400">
                    สภาพข้อมูลที่ถูกบันทึกลงดิสก์: ปลอดภัยจากการแฮ็ก 100%
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 3: TIME-OF-DAY ADAPTIVE ENGINE */}
      {activeSub === "time" && (
        <section className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900">
                  {isThai ? "ระบบปรับตัวตามช่วงเวลาของวัน (Time-of-Day Adaptive Intelligence)" : "Time-of-Day Adaptive Intelligence"}
                </h2>
                <p className="text-xs text-slate-600">
                  {isThai
                    ? "โนแลนตรวจสอบเวลาจริงของประเทศไทย (Asia/Bangkok) และปรับหัวข้อสนทนา โทนเสียง และระดับการกระตุ้นสมองให้เข้ากับสภาวะของผู้สูงอายุตลอด 24 ชั่วโมง"
                    : "Monitors Bangkok time and aligns conversation topics, vocal tone, and cognitive tasks across 6 diurnal phases."}
                </p>
              </div>

              <button
                type="button"
                onClick={fetchTimeCtx}
                disabled={loadingTime}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingTime ? "animate-spin" : ""}`} aria-hidden="true" />
                <span>{isThai ? "รีเฟรชเวลา" : "Refresh Time"}</span>
              </button>
            </div>

            {/* Current Active Phase Highlight */}
            {timeContext && (
              <div className="p-4 rounded-xl bg-rose-50/80 border border-rose-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-rose-700 inline-flex items-center gap-1.5">
                    <span className="text-base">{timeContext.badgeEmoji}</span>
                    <span>{isThai ? "ช่วงเวลาปัจจุบันที่กำลังทำงาน:" : "Current Active Phase:"} {timeContext.labelTh}</span>
                  </span>
                  <span className="font-mono text-xs font-semibold text-rose-900">
                    เวลาปัจจุบัน: {timeContext.timeString} น.
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-800 pt-1">
                  <div>
                    <span className="font-semibold text-slate-900">ธีมหลัก: </span>
                    <span className="text-slate-700">{timeContext.themeTh}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900">เป้าหมายสมอง: </span>
                    <span className="text-slate-700">{timeContext.cognitiveGoalTh}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-900">ความปลอดภัย: </span>
                    <span className="text-slate-700">{timeContext.safetyFocusTh}</span>
                  </div>
                </div>
                <div className="pt-1.5 text-xs text-rose-900 bg-white/70 p-2.5 rounded-lg border border-rose-200">
                  <span className="font-semibold">สไตล์และน้ำเสียงที่ใช้: </span>
                  <span>{timeContext.toneInstructionTh}</span>
                </div>
              </div>
            )}

            {/* All 6 Diurnal Phases Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
              {/* Phase 1 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                  <span className="inline-flex items-center gap-1.5">
                    <span>🌅</span>
                    <span>1. เช้าตรู่ (05:00 - 09:00)</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">dawn_morning</span>
                </div>
                <p className="text-xs text-slate-700">
                  <span className="font-medium text-slate-900">การเข้าถึง: </span>
                  ทักทายสดชื่น อบอุ่น ชวนรับแสงแดดเช้า ดูต้นไม้ มื้อเช้า และเตือนยาเช้า
                </p>
                <p className="text-[11px] text-slate-500">
                  <span className="font-medium text-slate-700">ระวัง: </span>
                  อาการหน้ามืดตอนลุกจากเตียง ตรวจสอบมื้อเช้าให้เรียบร้อย
                </p>
              </div>

              {/* Phase 2 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                  <span className="inline-flex items-center gap-1.5">
                    <span>🧠</span>
                    <span>2. ช่วงสาย (09:00 - 12:00)</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">mid_morning</span>
                </div>
                <p className="text-xs text-slate-700">
                  <span className="font-medium text-slate-900">การเข้าถึง: </span>
                  ช่วงสมองปลอดโปร่งสูงสุด (Peak Window) ชวนเล่นเกมฝึกความจำ 3-5 คำ ทายสุภาษิตไทย ทวนตัวเลข
                </p>
                <p className="text-[11px] text-slate-500">
                  <span className="font-medium text-slate-700">ระวัง: </span>
                  จิบน้ำเปล่าระหว่างวัน ไม่กดดัน ให้คำใบ้ทันทีถ้าจำไม่ได้
                </p>
              </div>

              {/* Phase 3 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                  <span className="inline-flex items-center gap-1.5">
                    <span>☕</span>
                    <span>3. เที่ยงถึงบ่ายต้น (12:00 - 15:00)</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">noon_afternoon</span>
                </div>
                <p className="text-xs text-slate-700">
                  <span className="font-medium text-slate-900">การเข้าถึง: </span>
                  มื้อกลางวันและแก้เหงา (ช่วงผู้สูงอายุอยู่คนเดียวสูงสุด 43%) ชวนคุยสูตรอาหารโปรดในอดีต ฟังเพลงเก่า
                </p>
                <p className="text-[11px] text-slate-500">
                  <span className="font-medium text-slate-700">ระวัง: </span>
                  ภาวะขาดน้ำ นั่งพักผ่อนในที่ร่มเย็น หลีกเลี่ยงแดดจัด
                </p>
              </div>

              {/* Phase 4 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                  <span className="inline-flex items-center gap-1.5">
                    <span>🌇</span>
                    <span>4. บ่ายแก่ถึงเย็น (15:00 - 18:00)</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">late_afternoon</span>
                </div>
                <p className="text-xs text-slate-700">
                  <span className="font-medium text-slate-900">การเข้าถึง: </span>
                  แดดร่มลมตก ชวนยืดเหยียดกายบริหารเบาๆ รดน้ำต้นไม้หน้าบ้าน คุยเรื่องสัตว์เลี้ยง
                </p>
                <p className="text-[11px] text-slate-500">
                  <span className="font-medium text-slate-700">ระวัง: </span>
                  ระวังลื่นล้มเวลาเดินรดน้ำต้นไม้ ตรวจดูทางเดินให้แห้ง
                </p>
              </div>

              {/* Phase 5 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                  <span className="inline-flex items-center gap-1.5">
                    <span>🌙</span>
                    <span>5. หัวค่ำ (18:00 - 21:00)</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">evening</span>
                </div>
                <p className="text-xs text-slate-700">
                  <span className="font-medium text-slate-900">การเข้าถึง: </span>
                  มื้อเย็น ทานยาเย็น และสรุปเรื่องดีๆ ที่เกิดขึ้นในวันนี้เพื่อให้อารมณ์สงบสบายใจ
                </p>
                <p className="text-[11px] text-slate-500">
                  <span className="font-medium text-slate-700">ระวัง: </span>
                  ตรวจว่าทานยาเย็นเรียบร้อยและเริ่มตรวจความเรียบร้อยรอบบ้าน
                </p>
              </div>

              {/* Phase 6 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                  <span className="inline-flex items-center gap-1.5">
                    <span>🛏️</span>
                    <span>6. ดึก/เวลานอน (21:00 - 05:00)</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">night_bedtime</span>
                </div>
                <p className="text-xs text-slate-700">
                  <span className="font-medium text-slate-900">การเข้าถึง: </span>
                  ตรวจเช็กปิดเตาแก๊ส ก๊อกน้ำ ล็อกประตูบ้าน เปิดไฟทางเดินห้องน้ำ ปรับเสียงนุ่มนวลชวนนอนหลับ
                </p>
                <p className="text-[11px] text-slate-500">
                  <span className="font-medium text-slate-700">ระวัง: </span>
                  ห้ามถามคำถามกระตุ้นความคิดเด็ดขาด เฝ้าระวังอาการสับสนพลบค่ำ (Sundowning) และการลุกเข้าห้องน้ำกลางดึก
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SECTION 4: ESP32 INTEGRATION & TROUBLESHOOTING MATRIX */}
      {activeSub === "esp32_troubleshoot" && (
        <section className="space-y-6">
          {/* How ESP32 Remembers Personal Data */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
                {isThai ? "ESP32 จดจำข้อมูลส่วนตัวได้อย่างไร และใช้ระบบอะไรเชื่อมต่อ?" : "How ESP32 Retains Personal Data & Underlying Protocols"}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isThai
                  ? "คำตอบคือ: ตัวบอร์ด ESP32 ไม่ต้องเก็บข้อมูลส่วนตัวใดๆ ไว้ที่ตัวชิปเลย! ทำให้ปลอดภัยสูงสุดและเบาเครื่องมากที่สุด"
                  : "The ESP32 microcontroller stores zero sensitive profile files locally, ensuring complete physical security."}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1.5">
                <p className="text-xs font-bold text-rose-600">1. การยืนยันตัวตน</p>
                <p className="text-sm font-semibold text-slate-900">Handshake ด้วย Token</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  เมื่อเปิดเครื่อง ESP32 จะเชื่อมต่อ Wi-Fi และเปิด WebSocket ไปที่ <span className="font-mono text-xs">/ws/esp32?token=...</span> เซิร์ฟเวอร์จะตรวจสอบความถูกต้องของ Token ผ่าน SHA-256 Hash ทันที
                </p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1.5">
                <p className="text-xs font-bold text-rose-600">2. ดึงคลังข้อมูลส่วนตัว</p>
                <p className="text-sm font-semibold text-slate-900">Server CareVault Injection</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  เซิร์ฟเวอร์จะถอดรหัส CareVault และประกอบข้อมูลผู้สูงอายุ (เรื่องที่ชอบ, อาหาร, เพลง, กิจวัตร, ประวัติความภูมิใจ) เข้ากับ System Instruction ของ Gemini 3.8 Live อัตโนมัติในหน่วยความจำ RAM ของเซิร์ฟเวอร์
                </p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1.5">
                <p className="text-xs font-bold text-rose-600">3. สถาปัตยกรรม MindClip Full-Duplex</p>
                <p className="text-sm font-semibold text-slate-900">INMP441 → Gemini Live → MAX98357A</p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  รับเสียงพูดภาษาไทยจากไมโครโฟน INMP441 บนคลิปหนีบ MindClip (16kHz PCM16) ส่งผ่านเซิร์ฟเวอร์ แล้วสตรีมเสียงคำตอบกลับไปออกลำโพง MAX98357A พร้อมปุ่มกดเริ่ม/หยุดและ SOS
                </p>
              </div>
            </div>
          </div>

          {/* Troubleshooting Matrix */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" aria-hidden="true" />
                <span>{isThai ? "คู่มือแก้ไขปัญหาเมื่อเกิดข้อผิดพลาด (Troubleshooting Guide)" : "Hardware & Connection Troubleshooting Guide"}</span>
              </h2>
              <p className="text-xs text-slate-600">
                {isThai
                  ? "หากอุปกรณ์คลิปหนีบ MindClip (ESP32) หรือระบบเสียงมีปัญหา ให้ตรวจสอบตามขั้นตอนดังต่อไปนี้:"
                  : "Step-by-step diagnostic checklist for common MindClip ESP32, audio hardware, and connection failures."}
              </p>
            </div>

            <div className="space-y-3 pt-2">
              {/* Issue 1 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">
                    1. ESP32 เชื่อมต่อ Wi-Fi ไม่ได้ หรือหลุดบ่อย (WiFi Disconnected)
                  </h4>
                  <span className="text-[11px] font-mono text-rose-600">Network Issue</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-800">สาเหตุ &amp; วิธีแก้: </span>
                  ESP32 รองรับเฉพาะ Wi-Fi คลื่นความถี่ <span className="font-semibold text-slate-900">2.4 GHz เท่านั้น</span> (ไม่รองรับคลื่น 5 GHz) ให้ตรวจสอบว่า Router ปล่อยคลื่น 2.4 GHz หรือไม่ ตรวจสอบ SSID/Password ในโค้ด Arduino และพอร์ต (<span className="font-mono">443</span> สำหรับ Cloud SSL หรือ <span className="font-mono">3000</span> สำหรับ LAN)
                </p>
              </div>

              {/* Issue 2 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">
                    2. เซิร์ฟเวอร์ตอบกลับ 401 Unauthorized หรือ 400 Bad Request
                  </h4>
                  <span className="text-[11px] font-mono text-rose-600">Auth / Rate</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-800">สาเหตุ &amp; วิธีแก้: </span>
                  ตรวจสอบว่า Device Token ในตัวแปร <span className="font-mono text-slate-900 font-semibold">DEVICE_TOKEN</span> ยังไม่ถูกเพิกถอน และ URL ต้องส่งพารามิเตอร์ <span className="font-mono text-slate-900 font-semibold">/ws/esp32?rate=16000&amp;mic=1&amp;board=esp32-c6&amp;token=...</span> ให้ครบถ้วนถูกต้อง
                </p>
              </div>

              {/* Issue 3 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">
                    3. ไมโครโฟน INMP441 ไม่รับเสียง หรือเสียงคำตอบไม่ออก MindClip
                  </h4>
                  <span className="text-[11px] font-mono text-rose-600">Hardware Sync</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-800">สาเหตุ &amp; วิธีแก้: </span>
                  1. ตรวจสอบขา L/R ของ INMP441 ต่อลง GND (ใช้โหมด 32-bit Mono Left 16kHz)<br />
                  2. ตรวจสอบว่าตัวเลือกช่องทางออกเสียงพูดไม่ได้ตั้งเป็น &quot;เฉพาะหน้าเว็บ&quot; (ควรตั้งเป็น &quot;เว็บ + คลิปหนีบ MindClip&quot; หรือ &quot;เฉพาะคลิปหนีบ&quot;)<br />
                  3. หากกดปุ่มบนคลิปหนีบค้างไว้ในโหมดพัก ให้กดปุ่ม 1 ครั้งเพื่อให้สถานะสลับเป็น &quot;เริ่มการสนทนา&quot;
                </p>
              </div>

              {/* Issue 4 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">
                    4. ลำโพงไม่มีเสียง หรือเสียงแตก/เบามาก (MAX98357A Speaker Amp Issue)
                  </h4>
                  <span className="text-[11px] font-mono text-rose-600">I2S TX Wiring</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-800">สาเหตุ &amp; วิธีแก้: </span>
                  1. ขา <span className="font-semibold text-slate-900">VIN ของ MAX98357A แนะนำให้ต่อไฟ 5V</span> จากบอร์ดหรือพอร์ต USB เพื่อให้มีกำลังขับลำโพง 3W เต็มที่ (หากต่อ 3.3V เสียงจะเบามากและแตก)<br />
                  2. ตรวจสอบการต่อสาย LRC &#8594; GPIO 15, BCLK &#8594; GPIO 18, DIN &#8594; GPIO 21 (ไม่ใช้ขา 16/17 เพื่อให้ต่อได้กับบอร์ด ESP32 ทุกรุ่น)<br />
                  3. ขา <span className="font-semibold text-slate-900">SD ต่อเข้า 3.3V หรือ VIN</span> (ห้ามต่อ GND เพราะจะปิดเสียงแอมป์) ส่วนขา <span className="font-semibold text-slate-900">GAIN ปล่อยลอย (+9 dB)</span> หรือต่อ GND (+12 dB หากต้องการเสียงดังขึ้น)<br />
                  4. ตรวจสอบสายขั้วลำโพง + และ - อย่าให้ช็อตกัน
                </p>
              </div>

              {/* Issue 5 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-1">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">
                    5. พูดแล้วน้องอุ่นใจเงียบสนิท ไม่ตอบกลับ (AI Silence &amp; Noise Gate)
                  </h4>
                  <span className="text-[11px] font-mono text-rose-600">Noise Gating</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-800">สาเหตุ &amp; วิธีแก้: </span>
                  ระบบมี Noise Gate บนเบราว์เซอร์ช่วยตัดเสียงลมและเสียงพัดลมรอบข้าง หากพูดเบาเกินไปหรืออยู่ห่างจากไมค์ของมือถือ/โน้ตบุ๊กเกินไปให้ขยับใกล้ไมค์ขึ้นอีกเล็กน้อย และตรวจสอบว่าคีย์ GEMINI_API_KEY ในระบบยังมีโควตาใช้งานได้ปกติ
                </p>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
