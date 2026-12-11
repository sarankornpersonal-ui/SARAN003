import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  HelpCircle,
  Mic,
  MicOff,
  PhoneOff,
  SearchCheck,
  Send,
  ShieldAlert,
  Siren,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import {
  SAMPLE_PROMPTS_BY_LANGUAGE,
  type CarePublicSummary,
  type CaregiverAlert,
  type FactCheckRecord,
  type FactCheckVerdict,
  type SessionStatus,
  type SpokenLanguage,
  type TimeOfDayContextInfo,
  type TranscriptEntry,
} from "../types/assistant";

interface OunjaiVoicePanelProps {
  language: SpokenLanguage;
  onChangeLanguage: (lang: SpokenLanguage) => void;
  publicSummary: CarePublicSummary | null;
  status: SessionStatus;
  isThinking: boolean;
  errorMessage: string | null;
  fallbackNotice: string | null;
  micWarning: string | null;
  isMuted: boolean;
  hasMic: boolean;
  elapsedSeconds: number;
  transcript: TranscriptEntry[];
  onStartSession: () => void;
  onStopSession: () => void;
  onToggleMute: () => void;
  onSendText: (text: string) => void;
  onSparkTopic?: () => void;
  onClearTranscript: () => void;
  onDismissFallbackNotice: () => void;
  onOpenHistory?: () => void;
  onFactCheckAlert?: (alert: CaregiverAlert | null) => void;
}

const FACT_CHECK_EXAMPLES: Record<
  SpokenLanguage,
  Array<{ label: string; category: string; claim: string }>
> = {
  th: [
    {
      label: "ข่าวลือรักษาโรค",
      category: "health_claim",
      claim: "แชร์ต่อในไลน์ว่า ดื่มน้ำมะนาวอุ่นผสมเบกกิ้งโซดาตอนเช้า รักษามะเร็งได้หายขาด 100%",
    },
    {
      label: "ลิงก์แจกเงิน/SMS",
      category: "scam_or_link",
      claim:
        "ได้รับ SMS บอกว่าได้สิทธิเงินดิจิทัลผู้สูงอายุ 10,000 บาท ให้กดลิงก์กรอกเลขบัตรประชาชนกับรหัส OTP เพื่อรับเงินทันที",
    },
    {
      label: "ข่าวเตือนภัย/พยากรณ์",
      category: "news_rumor",
      claim: "กรมอุตุนิยมวิทยาเตือนพายุฤดูร้อนและฝนฟ้าคะนองช่วงนี้ จริงหรือไม่ควรเตรียมตัวยังไง",
    },
  ],
  en: [
    {
      label: "Health Rumor",
      category: "health_claim",
      claim: "A forwarded message claims drinking warm lemon water with baking soda cures cancer 100%.",
    },
    {
      label: "Suspicious Prize/Bank SMS",
      category: "scam_or_link",
      claim:
        "An SMS claims I won a government senior cash bonus and asks me to tap a link and share my national ID and OTP.",
    },
    {
      label: "General News Check",
      category: "news_rumor",
      claim: "Is drinking 8 glasses of plain water daily recommended for healthy older adults?",
    },
  ],
};

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getVerdictVisual(verdict: FactCheckVerdict) {
  switch (verdict) {
    case "verified_true":
      return {
        boxClass: "bg-emerald-50 border-emerald-200 text-emerald-950",
        labelClass: "text-emerald-800",
        Icon: CheckCircle2,
      };
    case "misleading_or_partial":
      return {
        boxClass: "bg-amber-50 border-amber-200 text-amber-950",
        labelClass: "text-amber-800",
        Icon: AlertTriangle,
      };
    case "false_or_fake_news":
      return {
        boxClass: "bg-rose-50 border-rose-200 text-rose-950",
        labelClass: "text-rose-800",
        Icon: ShieldAlert,
      };
    case "scam_alert":
      return {
        boxClass: "bg-red-50 border-red-300 text-red-950",
        labelClass: "text-red-800",
        Icon: ShieldAlert,
      };
    default:
      return {
        boxClass: "bg-slate-50 border-slate-200 text-slate-900",
        labelClass: "text-slate-700",
        Icon: HelpCircle,
      };
  }
}

export function OunjaiVoicePanel({
  language,
  publicSummary,
  status,
  isThinking,
  errorMessage,
  fallbackNotice,
  micWarning,
  isMuted,
  hasMic,
  elapsedSeconds,
  transcript,
  onStartSession,
  onStopSession,
  onToggleMute,
  onSendText,
  onSparkTopic,
  onClearTranscript,
  onDismissFallbackNotice,
  onOpenHistory,
  onFactCheckAlert,
}: OunjaiVoicePanelProps) {
  const isThai = language === "th";
  const [draft, setDraft] = useState("");
  const [timeContext, setTimeContext] = useState<TimeOfDayContextInfo | null>(null);

  // Segmented view mode in right workspace
  const [rightMode, setRightMode] = useState<"chat" | "factcheck">("chat");

  // AI Fact-Checker & Detection state
  const [claimInput, setClaimInput] = useState("");
  const [checkingFact, setCheckingFact] = useState(false);
  const [factError, setFactError] = useState<string | null>(null);
  const [activeFactResult, setActiveFactResult] = useState<FactCheckRecord | null>(null);
  const [sessionFactChecks, setSessionFactChecks] = useState<FactCheckRecord[]>([]);
  const [readingId, setReadingId] = useState<string | null>(null);

  const ttsCtxRef = useRef<AudioContext | null>(null);
  const ttsSourceRef = useRef<AudioBufferSourceNode | null>(null);

  // Multifunction SOS / Talk Button (1 press = Start/Stop with voice cue, hold 3s = Emergency Siren)
  const [sosHoldMs, setSosHoldMs] = useState(0);
  const [sosCueLabel, setSosCueLabel] = useState<string | null>(null);
  const sosHoldIntervalRef = useRef<number | null>(null);
  const sosHoldStartRef = useRef<number>(0);
  const sosFiredRef = useRef(false);
  const cueAudioRef = useRef<HTMLAudioElement | null>(null);

  const isActive = status === "connecting" || status === "listening" || status === "speaking";
  const isLive = status === "listening" || status === "speaking";

  const playVoiceCue = (cue: "start" | "stop") => {
    const phrase = cue === "start" ? "เริ่มการสนทนา" : "หยุดสนทนา";
    setSosCueLabel(phrase);
    window.setTimeout(() => setSosCueLabel((cur) => (cur === phrase ? null : cur)), 2500);

    const speakLocalFallback = () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(phrase);
          u.lang = "th-TH";
          u.rate = 0.94;
          window.speechSynthesis.speak(u);
        } catch {
          // ignore
        }
      }
    };

    void fetch("/api/care/voice-cue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cue }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { audioBase64?: string | null } | null) => {
        if (data?.audioBase64) {
          try {
            if (cueAudioRef.current) {
              cueAudioRef.current.pause();
            }
            const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
            cueAudioRef.current = audio;
            void audio.play().catch(speakLocalFallback);
            return;
          } catch {
            // fall through
          }
        }
        speakLocalFallback();
      })
      .catch(speakLocalFallback);
  };

  const triggerSos3Sec = () => {
    setSosCueLabel(isThai ? "เปิดเสียงไซเรนฉุกเฉินและแจ้งผู้ดูแลแล้ว" : "Emergency siren & caregiver alert triggered");
    void fetch("/api/care/sos-trigger", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source: "web" }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { alert?: CaregiverAlert } | null) => {
        if (data?.alert && onFactCheckAlert) {
          onFactCheckAlert(data.alert);
        }
      })
      .catch(() => {});
  };

  const handleSosBtnDown = () => {
    if (sosHoldIntervalRef.current !== null) {
      window.clearInterval(sosHoldIntervalRef.current);
      sosHoldIntervalRef.current = null;
    }
    sosFiredRef.current = false;
    sosHoldStartRef.current = Date.now();
    setSosHoldMs(1);
    sosHoldIntervalRef.current = window.setInterval(() => {
      const elapsed = Date.now() - sosHoldStartRef.current;
      setSosHoldMs(Math.min(3000, elapsed));
      if (elapsed >= 3000 && !sosFiredRef.current) {
        sosFiredRef.current = true;
        if (sosHoldIntervalRef.current !== null) {
          window.clearInterval(sosHoldIntervalRef.current);
          sosHoldIntervalRef.current = null;
        }
        setSosHoldMs(0);
        triggerSos3Sec();
      }
    }, 50);
  };

  const handleSosBtnUp = () => {
    if (sosHoldIntervalRef.current !== null) {
      window.clearInterval(sosHoldIntervalRef.current);
      sosHoldIntervalRef.current = null;
    }
    const hadPress = sosHoldStartRef.current > 0;
    const fired = sosFiredRef.current;
    sosHoldStartRef.current = 0;
    setSosHoldMs(0);
    if (hadPress && !fired) {
      if (isActive) {
        playVoiceCue("stop");
        onStopSession();
      } else {
        playVoiceCue("start");
        onStartSession();
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    const fetchTimeCtx = async () => {
      try {
        const res = await fetch("/api/care/time-context");
        if (!res.ok) return;
        const data = (await res.json()) as { ok?: boolean; context?: TimeOfDayContextInfo };
        if (!cancelled && data.context) {
          setTimeContext(data.context);
        }
      } catch {
        // ignore network error
      }
    };
    void fetchTimeCtx();
    const interval = setInterval(fetchTimeCtx, 60_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const stopReadAloud = () => {
    if (ttsSourceRef.current) {
      try {
        ttsSourceRef.current.stop();
        ttsSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      ttsSourceRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setReadingId(null);
  };

  useEffect(() => {
    return () => {
      stopReadAloud();
      if (ttsCtxRef.current) {
        ttsCtxRef.current.close().catch(() => {});
        ttsCtxRef.current = null;
      }
    };
  }, []);

  const playFactCheckAudio = async (rec: FactCheckRecord) => {
    if (readingId === rec.id) {
      stopReadAloud();
      return;
    }
    stopReadAloud();
    setReadingId(rec.id);

    const spokenText =
      rec.language === "en"
        ? `${rec.verdictLabelEn}. ${rec.simpleSummaryForElder} ${rec.detailedReasoning} ${rec.elderSafetyAdvice}`
        : `${rec.verdictLabelTh}ครับ ${rec.simpleSummaryForElder} ${rec.detailedReasoning} ${rec.elderSafetyAdvice}`;

    const speakFallback = () => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setReadingId(null);
        return;
      }
      try {
        const u = new SpeechSynthesisUtterance(spokenText);
        u.lang = rec.language === "en" ? "en-US" : "th-TH";
        u.rate = 0.9;
        u.onend = () => setReadingId(null);
        u.onerror = () => setReadingId(null);
        window.speechSynthesis.speak(u);
      } catch {
        setReadingId(null);
      }
    };

    try {
      const res = await fetch("/api/care/tts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        body: JSON.stringify({ text: spokenText, language: rec.language }),
      });
      if (!res.ok) {
        speakFallback();
        return;
      }
      const data = (await res.json()) as { ok?: boolean; audioBase64?: string };
      if (!data.audioBase64) {
        speakFallback();
        return;
      }

      const bin = window.atob(data.audioBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

      if (!ttsCtxRef.current || ttsCtxRef.current.state === "closed") {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ttsCtxRef.current = new AudioCtx();
      }
      const ctx = ttsCtxRef.current;
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      const audioBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(ctx.destination);
      ttsSourceRef.current = src;
      src.onended = () => {
        ttsSourceRef.current = null;
        setReadingId(null);
      };
      src.start();
    } catch {
      speakFallback();
    }
  };

  const runFactCheck = async (claimOverride?: string, suspectedCategory?: string) => {
    const targetClaim = (claimOverride ?? claimInput).trim();
    if (!targetClaim) return;
    setCheckingFact(true);
    setFactError(null);
    stopReadAloud();
    try {
      const res = await fetch("/api/care/fact-check", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        body: JSON.stringify({
          claim: targetClaim,
          language,
          ...(suspectedCategory ? { suspectedCategory } : {}),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        record?: FactCheckRecord;
        alertTriggered?: CaregiverAlert | null;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.record) {
        setFactError(
          data.error ||
            (isThai
              ? "ไม่สามารถตรวจสอบข่าวในขณะนี้ได้ กรุณาลองใหม่อีกครั้ง"
              : "Could not complete verification right now.")
        );
        return;
      }
      setActiveFactResult(data.record);
      setSessionFactChecks((prev) => [data.record!, ...prev.filter((r) => r.id !== data.record!.id)]);
      if (onFactCheckAlert) {
        onFactCheckAlert(data.alertTriggered || null);
      }
    } catch {
      setFactError(
        isThai
          ? "ไม่สามารถเชื่อมต่อระบบตรวจสอบข่าวได้ กรุณาลองใหม่อีกครั้ง"
          : "Network error while checking this claim."
      );
    } finally {
      setCheckingFact(false);
    }
  };

  const basePrompts = SAMPLE_PROMPTS_BY_LANGUAGE[language];
  const situationalSparks = timeContext
    ? isThai
      ? timeContext.suggestedSparksTh
      : timeContext.suggestedSparksEn
    : [];
  const prompts = [...situationalSparks, ...basePrompts].slice(0, 5);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !isLive) return;
    onSendText(draft);
    setDraft("");
  };

  const statusText =
    status === "connecting"
      ? isThai
        ? "กำลังเชื่อมต่อน้องอุ่นใจ..."
        : "Connecting to Ounjai..."
      : status === "speaking"
        ? isThai
          ? "น้องอุ่นใจกำลังพูด"
          : "Ounjai is speaking"
        : status === "listening"
          ? isMuted
            ? isThai
              ? "ปิดไมโครโฟนชั่วคราว (พิมพ์คุยได้)"
              : "Microphone muted (typing enabled)"
            : isThai
              ? "กำลังฟังเสียงคุณอยู่ครับ"
              : "Listening to you"
          : status === "error"
            ? isThai
              ? "การเชื่อมต่อขัดข้อง"
              : "Connection issue"
            : isThai
              ? "พร้อมสนทนา"
              : "Ready to talk";

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Simple Voice Session Control & Quick Overview */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight text-balance">
            {isThai ? "สนทนากับน้องอุ่นใจ" : "Talk with Ounjai"}
          </h1>
          <p className="text-xs text-slate-500 leading-relaxed">
            {isThai
              ? "เพื่อนคุยตอบทุกคำถามเข้าใจง่าย + AI ตรวจข่าวปลอมและมิจฉาชีพ · โหมดภาษาไทย"
              : "Elder-friendly universal Q&A companion + AI Fake News & Scam Detector · English Mode"}
          </p>
        </div>

        {/* Time-of-Day Situational Awareness Card */}
        {timeContext && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-left">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                <span className="text-sm">{timeContext.badgeEmoji}</span>
                <span>{isThai ? timeContext.labelTh : timeContext.labelEn}</span>
              </span>
              <span className="font-mono text-slate-500 text-[11px] inline-flex items-center gap-1 tabular-nums">
                <Clock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                <span>{timeContext.timeString} น. (BKK)</span>
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-snug">
              {isThai ? timeContext.themeTh : timeContext.themeEn}
            </p>
          </div>
        )}

        {/* Non-PII Session Overview Strip */}
        <div className="grid grid-cols-3 gap-4 py-4 border-y border-slate-200 text-left">
          <div>
            <p className="text-xs text-slate-500">{isThai ? "ผู้รับบริการ" : "Elder"}</p>
            <p className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
              {publicSummary?.patientLabel || (isThai ? "คุณยาย" : "Patient")}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{isThai ? "กิจวัตรวันนี้" : "Routines"}</p>
            <p className="text-sm font-semibold text-slate-900 mt-0.5 tabular-nums">
              {publicSummary ? `${publicSummary.routinesDoneToday}/${publicSummary.routinesTotal}` : "0/0"}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{isThai ? "ลำโพงห้อง" : "ESP32"}</p>
            <p className="text-sm font-semibold text-slate-900 mt-0.5 tabular-nums">
              {publicSummary?.esp32OnlineCount || 0} {isThai ? "ออนไลน์" : "online"}
            </p>
          </div>
        </div>

        {/* Status & Primary Controls */}
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span className="inline-flex items-center gap-2 font-medium text-slate-800">
              {status === "speaking" ? (
                <Volume2 className="w-4 h-4 text-rose-600" aria-hidden="true" />
              ) : (
                <Mic className={`w-4 h-4 ${isLive ? "text-rose-600" : "text-slate-400"}`} aria-hidden="true" />
              )}
              <span>{statusText}</span>
            </span>
            {isActive && (
              <span className="font-mono tabular-nums text-slate-500">
                {formatDuration(elapsedSeconds)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isActive ? (
              <button
                type="button"
                onClick={onStartSession}
                className="flex-1 h-12 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Mic className="w-4 h-4" aria-hidden="true" />
                <span>{isThai ? "เริ่มคุยกับน้องอุ่นใจ" : "Start Conversation"}</span>
              </button>
            ) : (
              <>
                {hasMic && (
                  <button
                    type="button"
                    onClick={onToggleMute}
                    className={`h-12 px-4 rounded-xl border text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                      isMuted
                        ? "bg-amber-50 border-amber-300 text-amber-800"
                        : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {isMuted ? (
                      <MicOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Mic className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>
                      {isMuted
                        ? isThai
                          ? "เปิดไมค์"
                          : "Unmute"
                        : isThai
                          ? "ปิดไมค์"
                          : "Mute"}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onStopSession}
                  className="flex-1 h-12 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <PhoneOff className="w-4 h-4" aria-hidden="true" />
                  <span>{isThai ? "จบการสนทนา" : "End Session"}</span>
                </button>
              </>
            )}
          </div>

          {/* Quick Jump to AI Fact-Check & Detection */}
          <button
            type="button"
            onClick={() => setRightMode(rightMode === "factcheck" ? "chat" : "factcheck")}
            className={`w-full h-11 px-4 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
              rightMode === "factcheck"
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800"
            }`}
          >
            <SearchCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {rightMode === "factcheck"
                ? isThai
                  ? "กลับไปหน้าต่างเสียงสนทนาสด"
                  : "Back to Live Voice Chat"
                : isThai
                  ? "AI ตรวจข่าวจริง/ปลอม & เช็กข้อความส่งต่อ"
                  : "AI Fact-Checker & Scam Detection"}
            </span>
          </button>

          {isLive && onSparkTopic && (
            <button
              type="button"
              onClick={onSparkTopic}
              disabled={isThinking}
              className="w-full h-10 px-4 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {isThai
                  ? "จุดประกายชวนคุยเรื่องที่ชอบ + เกร็ดความรู้ใหม่"
                  : "Spark Favorite Topic + Fresh Outside Facts"}
              </span>
            </button>
          )}

          {/* Multifunction Emergency & Voice Toggle Button (1 press = Start/Stop voice, 3s hold = Siren) */}
          <div className="space-y-1.5">
            <button
              type="button"
              onPointerDown={handleSosBtnDown}
              onPointerUp={handleSosBtnUp}
              onPointerCancel={handleSosBtnUp}
              onPointerLeave={() => {
                if (sosHoldStartRef.current > 0 && !sosFiredRef.current) {
                  if (sosHoldIntervalRef.current !== null) {
                    window.clearInterval(sosHoldIntervalRef.current);
                    sosHoldIntervalRef.current = null;
                  }
                  sosHoldStartRef.current = 0;
                  setSosHoldMs(0);
                }
              }}
              className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer select-none ${
                sosHoldMs > 0
                  ? "bg-red-700 border-red-700 text-white"
                  : isActive
                    ? "bg-red-50 border-red-200 hover:bg-red-100 text-red-800"
                    : "bg-slate-50 border-slate-300 hover:bg-slate-100 text-slate-800"
              }`}
            >
              <Siren className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {sosHoldMs > 0
                  ? isThai
                    ? `กดค้างฉุกเฉิน ${(sosHoldMs / 1000).toFixed(1)} / 3.0 วินาที...`
                    : `Holding SOS ${(sosHoldMs / 1000).toFixed(1)} / 3.0s...`
                  : isThai
                    ? isActive
                      ? "ปุ่มอเนกประสงค์: กด 1 ครั้ง หยุดสนทนา · กดค้าง 3 วิ ไซเรนฉุกเฉิน"
                      : "ปุ่มอเนกประสงค์: กด 1 ครั้ง เริ่มการสนทนา · กดค้าง 3 วิ ไซเรนฉุกเฉิน"
                    : isActive
                      ? "1-Tap: Stop Chat · Hold 3s: SOS Siren"
                      : "1-Tap: Start Chat · Hold 3s: SOS Siren"}
              </span>
            </button>
            {sosHoldMs > 0 && (
              <div className="w-full h-1.5 bg-red-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-red-600 transition-all duration-75"
                  style={{ width: `${Math.min(100, (sosHoldMs / 3000) * 100)}%` }}
                />
              </div>
            )}
            {sosCueLabel && (
              <p className="text-[11px] text-center font-medium text-slate-600">
                {sosCueLabel}
              </p>
            )}
          </div>

          {errorMessage && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
              {errorMessage}
            </div>
          )}

          {fallbackNotice && (
            <div
              role="status"
              className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2"
            >
              <span>{fallbackNotice}</span>
              <button
                type="button"
                onClick={onDismissFallbackNotice}
                className="text-amber-800 underline shrink-0 cursor-pointer"
              >
                {isThai ? "ปิด" : "Dismiss"}
              </button>
            </div>
          )}

          {micWarning && (
            <div role="status" className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700">
              {micWarning}
            </div>
          )}
        </div>

        {/* Sample Prompts */}
        <div className="space-y-2 pt-3 border-t border-slate-200">
          <p className="text-xs font-medium text-slate-500">
            {isThai ? "ตัวอย่างคำถามชวนคุย (กดเมื่อเริ่มสนทนาแล้ว)" : "Quick Conversation Prompts"}
          </p>
          <div className="space-y-1.5">
            {prompts.map((p) => (
              <button
                key={p}
                type="button"
                disabled={!isLive}
                onClick={() => {
                  setRightMode("chat");
                  onSendText(p);
                }}
                className="w-full text-left px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-xs text-slate-700 disabled:opacity-45 disabled:pointer-events-none transition-colors cursor-pointer"
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Right Column: Segmented Live Conversation & AI Fact-Check Detection */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl flex flex-col min-h-[580px] max-h-[82vh]">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setRightMode("chat")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                rightMode === "chat"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {isThai ? "สนทนาสด & ถามตอบทุกเรื่อง" : "Live Chat & Q&A"}
            </button>
            <button
              type="button"
              onClick={() => setRightMode("factcheck")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                rightMode === "factcheck"
                  ? "bg-white text-rose-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <SearchCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isThai ? "AI ตรวจข่าวจริง/ปลอม" : "AI Fact-Checker"}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenHistory && (
              <button
                type="button"
                onClick={onOpenHistory}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap"
              >
                {isThai ? "ประวัติที่เคยตรวจ & อารมณ์" : "History & Mood"}
              </button>
            )}
            {rightMode === "chat" && transcript.length > 0 && (
              <button
                type="button"
                onClick={onClearTranscript}
                className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs text-slate-600 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isThai ? "ล้างหน้าจอ" : "Clear"}</span>
              </button>
            )}
          </div>
        </div>

        {rightMode === "chat" ? (
          <>
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {transcript.length === 0 ? (
                <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center space-y-2 text-slate-500">
                  <p className="text-sm font-medium text-slate-700">
                    {isThai
                      ? "พร้อมรับฟังและตอบทุกคำถามให้เข้าใจง่ายสำหรับผู้สูงอายุ"
                      : "Ready for direct English voice & universal elder-friendly Q&A"}
                  </p>
                  <p className="text-xs max-w-md leading-relaxed">
                    {isThai
                      ? "กด “เริ่มคุยกับน้องอุ่นใจ” เพื่อถามความรู้รอบตัว สุขภาพ วิทยาศาสตร์ หรือเล่าข่าวที่สงสัยว่าจริงไหมได้เลย หรือสลับไปแท็บ “AI ตรวจข่าวจริง/ปลอม” เพื่อวางข้อความตรวจสอบจากช่องข่าวและหน่วยงานรัฐ"
                      : "Press “Start Conversation” to ask any knowledge question or verify a rumor by voice, or switch to “AI Fact-Checker” above to paste forwarded messages."}
                  </p>
                </div>
              ) : (
                transcript.map((entry) => {
                  const fc = entry.factCheck;
                  if (fc) {
                    const visual = getVerdictVisual(fc.verdict);
                    const VerdictIcon = visual.Icon;
                    return (
                      <div key={entry.id} className="flex flex-col items-start">
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mb-1 tabular-nums">
                          <span>{isThai ? "ผลตรวจข่าวจากน้องอุ่นใจ" : "Ounjai Verified Fact-Check"}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {new Date(entry.timestamp).toLocaleTimeString(
                              isThai ? "th-TH" : "en-US",
                              { hour: "2-digit", minute: "2-digit" }
                            )}
                          </span>
                        </div>
                        <div className={`w-full max-w-[94%] rounded-2xl border p-4 space-y-3 ${visual.boxClass}`}>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className={`inline-flex items-center gap-2 text-xs sm:text-sm font-semibold ${visual.labelClass}`}>
                              <VerdictIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>{isThai ? fc.verdictLabelTh : fc.verdictLabelEn}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void playFactCheckAudio(fc)}
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-medium text-slate-800 inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              {readingId === fc.id ? (
                                <>
                                  <Square className="w-3 h-3 text-rose-600" aria-hidden="true" />
                                  <span>{isThai ? "หยุดฟัง" : "Stop"}</span>
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-3 h-3 text-rose-600" aria-hidden="true" />
                                  <span>{isThai ? "ฟังซ้ำ" : "Replay"}</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="bg-white/90 rounded-xl p-3 space-y-2 border border-slate-200/70">
                            <p className="text-xs sm:text-sm text-slate-900 leading-relaxed font-medium">
                              {fc.simpleSummaryForElder}
                            </p>
                            <p className="text-xs text-slate-700 leading-relaxed pt-1.5 border-t border-slate-200/70">
                              <span className="font-semibold text-slate-900">
                                {isThai ? "เหตุผล: " : "Why: "}
                              </span>
                              {fc.detailedReasoning}
                            </p>
                            <p className="text-xs text-slate-800 leading-relaxed pt-1.5 border-t border-slate-200/70">
                              <span className="font-semibold text-slate-900">
                                {isThai ? "คำแนะนำ: " : "Safety advice: "}
                              </span>
                              {fc.elderSafetyAdvice}
                            </p>
                          </div>

                          <div className="space-y-1 text-[11px] text-slate-700">
                            <p>
                              <span className="font-semibold text-slate-800">
                                {isThai ? "แหล่งข่าว/หน่วยงาน: " : "Sources: "}
                              </span>
                              {fc.sourcesChecked.join(" · ")}
                            </p>
                            {fc.sourceLinks.length > 0 && (
                              <div className="flex flex-col gap-1 pt-0.5">
                                {fc.sourceLinks.slice(0, 3).map((src) => (
                                  <a
                                    key={src.url}
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-rose-700 hover:underline break-all"
                                  >
                                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    <span>{src.agencyOrOutlet ? `${src.agencyOrOutlet}: ${src.title}` : src.title}</span>
                                  </a>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={entry.id}
                      className={`flex flex-col ${
                        entry.role === "user" ? "items-end" : "items-start"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mb-1 tabular-nums">
                        <span>
                          {entry.role === "user"
                            ? isThai
                              ? "ผู้ใช้งาน"
                              : "Elder"
                            : isThai
                              ? "น้องอุ่นใจ"
                              : "Ounjai"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {new Date(entry.timestamp).toLocaleTimeString(
                            isThai ? "th-TH" : "en-US",
                            { hour: "2-digit", minute: "2-digit" }
                          )}
                        </span>
                      </div>
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                          entry.role === "user"
                            ? "bg-slate-900 text-white"
                            : "bg-slate-100 text-slate-900"
                        }`}
                      >
                        {entry.text}
                      </div>
                    </div>
                  );
                })
              )}

              {isThinking && (
                <div className="flex flex-col items-start">
                  <span className="text-[11px] text-slate-500 mb-1">
                    {isThai ? "น้องอุ่นใจกำลังค้นหาและเรียบเรียงคำตอบ..." : "Ounjai is thinking..."}
                  </span>
                </div>
              )}
            </div>

            <form
              onSubmit={handleSubmit}
              className="p-4 border-t border-slate-200 flex items-center gap-2.5"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                disabled={!isLive}
                placeholder={
                  isLive
                    ? isThai
                      ? "พิมพ์ถามทุกเรื่องหรือเช็กข่าวจริง/ปลอมเป็นภาษาไทย..."
                      : "Type any question or claim to check in English..."
                    : isThai
                      ? "กดเริ่มสนทนาก่อนพิมพ์ข้อความ..."
                      : "Start conversation first..."
                }
                className="flex-1 min-w-0 h-11 px-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-rose-500 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!isLive || !draft.trim()}
                className="h-11 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer shrink-0 transition-colors"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>{isThai ? "ส่ง" : "Send"}</span>
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900">
                {isThai
                  ? "ระบบ AI Detection ตรวจสอบข่าวจริง ข่าวปลอม และข้อความหลอกลวง"
                  : "AI Detection: Authoritative News & Scam Fact-Checker"}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isThai
                  ? "ตรวจสอบข้ามแหล่งข่าวหลัก (ช่อง 3, Thai PBS, ไทยรัฐ, ช่อง 7, MCOT) และหน่วยงานรัฐ (ศูนย์ต่อต้านข่าวปลอม, สธ., อย., ตำรวจไซเบอร์, ธปท.) พร้อมอธิบายเหตุผลอย่างละเอียดด้วยคำง่ายๆ และบันทึกประวัติไว้ให้ตรวจสอบย้อนหลัง"
                  : "Cross-checks major TV news (Channel 3, Thai PBS, Thairath, Channel 7, MCOT) and official agencies (Anti-Fake News Center, Ministry of Public Health, FDA, Cyber Police), explains clearly WHY it is true or false, and saves history automatically."}
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runFactCheck();
              }}
              className="space-y-3"
            >
              <textarea
                rows={3}
                value={claimInput}
                onChange={(e) => setClaimInput(e.target.value)}
                placeholder={
                  isThai
                    ? "วางข้อความจากไลน์ ข่าวที่แชร์มา คำโฆษณารักษาโรค หรือข้อความ SMS ที่สงสัยที่นี่..."
                    : "Paste forwarded LINE message, health claim, news headline, or suspicious SMS here..."
                }
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-rose-500"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {FACT_CHECK_EXAMPLES[language].map((ex) => (
                    <button
                      key={ex.label}
                      type="button"
                      disabled={checkingFact}
                      onClick={() => {
                        setClaimInput(ex.claim);
                        void runFactCheck(ex.claim, ex.category);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs text-slate-700 cursor-pointer disabled:opacity-50"
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={checkingFact || !claimInput.trim()}
                  className="h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-45 shrink-0 transition-colors"
                >
                  <SearchCheck className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {checkingFact
                      ? isThai
                        ? "กำลังตรวจสอบจากแหล่งข่าว..."
                        : "Verifying sources..."
                      : isThai
                        ? "ตรวจสอบความจริง"
                        : "Verify Claim"}
                  </span>
                </button>
              </div>
            </form>

            {factError && (
              <div role="alert" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                {factError}
              </div>
            )}

            {activeFactResult && (
              <div
                className={`p-5 rounded-2xl border space-y-4 ${getVerdictVisual(activeFactResult.verdict).boxClass}`}
              >
                {(() => {
                  const visual = getVerdictVisual(activeFactResult.verdict);
                  const VerdictIcon = visual.Icon;
                  return (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className={`inline-flex items-center gap-2 text-sm font-semibold ${visual.labelClass}`}>
                          <VerdictIcon className="w-5 h-5 shrink-0" aria-hidden="true" />
                          <span>
                            {isThai ? activeFactResult.verdictLabelTh : activeFactResult.verdictLabelEn}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 tabular-nums">
                          {new Date(activeFactResult.timestamp).toLocaleString(
                            isThai ? "th-TH" : "en-US",
                            { dateStyle: "medium", timeStyle: "short" }
                          )}{" "}
                          · {activeFactResult.sourcesChecked.slice(0, 3).join(", ")}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void playFactCheckAudio(activeFactResult)}
                        className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        {readingId === activeFactResult.id ? (
                          <>
                            <Square className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                            <span>{isThai ? "หยุดเสียงอ่าน" : "Stop Audio"}</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                            <span>{isThai ? "ฟังเสียงน้องอุ่นใจอธิบาย" : "Listen to Explanation"}</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })()}

                <div className="bg-white/85 rounded-xl p-4 space-y-3 border border-slate-200/70">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 mb-1">
                      {isThai ? "สรุปเข้าใจง่ายสำหรับคุณตาคุณยาย" : "Simple Summary"}
                    </p>
                    <p className="text-sm text-slate-800 leading-relaxed">
                      {activeFactResult.simpleSummaryForElder}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-200/70">
                    <p className="text-xs font-semibold text-slate-900 mb-1">
                      {isThai ? "เหตุผลอย่างละเอียด (ทำไมถึงจริง / ไม่จริง)" : "Detailed Why (True or False Reasoning)"}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                      {activeFactResult.detailedReasoning}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-200/70">
                    <p className="text-xs font-semibold text-slate-900 mb-1">
                      {isThai ? "ข้อเท็จจริงที่ถูกต้อง" : "Verified Reality"}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                      {activeFactResult.verifiedTruth}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-200/70">
                    <p className="text-xs font-semibold text-slate-900 mb-1">
                      {isThai ? "คำแนะนำเพื่อความปลอดภัย" : "Elder Safety Advice"}
                    </p>
                    <p className="text-xs sm:text-sm text-slate-800 leading-relaxed font-medium">
                      {activeFactResult.elderSafetyAdvice}
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <p className="font-semibold text-slate-800">
                    {isThai ? "แหล่งข่าวและหน่วยงานอ้างอิงที่ตรวจสอบ:" : "Verified News & Agency Sources:"}
                  </p>
                  <p className="text-slate-700">{activeFactResult.sourcesChecked.join(" · ")}</p>
                  {activeFactResult.sourceLinks.length > 0 && (
                    <div className="flex flex-col gap-1.5 pt-1">
                      {activeFactResult.sourceLinks.map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-rose-700 hover:underline break-all"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{src.agencyOrOutlet ? `${src.agencyOrOutlet}: ${src.title}` : src.title}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {sessionFactChecks.length > 0 && (
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    {isThai
                      ? `ข้อความที่เพิ่งตรวจสอบในรอบนี้ (${sessionFactChecks.length} รายการ)`
                      : `Checked in This Session (${sessionFactChecks.length})`}
                  </span>
                  {onOpenHistory && (
                    <button
                      type="button"
                      onClick={onOpenHistory}
                      className="text-rose-700 hover:underline font-medium cursor-pointer"
                    >
                      {isThai ? "ดูประวัติทั้งหมดที่เคยตรวจในคลังผู้ดูแล" : "View Full Archive"}
                    </button>
                  )}
                </div>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-slate-50/50">
                  {sessionFactChecks.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveFactResult(item)}
                      className="w-full text-left px-4 py-3 hover:bg-white transition-colors cursor-pointer space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className={`font-semibold ${getVerdictVisual(item.verdict).labelClass}`}>
                          {isThai ? item.verdictLabelTh : item.verdictLabelEn}
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          {new Date(item.timestamp).toLocaleTimeString(
                            isThai ? "th-TH" : "en-US",
                            { hour: "2-digit", minute: "2-digit" }
                          )}
                        </span>
                      </div>
                      <p className="text-xs text-slate-800 line-clamp-1">{item.claim}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
