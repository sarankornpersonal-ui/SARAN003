import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  HelpCircle,
  Home,
  Mic,
  MicOff,
  Pause,
  PhoneOff,
  Play,
  SearchCheck,
  Send,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Sparkles,
  Speaker,
  Square,
  Trash2,
  UserPlus,
  Users,
  Volume2,
} from "lucide-react";
import {
  SAMPLE_PROMPTS_BY_LANGUAGE,
  type AiPersonalityPreset,
  type CarePublicSummary,
  type CaregiverAlert,
  type FactCheckRecord,
  type FactCheckVerdict,
  type HybridCompanionState,
  type SessionStatus,
  type SpeakerOutputTarget,
  type SpokenLanguage,
  type TimeOfDayContextInfo,
  type TranscriptEntry,
} from "../types/assistant";

interface OunjaiVoicePanelProps {
  language: SpokenLanguage;
  onChangeLanguage: (lang: SpokenLanguage) => void;
  publicSummary: CarePublicSummary | null;
  hybridState?: HybridCompanionState | null;
  status: SessionStatus;
  isThinking: boolean;
  errorMessage: string | null;
  fallbackNotice: string | null;
  micWarning: string | null;
  isMuted: boolean;
  isHardwarePaused: boolean;
  echoSafeMode?: boolean;
  isEchoLocked?: boolean;
  espSpeakerPlaying?: boolean;
  esp32StartPrompt?: boolean;
  speakerTarget: SpeakerOutputTarget;
  hasMic: boolean;
  elapsedSeconds: number;
  transcript: TranscriptEntry[];
  onStartSession: () => void;
  onStopSession: () => void;
  onToggleMute: () => void;
  onToggleEchoSafe?: (enabled: boolean) => void;
  onToggleHardwarePause?: (paused: boolean) => void;
  onChangeSpeakerTarget: (target: SpeakerOutputTarget) => void;
  onSendText: (text: string) => void;
  onSparkTopic?: () => void;
  onClearTranscript: () => void;
  onDismissFallbackNotice: () => void;
  onOpenHistory?: () => void;
  onOpenRoutines?: () => void;
  onOpenDevices?: () => void;
  onSwitchProfile?: (profileId: string) => void;
  switchingProfile?: boolean;
  onOpenManageProfiles?: () => void;
  onFactCheckAlert?: (alert: CaregiverAlert | null) => void;
}

function getPersonalityLabel(preset: AiPersonalityPreset | undefined, isThai: boolean): string {
  switch (preset) {
    case "cheerful_humorous":
      return isThai ? "ร่าเริง อารมณ์ดี" : "Cheerful & Witty";
    case "calm_storyteller":
      return isThai ? "สุขุม นักเล่าเรื่อง" : "Calm Storyteller";
    case "energetic_coach":
      return isThai ? "กระฉับกระเฉง ชวนขยับ" : "Energetic Coach";
    case "custom":
      return isThai ? "บุคลิกกำหนดเอง" : "Custom Persona";
    case "warm_gentle":
    default:
      return isThai ? "อบอุ่น อ่อนโยน" : "Warm & Gentle";
  }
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
      label: "Suspicious SMS",
      category: "scam_or_link",
      claim:
        "An SMS claims I won a government senior cash bonus and asks me to tap a link and share my national ID and OTP.",
    },
    {
      label: "Weather & News",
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
  onChangeLanguage,
  publicSummary,
  hybridState,
  status,
  isThinking,
  errorMessage,
  fallbackNotice,
  micWarning,
  isMuted,
  isHardwarePaused,
  echoSafeMode = true,
  isEchoLocked = false,
  espSpeakerPlaying = false,
  esp32StartPrompt,
  speakerTarget,
  hasMic,
  elapsedSeconds,
  transcript,
  onStartSession,
  onStopSession,
  onToggleMute,
  onToggleEchoSafe,
  onToggleHardwarePause,
  onChangeSpeakerTarget,
  onSendText,
  onSparkTopic,
  onClearTranscript,
  onDismissFallbackNotice,
  onOpenHistory,
  onOpenRoutines,
  onOpenDevices,
  onSwitchProfile,
  switchingProfile = false,
  onOpenManageProfiles,
  onFactCheckAlert,
}: OunjaiVoicePanelProps) {
  const isThai = language === "th";
  const [draft, setDraft] = useState("");
  const [timeContext, setTimeContext] = useState<TimeOfDayContextInfo | null>(null);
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
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  // Emergency SOS Hold Button (hold 3s strictly = Emergency Siren)
  const [sosHoldMs, setSosHoldMs] = useState(0);
  const [sosCueLabel, setSosCueLabel] = useState<string | null>(null);
  const sosHoldIntervalRef = useRef<number | null>(null);
  const sosHoldStartRef = useRef<number>(0);
  const sosFiredRef = useRef(false);

  const activeProfileId = publicSummary?.activeProfileId || "profile-primary";
  useEffect(() => {
    setActiveFactResult(null);
    setSessionFactChecks([]);
    setFactError(null);
    setSosCueLabel(null);
  }, [activeProfileId]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [transcript]);

  const esp32MicOnlineCount = hybridState?.esp32MicOnlineCount ?? 0;
  const hasHardwareMic = esp32MicOnlineCount > 0;
  const hardwareConversationActive = Boolean(hybridState?.conversationActive);
  const isActive =
    status === "connecting" ||
    status === "listening" ||
    status === "speaking" ||
    (hasHardwareMic && hardwareConversationActive);
  const isLive =
    status === "listening" ||
    status === "speaking" ||
    (hasHardwareMic && hardwareConversationActive);

  const triggerSos3Sec = () => {
    setSosCueLabel(
      isThai
        ? "เปิดเสียงไซเรนฉุกเฉินและแจ้งผู้ดูแลแล้ว"
        : "Emergency siren & caregiver alert triggered"
    );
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

  const cancelSosHold = () => {
    if (sosHoldIntervalRef.current !== null) {
      window.clearInterval(sosHoldIntervalRef.current);
      sosHoldIntervalRef.current = null;
    }
    sosHoldStartRef.current = 0;
    sosFiredRef.current = false;
    setSosHoldMs(0);
  };

  useEffect(() => {
    const onWindowAbort = () => cancelSosHold();
    window.addEventListener("blur", onWindowAbort);
    window.addEventListener("pointerup", onWindowAbort);
    window.addEventListener("pointercancel", onWindowAbort);
    return () => {
      window.removeEventListener("blur", onWindowAbort);
      window.removeEventListener("pointerup", onWindowAbort);
      window.removeEventListener("pointercancel", onWindowAbort);
      cancelSosHold();
    };
  }, []);

  const handleSosBtnDown = () => {
    cancelSosHold();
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
        sosHoldStartRef.current = 0;
        setSosHoldMs(0);
        triggerSos3Sec();
      }
    }, 50);
  };

  const handleSosBtnUp = () => {
    cancelSosHold();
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
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
      setSessionFactChecks((prev) => [
        data.record!,
        ...prev.filter((r) => r.id !== data.record!.id),
      ]);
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
  const prompts = [...situationalSparks, ...basePrompts].slice(0, 3);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !isLive) return;
    onSendText(draft);
    setDraft("");
  };

  const esp32OnlineCount = hybridState?.esp32OnlineCount ?? publicSummary?.esp32OnlineCount ?? 0;
  const connectedDevices = hybridState?.connectedDevices ?? [];
  const isAiPlaybackActive = status === "speaking" || espSpeakerPlaying || isEchoLocked;
  const patientName = publicSummary?.patientLabel || (isThai ? "คุณยาย" : "Elder");
  const activeAiRoleLabel =
    publicSummary?.activeAiRoleLabel || (isThai ? "น้องอุ่นใจ" : "Ounjai");
  const activePersonaLabel = getPersonalityLabel(publicSummary?.activePersonalityPreset, isThai);
  const publicProfiles = publicSummary?.publicProfiles ?? [];

  const speakerTargetLabel =
    speakerTarget === "esp32_only"
      ? isThai
        ? "ออกลำโพง ESP32"
        : "ESP32 Speaker"
      : speakerTarget === "both"
        ? isThai
          ? "ออก ESP32 + มือถือ"
          : "ESP32 + Phone"
        : isThai
          ? "ออกลำโพงมือถือ"
          : "Phone Speaker";

  const cycleSpeakerTarget = () => {
    const order: SpeakerOutputTarget[] = ["esp32_only", "both", "browser_only"];
    const next = order[(order.indexOf(speakerTarget) + 1) % order.length];
    onChangeSpeakerTarget(next);
  };

  const activeMicDevice = connectedDevices.find((d) => d.hasMic);
  const activeMicBoardLabel =
    activeMicDevice?.boardModel === "esp32-c6"
      ? "ESP32-C6"
      : activeMicDevice?.boardModel === "esp32-s3"
        ? "ESP32-S3"
        : "ESP32-C6";

  const statusText =
    status === "connecting"
      ? isThai
        ? `กำลังเชื่อมต่อ ${activeAiRoleLabel}...`
        : `Connecting to ${activeAiRoleLabel}...`
      : isActive && isHardwarePaused
        ? isThai
          ? "พักคุยชั่วคราว (แตะเริ่มคุยต่อได้ทันที)"
          : "Paused (tap to resume)"
        : isAiPlaybackActive
          ? echoSafeMode
            ? isThai
              ? `${activeAiRoleLabel} กำลังพูด · พักไมค์ INMP441 กันเสียงสะท้อน`
              : `${activeAiRoleLabel} speaking · INMP441 muted`
            : isThai
              ? `${activeAiRoleLabel} กำลังพูด`
              : `${activeAiRoleLabel} is speaking`
          : isLive
            ? isMuted && !hasHardwareMic
              ? isThai
                ? "ปิดไมค์อยู่ (พิมพ์ข้อความได้)"
                : "Mic muted (typing enabled)"
              : hasHardwareMic
                ? isThai
                  ? `กำลังฟังผ่านไมค์ INMP441 (${activeMicBoardLabel})`
                  : `Listening via INMP441 (${activeMicBoardLabel})`
                : isThai
                  ? "กำลังฟังผ่านไมค์ในตัวเครื่อง"
                  : "Listening via device mic"
            : status === "error"
              ? isThai
                ? "การเชื่อมต่อขัดข้อง ลองแตะเริ่มใหม่"
                : "Connection issue"
              : esp32StartPrompt && !hasHardwareMic
                ? isThai
                  ? "ปุ่มลำโพงบ้านกดเริ่มแล้ว — แตะเพื่อเปิดไมค์"
                  : "Speaker button pressed — tap to open mic"
                : hasHardwareMic
                  ? isThai
                    ? `ไมค์ INMP441 (${activeMicBoardLabel}) พร้อมคุยกับ ${activeAiRoleLabel}`
                    : `INMP441 (${activeMicBoardLabel}) ready for ${activeAiRoleLabel}`
                  : isThai
                    ? `${activeAiRoleLabel} พร้อมคุยแล้ว (${activePersonaLabel})`
                    : `${activeAiRoleLabel} ready (${activePersonaLabel})`;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Smart Home Scene Header & Language Switch */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
            <Home className="w-3.5 h-3.5 text-rose-600 shrink-0" aria-hidden="true" />
            <span>{isThai ? "มุมมองบ้านอัจฉริยะ (Home View)" : "Smart Home View"}</span>
            {timeContext && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                  <span>{timeContext.timeString} น.</span>
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="text-rose-700 font-medium">
              {activeAiRoleLabel} ({activePersonaLabel})
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight truncate">
            {isThai ? `บ้านของ${patientName}` : `${patientName}'s Home`}
          </h1>
        </div>

        <div className="inline-flex items-center p-1 bg-white border border-slate-200/80 rounded-2xl shrink-0">
          <button
            type="button"
            onClick={() => onChangeLanguage("th")}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
              language === "th"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            ภาษาไทย
          </button>
          <button
            type="button"
            onClick={() => onChangeLanguage("en")}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
              language === "en"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            English
          </button>
        </div>
      </section>

      {/* Isolated Multi-Profile & AI Persona Switcher */}
      <section
        aria-label={isThai ? "สลับโปรไฟล์ผู้ใช้และบุคลิก AI" : "Switch Profile & AI Personality"}
        className="bg-white border border-slate-200/80 rounded-3xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 mr-1 shrink-0">
            <Users className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
            <span>{isThai ? "โปรไฟล์:" : "Profile:"}</span>
          </span>
          {publicProfiles.map((prof) => {
            const isSelected = prof.id === activeProfileId;
            return (
              <button
                key={prof.id}
                type="button"
                disabled={switchingProfile || isSelected}
                onClick={() => onSwitchProfile?.(prof.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-2xl text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                  isSelected
                    ? "bg-slate-900 text-white cursor-default"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer disabled:opacity-50"
                }`}
              >
                <span>{prof.label}</span>
                <span
                  className={`text-[10px] ${
                    isSelected ? "text-rose-200" : "text-slate-500"
                  }`}
                >
                  · {prof.aiVoiceRoleLabel}
                </span>
              </button>
            );
          })}
        </div>

        {onOpenManageProfiles && (
          <button
            type="button"
            onClick={onOpenManageProfiles}
            className="min-h-[38px] px-3 py-1.5 rounded-2xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
            <span>
              {isThai ? "เพิ่มโปรไฟล์ / ปรับบุคลิก AI" : "Manage Profiles & Persona"}
            </span>
          </button>
        )}
      </section>

      {/* Smart Home Accessory Tiles (2x2 on iPhone 13 Pro Max, 4 columns on Desktop) */}
      <section aria-label={isThai ? "แผงอุปกรณ์บ้าน" : "Home Accessories"}>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Tile 1: Hardware INMP441 Microphone (ESP32-C6 / ESP32-S3) */}
          <button
            type="button"
            onClick={() => {
              if (hasHardwareMic) {
                if (isActive) {
                  onStopSession();
                } else {
                  onStartSession();
                }
                return;
              }
              if (isActive && hasMic) {
                onToggleMute();
              } else if (!isActive) {
                onStartSession();
              }
            }}
            className={`min-h-[104px] text-left p-4 rounded-3xl border transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
              isLive && (!isMuted || hasHardwareMic) && !isHardwarePaused && !isAiPlaybackActive
                ? "bg-rose-600 border-rose-600 text-white"
                : "bg-white border-slate-200/80 text-slate-900 hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
                  isLive && (!isMuted || hasHardwareMic) && !isHardwarePaused && !isAiPlaybackActive
                    ? "bg-white/20 text-white"
                    : hasHardwareMic
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-100 text-slate-700"
                }`}
              >
                {isMuted && !hasHardwareMic ? (
                  <MicOff className="w-[18px] h-[18px]" aria-hidden="true" />
                ) : (
                  <Mic className="w-[18px] h-[18px]" aria-hidden="true" />
                )}
              </span>
              {isActive && elapsedSeconds > 0 ? (
                <span
                  className={`text-[11px] font-mono tabular-nums ${
                    isLive && (!isMuted || hasHardwareMic) && !isHardwarePaused && !isAiPlaybackActive
                      ? "text-rose-100"
                      : "text-slate-500"
                  }`}
                >
                  {formatDuration(elapsedSeconds)}
                </span>
              ) : (
                hasHardwareMic && (
                  <span
                    className={`text-[11px] font-medium ${
                      isLive && !isAiPlaybackActive ? "text-rose-100" : "text-emerald-700"
                    }`}
                  >
                    {activeMicBoardLabel}
                  </span>
                )
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">
                {hasHardwareMic
                  ? isThai
                    ? "ไมค์ INMP441"
                    : "INMP441 Mic"
                  : isThai
                    ? "ไมค์ INMP441 (รอเชื่อมต่อ)"
                    : "INMP441 (Standby)"}
              </p>
              <p
                className={`text-xs truncate mt-0.5 ${
                  isLive && (!isMuted || hasHardwareMic) && !isHardwarePaused && !isAiPlaybackActive
                    ? "text-rose-100"
                    : "text-slate-500"
                }`}
              >
                {!isActive
                  ? hasHardwareMic
                    ? isThai
                      ? "พร้อมคุยกับโนแลน (แตะเริ่ม)"
                      : "Ready (tap to talk)"
                    : isThai
                      ? "ยังไม่พบบอร์ด (แตะใช้ไมค์เครื่อง)"
                      : "No board (tap for device mic)"
                  : isMuted && !hasHardwareMic
                    ? isThai
                      ? "ปิดไมค์ชั่วคราว"
                      : "Muted (tap to open)"
                    : isAiPlaybackActive && echoSafeMode
                      ? isThai
                        ? "พักไมค์กันเสียงสะท้อน"
                        : "Paused (Echo-Safe)"
                      : hasHardwareMic
                        ? isThai
                          ? "กำลังรับเสียงเข้าโนแลน"
                          : "Streaming to Nolan"
                        : isThai
                          ? "เปิดรับเสียงอยู่"
                          : "Listening live"}
              </p>
            </div>
          </button>

          {/* Tile 2: Smart Speaker (ESP32-S3 / ESP32-C6) */}
          <button
            type="button"
            onClick={cycleSpeakerTarget}
            className={`min-h-[104px] text-left p-4 rounded-3xl border transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
              esp32OnlineCount > 0 && speakerTarget !== "browser_only"
                ? "bg-emerald-50 border-emerald-200 text-emerald-950 hover:border-emerald-300"
                : "bg-white border-slate-200/80 text-slate-900 hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
                  esp32OnlineCount > 0
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-100 text-slate-700"
                }`}
              >
                <Speaker className="w-[18px] h-[18px]" aria-hidden="true" />
              </span>
              <span
                className={`text-[11px] font-medium tabular-nums ${
                  esp32OnlineCount > 0 ? "text-emerald-700" : "text-slate-500"
                }`}
              >
                {esp32OnlineCount > 0
                  ? isThai
                    ? `${esp32OnlineCount} เครื่องออนไลน์`
                    : `${esp32OnlineCount} online`
                  : isThai
                    ? "ยังไม่ได้ต่อบอร์ด"
                    : "Web audio"}
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{speakerTargetLabel}</p>
              <p
                className={`text-xs truncate mt-0.5 ${
                  esp32OnlineCount > 0 && speakerTarget !== "browser_only"
                    ? "text-emerald-800"
                    : "text-slate-500"
                }`}
              >
                {connectedDevices.length > 0
                  ? connectedDevices
                      .map((d) => (d.boardModel === "esp32-c6" ? "ESP32-C6" : "ESP32-S3"))
                      .join(", ")
                  : isThai
                    ? "แตะเพื่อสลับช่องทางเสียง"
                    : "Tap to switch output"}
              </p>
            </div>
          </button>

          {/* Tile 3: Echo-Safe Half-Duplex Shield */}
          <button
            type="button"
            onClick={() => onToggleEchoSafe?.(!echoSafeMode)}
            className={`min-h-[104px] text-left p-4 rounded-3xl border transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
              echoSafeMode
                ? "bg-white border-slate-200/80 text-slate-900 hover:border-slate-300"
                : "bg-amber-50 border-amber-200 text-amber-950"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
                  echoSafeMode
                    ? "bg-slate-900 text-white"
                    : "bg-amber-200 text-amber-900"
                }`}
              >
                <ShieldCheck className="w-[18px] h-[18px]" aria-hidden="true" />
              </span>
              <span
                className={`text-[11px] font-medium ${
                  echoSafeMode ? "text-emerald-700" : "text-amber-800"
                }`}
              >
                {echoSafeMode
                  ? isThai
                    ? "เปิดอยู่"
                    : "ON"
                  : isThai
                    ? "ปิดอยู่"
                    : "OFF"}
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">
                {isThai ? "กันเสียงเอคโค่" : "Echo-Safe Guard"}
              </p>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {isAiPlaybackActive && echoSafeMode
                  ? isThai
                    ? "กำลังพักไมค์ขณะลำโพงพูด"
                    : "Mic paused during reply"
                  : isThai
                    ? "แตะเพื่อเปิด/ปิดโหมดกันวน"
                    : "Prevents speaker feedback"}
              </p>
            </div>
          </button>

          {/* Tile 4: Daily Routines & Care */}
          <button
            type="button"
            onClick={() => (onOpenRoutines ? onOpenRoutines() : onOpenHistory?.())}
            className="min-h-[104px] text-left p-4 rounded-3xl border bg-white border-slate-200/80 text-slate-900 hover:border-slate-300 transition-colors cursor-pointer flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="w-9 h-9 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <CalendarCheck2 className="w-[18px] h-[18px]" aria-hidden="true" />
              </span>
              <span className="text-xs font-semibold tabular-nums text-slate-700">
                {publicSummary
                  ? `${publicSummary.routinesDoneToday}/${publicSummary.routinesTotal}`
                  : "0/0"}
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">
                {isThai ? "กิจวัตรและยาวันนี้" : "Today's Routines"}
              </p>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {publicSummary && publicSummary.activeAlertsCount > 0
                  ? isThai
                    ? `มีแจ้งเตือน ${publicSummary.activeAlertsCount} รายการ`
                    : `${publicSummary.activeAlertsCount} active alerts`
                  : isThai
                    ? "แตะดูตารางยาและเช็กอิน"
                    : "View meds & schedule"}
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* Connected Hardware Nodes Strip (when ESP32-S3 or ESP32-C6 boards are online, or quick setup link) */}
      <section className="bg-white border border-slate-200/80 rounded-3xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700 min-w-0">
          <Cpu className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
          {connectedDevices.length > 0 ? (
            connectedDevices.map((dev, idx) => (
              <span key={dev.deviceId} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span aria-hidden="true" className="text-slate-300">|</span>}
                <span className="font-medium text-slate-900">{dev.deviceName}</span>
                <span className="text-slate-400">·</span>
                <span className="font-mono text-[11px] text-slate-600">
                  {dev.boardModel === "esp32-c6" ? "ESP32-C6" : "ESP32-S3"}
                </span>
                <span className="text-slate-400">·</span>
                <span className={dev.conversationActive ? "text-emerald-700 font-medium" : "text-slate-500"}>
                  {dev.conversationActive
                    ? isThai
                      ? "พร้อมพูด"
                      : "Active"
                    : isThai
                      ? "พักรอปุ่ม"
                      : "Standby"}
                </span>
              </span>
            ))
          ) : (
            <span className="text-slate-600">
              {isThai
                ? "รองรับลำโพงบ้าน ESP32-S3 และ ESP32-C6 (ใช้เสียงผ่านมือถือได้ทันทีแม้ยังไม่ต่อบอร์ด)"
                : "Supports ESP32-S3 & ESP32-C6 speakers (works on Phone audio immediately)"}
            </span>
          )}
        </div>
        {onOpenDevices && (
          <button
            type="button"
            onClick={onOpenDevices}
            className="min-h-[36px] px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isThai ? "ตั้งค่า ESP32-S3 / C6" : "Setup ESP32"}
          </button>
        )}
      </section>

      {/* Main Split Workspace: Home Controls (Left) + Conversation / Fact-Check Room (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Left Column: Focal Control Tile */}
        <section className="lg:col-span-5 bg-white border border-slate-200/80 rounded-3xl p-4 sm:p-6 space-y-4">
          {/* Status Banner */}
          <div
            className={`px-4 py-3 rounded-2xl border flex items-center justify-between gap-2 text-xs sm:text-sm ${
              isAiPlaybackActive && echoSafeMode
                ? "bg-amber-50 border-amber-200 text-amber-950"
                : isLive
                  ? "bg-rose-50 border-rose-200 text-rose-950"
                  : "bg-slate-50 border-slate-200/80 text-slate-700"
            }`}
          >
            <span className="inline-flex items-center gap-2 font-medium min-w-0">
              {isAiPlaybackActive && !isHardwarePaused ? (
                <Volume2 className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
              ) : (
                <Mic
                  className={`w-4 h-4 shrink-0 ${
                    isLive && !isHardwarePaused && !isMuted ? "text-rose-600" : "text-slate-400"
                  }`}
                  aria-hidden="true"
                />
              )}
              <span className="truncate">{statusText}</span>
            </span>
            {isActive && (
              <span className="font-mono tabular-nums text-xs text-slate-600 shrink-0">
                {formatDuration(elapsedSeconds)}
              </span>
            )}
          </div>

          {/* 1 Dominant Focal Action Button */}
          {!isActive ? (
            <button
              type="button"
              onClick={onStartSession}
              className="w-full min-h-[56px] px-5 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white text-base font-semibold inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer"
            >
              <Mic className="w-5 h-5" aria-hidden="true" />
              <span>
                {hasHardwareMic
                  ? isThai
                    ? `แตะเพื่อเริ่มคุยผ่าน INMP441 (${activeMicBoardLabel})`
                    : `Talk via INMP441 (${activeMicBoardLabel})`
                  : isThai
                    ? `แตะเพื่อเริ่มคุยกับ ${activeAiRoleLabel}`
                    : `Tap to Talk with ${activeAiRoleLabel}`}
              </span>
            </button>
          ) : (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onStopSession}
                className="w-full min-h-[56px] px-5 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white text-base font-semibold inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer"
              >
                <PhoneOff className="w-5 h-5" aria-hidden="true" />
                <span>{isThai ? "จบการสนทนา" : "End Conversation"}</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                {hasMic && (
                  <button
                    type="button"
                    onClick={onToggleMute}
                    className={`min-h-[48px] px-3 rounded-2xl border text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      isMuted
                        ? "bg-amber-50 border-amber-300 text-amber-900"
                        : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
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

                {onToggleHardwarePause && (
                  <button
                    type="button"
                    onClick={() => onToggleHardwarePause(!isHardwarePaused)}
                    className={`min-h-[48px] px-3 rounded-2xl border text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      isHardwarePaused
                        ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                        : "bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100"
                    }`}
                  >
                    {isHardwarePaused ? (
                      <>
                        <Play className="w-4 h-4" aria-hidden="true" />
                        <span>{isThai ? "คุยต่อ" : "Resume"}</span>
                      </>
                    ) : (
                      <>
                        <Pause className="w-4 h-4" aria-hidden="true" />
                        <span>{isThai ? "พักชั่วคราว" : "Pause"}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Secondary Home Shortcuts */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRightMode(rightMode === "factcheck" ? "chat" : "factcheck")}
              className={`min-h-[46px] px-3 rounded-2xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                rightMode === "factcheck"
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800"
              }`}
            >
              <SearchCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {rightMode === "factcheck"
                  ? isThai
                    ? "กลับหน้าคุย"
                    : "Back to Chat"
                  : isThai
                    ? "ตรวจข่าวจริง/ปลอม"
                    : "Fact-Checker"}
              </span>
            </button>

            {isLive && onSparkTopic ? (
              <button
                type="button"
                onClick={onSparkTopic}
                disabled={isThinking}
                className="min-h-[46px] px-3 rounded-2xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{isThai ? "ชวนคุยเรื่องที่ชอบ" : "Spark Topic"}</span>
              </button>
            ) : (
              onOpenHistory && (
                <button
                  type="button"
                  onClick={onOpenHistory}
                  className="min-h-[46px] px-3 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  {isThai ? "ดูสรุปประจำวัน" : "Daily Summary"}
                </button>
              )
            )}
          </div>

          {/* Emergency SOS & Voice Cue Button */}
          <div className="pt-2 border-t border-slate-200/80 space-y-2">
            <button
              type="button"
              onPointerDown={handleSosBtnDown}
              onPointerUp={handleSosBtnUp}
              onPointerCancel={handleSosBtnUp}
              onPointerLeave={cancelSosHold}
              className={`w-full min-h-[52px] px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer select-none touch-none ${
                sosHoldMs > 0
                  ? "bg-red-700 border-red-700 text-white"
                  : "bg-red-50 border-red-200 hover:bg-red-100 text-red-800"
              }`}
            >
              <Siren className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {sosHoldMs > 0
                  ? isThai
                    ? `กดค้างฉุกเฉิน ${(sosHoldMs / 1000).toFixed(1)} / 3.0 วิ...`
                    : `Holding SOS ${(sosHoldMs / 1000).toFixed(1)} / 3.0s...`
                  : isThai
                    ? "กดค้าง 3 วินาที: ไซเรนฉุกเฉิน SOS"
                    : "Hold 3 Seconds: Emergency SOS Siren"}
              </span>
            </button>
            {sosHoldMs > 0 && (
              <div className="w-full h-2 bg-red-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-red-600 transition-all duration-75"
                  style={{ width: `${Math.min(100, (sosHoldMs / 3000) * 100)}%` }}
                />
              </div>
            )}
            {sosCueLabel && (
              <p className="text-xs text-center font-medium text-slate-600">{sosCueLabel}</p>
            )}
          </div>

          {errorMessage && (
            <div role="alert" className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800">
              {errorMessage}
            </div>
          )}

          {fallbackNotice && (
            <div
              role="status"
              className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2"
            >
              <span>{fallbackNotice}</span>
              <button
                type="button"
                onClick={onDismissFallbackNotice}
                className="min-h-[36px] px-2 text-amber-900 underline shrink-0 cursor-pointer"
              >
                {isThai ? "ปิด" : "Dismiss"}
              </button>
            </div>
          )}

          {micWarning && (
            <div role="status" className="p-3.5 rounded-2xl bg-slate-100 border border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
              <span>{micWarning}</span>
              {isActive && !hasMic && (
                <button
                  type="button"
                  onClick={onStartSession}
                  className="min-h-[36px] px-3 py-1 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer shrink-0"
                >
                  {isThai ? "แตะเปิดไมค์ iPhone" : "Enable Mic"}
                </button>
              )}
            </div>
          )}
        </section>

        {/* Right Column: Live Conversation & Fact-Checker */}
        <section className="lg:col-span-7 bg-white border border-slate-200/80 rounded-3xl flex flex-col min-h-[420px] sm:min-h-[520px] max-h-[78vh]">
          <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-2">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-2xl">
              <button
                type="button"
                onClick={() => setRightMode("chat")}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  rightMode === "chat"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {isThai ? "สนทนาโต้ตอบ 2 ทาง" : "Live Chat"}
              </button>
              <button
                type="button"
                onClick={() => setRightMode("factcheck")}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                  rightMode === "factcheck"
                    ? "bg-white text-rose-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <SearchCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isThai ? "AI ตรวจข่าวปลอม" : "Fact-Check"}</span>
              </button>
            </div>

            {rightMode === "chat" && transcript.length > 0 && (
              <button
                type="button"
                onClick={onClearTranscript}
                className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs text-slate-600 inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isThai ? "ล้างหน้าจอ" : "Clear"}</span>
              </button>
            )}
          </div>

          {rightMode === "chat" ? (
            <>
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                {transcript.length === 0 ? (
                  <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center space-y-4 text-slate-500">
                    <div className="space-y-1.5 max-w-md">
                      <p className="text-base font-semibold text-slate-900">
                        {isThai
                          ? "พร้อมชวนคุย ทบทวนความจำ และดูแลผู้สูงอายุ 65+"
                          : "Ready for 65+ interactive conversation & memory care"}
                      </p>
                      <p className="text-xs sm:text-sm leading-relaxed text-slate-500">
                        {isThai
                          ? "กดปุ่มบน ESP32-C6 หรือแตะ “เริ่มคุย” เพื่อให้น้องอุ่นใจ (โนแลน) พูดทักทายทันที แล้วพูดคุยโต้ตอบผ่านไมโครโฟน INMP441 บนบอร์ดได้เลย โดยไม่ต้องต่อไมค์บลูทูธ"
                          : "Press the ESP32-C6 button or tap Start so Ounjai speaks immediately and listens directly through the INMP441 microphone."}
                      </p>
                    </div>
                    <div className="w-full max-w-md space-y-2 text-left">
                      {prompts.map((p) => (
                        <button
                          key={p}
                          type="button"
                          disabled={!isLive}
                          onClick={() => onSendText(p)}
                          className="w-full min-h-[44px] text-left px-4 py-2.5 rounded-2xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-xs sm:text-sm text-slate-700 disabled:opacity-45 disabled:pointer-events-none transition-colors cursor-pointer"
                        >
                          {p}
                        </button>
                      ))}
                    </div>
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
                            <span>
                              {isThai ? "ผลตรวจข่าวจากน้องอุ่นใจ" : "Ounjai Verified Fact-Check"}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {new Date(entry.timestamp).toLocaleTimeString(
                                isThai ? "th-TH" : "en-US",
                                { hour: "2-digit", minute: "2-digit" }
                              )}
                            </span>
                          </div>
                          <div className={`w-full max-w-[96%] rounded-3xl border p-4 space-y-3 ${visual.boxClass}`}>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className={`inline-flex items-center gap-2 text-sm font-semibold ${visual.labelClass}`}>
                                <VerdictIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>{isThai ? fc.verdictLabelTh : fc.verdictLabelEn}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => void playFactCheckAudio(fc)}
                                className="min-h-[38px] px-3 py-1 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                              >
                                {readingId === fc.id ? (
                                  <>
                                    <Square className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                                    <span>{isThai ? "หยุดฟัง" : "Stop"}</span>
                                  </>
                                ) : (
                                  <>
                                    <Volume2 className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                                    <span>{isThai ? "ฟังซ้ำ" : "Replay"}</span>
                                  </>
                                )}
                              </button>
                            </div>

                            <div className="bg-white/90 rounded-2xl p-3.5 space-y-2 border border-slate-200/70">
                              <p className="text-sm text-slate-900 leading-relaxed font-medium">
                                {fc.simpleSummaryForElder}
                              </p>
                              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed pt-1.5 border-t border-slate-200/70">
                                <span className="font-semibold text-slate-900">
                                  {isThai ? "เหตุผล: " : "Why: "}
                                </span>
                                {fc.detailedReasoning}
                              </p>
                              <p className="text-xs sm:text-sm text-slate-800 leading-relaxed pt-1.5 border-t border-slate-200/70">
                                <span className="font-semibold text-slate-900">
                                  {isThai ? "คำแนะนำ: " : "Safety advice: "}
                                </span>
                                {fc.elderSafetyAdvice}
                              </p>
                            </div>

                            <div className="space-y-1 text-xs text-slate-700">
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
                                      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                      <span>
                                        {src.agencyOrOutlet
                                          ? `${src.agencyOrOutlet}: ${src.title}`
                                          : src.title}
                                      </span>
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
                              ? patientName
                              : activeAiRoleLabel}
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
                          className={`max-w-[88%] rounded-3xl px-4 py-3 text-[15px] leading-relaxed ${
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
                    <span className="text-xs text-slate-500">
                      {isThai ? "น้องอุ่นใจกำลังเรียบเรียงคำตอบ..." : "Ounjai is thinking..."}
                    </span>
                  </div>
                )}
                <div ref={chatBottomRef} />
              </div>

              <form
                onSubmit={handleSubmit}
                className="p-3.5 sm:p-4 border-t border-slate-200/80 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={!isLive}
                  placeholder={
                    isLive
                      ? isThai
                        ? "พิมพ์คุยหรือถามน้องอุ่นใจได้ที่นี่..."
                        : "Type a message for Ounjai..."
                      : isThai
                        ? "แตะเริ่มคุยด้านซ้ายก่อนพิมพ์..."
                        : "Tap Start first to type..."
                  }
                  className="flex-1 min-w-0 h-12 px-4 rounded-2xl bg-slate-50 border border-slate-200 text-base text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-rose-500 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!isLive || !draft.trim()}
                  className="h-12 px-5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer shrink-0 transition-colors"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>{isThai ? "ส่ง" : "Send"}</span>
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900">
                  {isThai
                    ? "ตรวจข่าวจริง/ปลอม และลิงก์น่าสงสัย"
                    : "AI Fact-Checker & Scam Detection"}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {isThai
                    ? "เช็กข้อความจากไลน์ ข่าวแชร์ หรือ SMS น่าสงสัยเทียบกับแหล่งข่าวหลักและหน่วยงานรัฐ พร้อมอธิบายเหตุผลด้วยคำเข้าใจง่าย"
                    : "Cross-checks forwarded messages, health claims, and suspicious SMS with trusted news and official agencies."}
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
                      ? "วางข้อความจากไลน์ ข่าวแชร์ หรือ SMS ที่สงสัยที่นี่..."
                      : "Paste forwarded message, health claim, or suspicious SMS here..."
                  }
                  className="w-full p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-base text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-rose-500"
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
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs text-slate-700 cursor-pointer disabled:opacity-50"
                      >
                        {ex.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="submit"
                    disabled={checkingFact || !claimInput.trim()}
                    className="min-h-[44px] px-5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-45 shrink-0 transition-colors"
                  >
                    <SearchCheck className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {checkingFact
                        ? isThai
                          ? "กำลังตรวจสอบ..."
                          : "Checking..."
                        : isThai
                          ? "ตรวจสอบความจริง"
                          : "Verify Claim"}
                    </span>
                  </button>
                </div>
              </form>

              {factError && (
                <div role="alert" className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800">
                  {factError}
                </div>
              )}

              {activeFactResult && (
                <div
                  className={`p-4 sm:p-5 rounded-3xl border space-y-4 ${
                    getVerdictVisual(activeFactResult.verdict).boxClass
                  }`}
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
                              {isThai
                                ? activeFactResult.verdictLabelTh
                                : activeFactResult.verdictLabelEn}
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
                          className="min-h-[44px] px-4 py-2 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          {readingId === activeFactResult.id ? (
                            <>
                              <Square className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                              <span>{isThai ? "หยุดเสียงอ่าน" : "Stop Audio"}</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                              <span>{isThai ? "ฟังเสียงอธิบาย" : "Listen"}</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })()}

                  <div className="bg-white/85 rounded-2xl p-4 space-y-3 border border-slate-200/70">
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
                        {isThai ? "เหตุผลอย่างละเอียด" : "Detailed Reasoning"}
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
                        {isThai ? "คำแนะนำเพื่อความปลอดภัย" : "Safety Advice"}
                      </p>
                      <p className="text-xs sm:text-sm text-slate-800 leading-relaxed font-medium">
                        {activeFactResult.elderSafetyAdvice}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <p className="font-semibold text-slate-800">
                      {isThai ? "แหล่งข่าวและหน่วยงานอ้างอิง:" : "Sources Checked:"}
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
                            <span>
                              {src.agencyOrOutlet ? `${src.agencyOrOutlet}: ${src.title}` : src.title}
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {sessionFactChecks.length > 0 && (
                <div className="pt-4 border-t border-slate-200/80 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {isThai
                        ? `ประวัติตรวจข่าวรอบนี้ (${sessionFactChecks.length} รายการ)`
                        : `Checked in This Session (${sessionFactChecks.length})`}
                    </span>
                    {onOpenHistory && (
                      <button
                        type="button"
                        onClick={onOpenHistory}
                        className="text-rose-700 hover:underline font-medium cursor-pointer"
                      >
                        {isThai ? "ดูประวัติทั้งหมด" : "View Archive"}
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl bg-slate-50/50">
                    {sessionFactChecks.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setActiveFactResult(item)}
                        className="w-full min-h-[48px] text-left px-4 py-3 hover:bg-white transition-colors cursor-pointer space-y-1"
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
    </div>
  );
}
