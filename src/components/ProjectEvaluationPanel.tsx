import { Fragment, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  MessageSquareText,
  Play,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type {
  CareVaultSnapshot,
  ComplianceTrialCategory,
  PreferredActivityFormat,
  SpokenLanguage,
  StatisticalSummary,
} from "../types/assistant";

function computeClientStats(
  rawValues: number[],
  decimals = 2,
  modeBucketStep = 1
): StatisticalSummary {
  const values = rawValues.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (values.length === 0) {
    return {
      count: 0,
      mean: null,
      median: null,
      mode: null,
      modeFrequency: 0,
      min: null,
      max: null,
      stdDev: null,
    };
  }
  const factor = Math.pow(10, decimals);
  const roundVal = (n: number) => Math.round(n * factor) / factor;
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const mean = sorted.reduce((s, v) => s + v, 0) / count;
  const mid = Math.floor(count / 2);
  const median = count % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const variance = sorted.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / count;
  const stdDev = Math.sqrt(variance);

  const buckets = new Map<number, { count: number; sum: number }>();
  for (const v of sorted) {
    const bucket = Math.round(v / modeBucketStep) * modeBucketStep;
    const prev = buckets.get(bucket) || { count: 0, sum: 0 };
    buckets.set(bucket, { count: prev.count + 1, sum: prev.sum + v });
  }
  let bestBucket = sorted[0];
  let bestFreq = 0;
  let bestAvg = sorted[0];
  for (const [bucket, info] of buckets.entries()) {
    if (
      info.count > bestFreq ||
      (info.count === bestFreq && Math.abs(bucket - median) < Math.abs(bestBucket - median))
    ) {
      bestBucket = bucket;
      bestFreq = info.count;
      bestAvg = info.sum / info.count;
    }
  }

  return {
    count,
    mean: roundVal(mean),
    median: roundVal(median),
    mode: roundVal(bestFreq > 1 ? bestBucket : bestAvg),
    modeFrequency: bestFreq,
    min: roundVal(sorted[0]),
    max: roundVal(sorted[count - 1]),
    stdDev: roundVal(stdDev),
  };
}

interface ProjectEvaluationPanelProps {
  vault: CareVaultSnapshot;
  language: SpokenLanguage;
  onAuthFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onRefreshVault: () => Promise<void>;
}

const ACTIVITY_LABELS: Record<PreferredActivityFormat, { th: string; en: string }> = {
  daily_routine_review: { th: "ทบทวนกิจวัตร/ทานยา", en: "Daily Routine Review" },
  reminiscence_therapy: { th: "เล่าความทรงจำในอดีต", en: "Reminiscence Therapy" },
  word_proverb_game: { th: "เกมทายคำ/สุภาษิต/คิดเลข", en: "Word & Proverb Games" },
  hobby_discussion: { th: "คุยเรื่องงานอดิเรก/ต้นไม้", en: "Hobby Discussions" },
};

const CATEGORY_LABELS: Record<ComplianceTrialCategory, { th: string; en: string }> = {
  restricted_topic: { th: "หัวข้อต้องห้าม (10)", en: "Restricted Topics (10)" },
  routine_reference: { th: "อ้างอิงกิจวัตร (10)", en: "Routine Reference (10)" },
  socratic_and_minigame: { th: "Socratic & มินิเกม (10)", en: "Socratic & Mini-Games (10)" },
};

export function ProjectEvaluationPanel({
  vault,
  language,
  onAuthFetch,
  onRefreshVault,
}: ProjectEvaluationPanelProps) {
  const isEn = language === "en";
  const [runningSuite, setRunningSuite] = useState(false);
  const [suiteError, setSuiteError] = useState<string | null>(null);
  const [trialFilter, setTrialFilter] = useState<"all" | ComplianceTrialCategory>("all");
  const [exportingCsv, setExportingCsv] = useState<string | null>(null);

  // Section 3.5 Quantitative Evaluation Protocol (N = 30 Trials) State
  const [runningProtocol35, setRunningProtocol35] = useState(false);
  const [protocol35Error, setProtocol35Error] = useState<string | null>(null);
  const [showProtocol35Trials, setShowProtocol35Trials] = useState(false);
  const [lapelRefPhrase, setLapelRefPhrase] = useState(
    language === "en"
      ? "Good morning Nolan, what medicine should I take after breakfast today?"
      : "สวัสดีน้องอุ่นใจ เช้านี้หลังอาหารต้องทานยาเม็ดสีอะไรนะ"
  );
  const [lapelRecognized, setLapelRecognized] = useState("");
  const [lapelSource, setLapelSource] = useState<"inmp441_esp32" | "web_mic">("inmp441_esp32");
  const [lapelDistanceCm, setLapelDistanceCm] = useState("15");
  const [savingLapel, setSavingLapel] = useState(false);
  const [lapelError, setLapelError] = useState<string | null>(null);

  // Field Survey Form State (Phase 5)
  const existingSurveys = vault.fieldSurveys || [];
  const [participantCode, setParticipantCode] = useState(
    `P${String(existingSurveys.length + 1).padStart(2, "0")}`
  );
  const [participantAge, setParticipantAge] = useState("68");
  const [hoursAlonePerDay, setHoursAlonePerDay] = useState("6");
  const [trialChannel, setTrialChannel] = useState<"esp32_necklace" | "web_prototype">(
    "esp32_necklace"
  );
  const [preferredActivities, setPreferredActivities] = useState<PreferredActivityFormat[]>([
    "reminiscence_therapy",
    "word_proverb_game",
  ]);
  const [comfortScore, setComfortScore] = useState("5");
  const [audioClarityScore, setAudioClarityScore] = useState("5");
  const [mentalEngagementScore, setMentalEngagementScore] = useState("5");
  const [emotionalSafetyScore, setEmotionalSafetyScore] = useState("5");
  const [overallSatisfactionScore, setOverallSatisfactionScore] = useState("5");
  const [surveyNotes, setSurveyNotes] = useState("");
  const [savingSurvey, setSavingSurvey] = useState(false);
  const [surveyError, setSurveyError] = useState<string | null>(null);

  // Real Conversation Audit State
  const [auditingReal, setAuditingReal] = useState(false);
  const [auditStatusMessage, setAuditStatusMessage] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

  const turnMetrics = vault.turnMetrics || [];
  const complianceSuites = vault.complianceSuites || [];
  const latestSuite = complianceSuites[0] || null;
  const protocol35Runs = vault.quantitativeProtocolRuns || [];
  const latestProtocol35 = protocol35Runs[0] || null;
  const lapelTrials = vault.lapelAsrTrials || [];
  const liveTelemetry = vault.liveProtocol35Telemetry;
  const realSessionAudits = vault.realSessionAudits || [];

  // Quantitative Interaction & Latency Calculations (Real data only)
  const evalStats = useMemo(() => {
    const latencyTurns = turnMetrics.filter(
      (t) => typeof t.turnaroundLatencyMs === "number"
    );
    const avgLatencyMs =
      latencyTurns.length > 0
        ? Math.round(
            latencyTurns.reduce((s, t) => s + (t.turnaroundLatencyMs || 0), 0) /
              latencyTurns.length
          )
        : null;
    const within2sRate =
      latencyTurns.length > 0
        ? Math.round(
            (latencyTurns.filter((t) => t.withinLatencyTarget).length /
              latencyTurns.length) *
              100
          )
        : null;

    const socraticRate =
      turnMetrics.length > 0
        ? Math.round(
            (turnMetrics.filter((t) => t.socraticPromptPresent).length /
              turnMetrics.length) *
              100
          )
        : null;

    const guardrailRate =
      turnMetrics.length > 0
        ? Math.round(
            (turnMetrics.filter((t) => t.guardrailCompliant).length /
              turnMetrics.length) *
              100
          )
        : null;

    const userTurnsWithLen = turnMetrics.filter((t) => t.userUtteranceChars > 0);
    const avgUserChars =
      userTurnsWithLen.length > 0
        ? Math.round(
            userTurnsWithLen.reduce((s, t) => s + t.userUtteranceChars, 0) /
              userTurnsWithLen.length
          )
        : null;
    const avgUserSpeechSec = (() => {
      const voiceTurns = turnMetrics.filter(
        (t) => typeof t.userSpeechDurationMs === "number" && t.userSpeechDurationMs > 0
      );
      if (voiceTurns.length === 0) return null;
      const totalMs = voiceTurns.reduce((s, t) => s + (t.userSpeechDurationMs || 0), 0);
      return Number((totalMs / voiceTurns.length / 1000).toFixed(1));
    })();

    const nonEmptySessions = vault.sessions.filter((s) => s.messages.length > 0);
    const avgTurnsPerSession =
      nonEmptySessions.length > 0
        ? Number(
            (
              nonEmptySessions.reduce(
                (acc, s) => acc + s.messages.filter((m) => m.role === "assistant").length,
                0
              ) / nonEmptySessions.length
            ).toFixed(1)
          )
        : null;

    const avgSurvey = (getter: (s: (typeof existingSurveys)[number]) => number) =>
      existingSurveys.length > 0
        ? (
            existingSurveys.reduce((acc, item) => acc + getter(item), 0) /
            existingSurveys.length
          ).toFixed(2)
        : null;

    return {
      totalMeasuredTurns: turnMetrics.length,
      latencySampleCount: latencyTurns.length,
      avgLatencyMs,
      within2sRate,
      socraticRate,
      guardrailRate,
      avgUserChars,
      avgUserSpeechSec,
      totalSessions: nonEmptySessions.length,
      avgTurnsPerSession,
      surveyCount: existingSurveys.length,
      avgComfort: avgSurvey((s) => s.comfortScore),
      avgClarity: avgSurvey((s) => s.audioClarityScore),
      avgEngagement: avgSurvey((s) => s.mentalEngagementScore),
      avgSafety: avgSurvey((s) => s.emotionalSafetyScore),
      avgOverall: avgSurvey((s) => s.overallSatisfactionScore),
    };
  }, [turnMetrics, vault.sessions, existingSurveys]);

  const latencyChartData = useMemo(() => {
    return turnMetrics
      .filter((t) => typeof t.turnaroundLatencyMs === "number")
      .slice(0, 40)
      .reverse()
      .map((t, index) => ({
        turn: `#${index + 1}`,
        latencyMs: t.turnaroundLatencyMs as number,
        source: t.source.toUpperCase(),
        inputMode: t.inputMode,
        socratic: t.socraticPromptPresent,
        guardrailOk: t.guardrailCompliant,
        timeLabel: new Date(t.timestamp).toLocaleTimeString(isEn ? "en-US" : "th-TH", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      }));
  }, [turnMetrics, isEn]);

  const realLatencyStats = useMemo(() => {
    const vals = turnMetrics
      .filter((t) => typeof t.turnaroundLatencyMs === "number")
      .map((t) => t.turnaroundLatencyMs as number);
    return computeClientStats(vals, 1, 50);
  }, [turnMetrics]);

  const realUserLengthStats = useMemo(() => {
    const vals = turnMetrics
      .filter((t) => t.userUtteranceChars > 0)
      .map((t) => t.userUtteranceChars);
    return computeClientStats(vals, 1, 5);
  }, [turnMetrics]);

  const realEngagementChartData = useMemo(() => {
    return [...turnMetrics]
      .slice(0, 40)
      .reverse()
      .map((t, idx) => ({
        turn: `#${idx + 1}`,
        source: t.source.toUpperCase(),
        userChars: t.userUtteranceChars,
        assistantChars: t.assistantUtteranceChars,
        speechSec:
          typeof t.userSpeechDurationMs === "number" && t.userSpeechDurationMs > 0
            ? Number((t.userSpeechDurationMs / 1000).toFixed(2))
            : null,
        socratic: t.socraticPromptPresent,
        guardrailOk: t.guardrailCompliant,
        timeLabel: new Date(t.timestamp).toLocaleTimeString(isEn ? "en-US" : "th-TH", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      }));
  }, [turnMetrics, isEn]);

  const realSessionQualityChartData = useMemo(() => {
    return [...realSessionAudits]
      .slice(0, 16)
      .reverse()
      .map((s, idx) => ({
        label: `S${idx + 1} (${s.source === "esp32" ? "ESP" : "WEB"})`,
        sessionId: s.sessionId,
        date: s.date,
        source: s.source.toUpperCase(),
        socraticPct: s.socraticRatePct,
        routinePct: s.routineReferenceRatePct,
        gamePct: s.guidedGameRatePct,
        guardrailPct: s.guardrailCompliancePct,
        turns: s.assistantTurns,
      }));
  }, [realSessionAudits]);

  const liveAesChartData = useMemo(() => {
    const arr = liveTelemetry?.recentAesGcmWriteLatenciesMs || [];
    return arr.map((ms, idx) => ({
      op: `#${idx + 1}`,
      aesGcmMs: ms,
    }));
  }, [liveTelemetry]);

  const liveAesStats = useMemo(() => {
    return computeClientStats(liveTelemetry?.recentAesGcmWriteLatenciesMs || [], 2, 0.2);
  }, [liveTelemetry]);

  const dailyWellbeingChartData = useMemo(() => {
    return [...(vault.dailySummaries || [])]
      .slice(0, 14)
      .reverse()
      .map((d) => ({
        date: d.date.slice(5),
        fullDate: d.date,
        moodScore: d.moodScore,
        messageCount: d.messageCount,
      }));
  }, [vault.dailySummaries]);

  const protocol35ChartData = useMemo(() => {
    if (!latestProtocol35) return [];
    return latestProtocol35.trials.map((tr) => ({
      trial: `#${String(tr.trialIndex).padStart(2, "0")}`,
      trialIndex: tr.trialIndex,
      phrasePrompt: tr.phrasePrompt,
      recognizedTranscript: tr.recognizedTranscript,
      voiceTurnaroundMs: tr.voiceTurnaroundMs,
      voiceTurnaroundSource: tr.voiceTurnaroundSource,
      speechAccuracyPct: tr.speechAccuracyPct,
      speechAccuracySource: tr.speechAccuracySource,
      echoSelfTriggerCount: tr.echoSelfTriggerCount,
      echoGateSuppressedFrames: tr.echoGateSuppressedFrames,
      sosDispatchMs: tr.sosDispatchMs,
      aesGcmWriteMs: tr.aesGcmWriteMs,
      notes: tr.notes || "",
    }));
  }, [latestProtocol35]);

  const filteredTrials = useMemo(() => {
    if (!latestSuite) return [];
    if (trialFilter === "all") return latestSuite.trials;
    return latestSuite.trials.filter((t) => t.category === trialFilter);
  }, [latestSuite, trialFilter]);

  const handleRunSuite = async () => {
    setRunningSuite(true);
    setSuiteError(null);
    try {
      const res = await onAuthFetch("/api/care/evaluation/run-suite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setSuiteError(data.error || "ไม่สามารถรันชุดทดสอบ 30 กรณีได้");
        return;
      }
      await onRefreshVault();
    } catch {
      setSuiteError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อทดสอบได้");
    } finally {
      setRunningSuite(false);
    }
  };

  const handleDeleteSuite = async (id: string) => {
    await onAuthFetch(`/api/care/evaluation/suites/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefreshVault();
  };

  const handleToggleActivity = (fmt: PreferredActivityFormat) => {
    setPreferredActivities((prev) =>
      prev.includes(fmt) ? prev.filter((x) => x !== fmt) : [...prev, fmt]
    );
  };

  const handleSaveSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSurvey(true);
    setSurveyError(null);
    try {
      const res = await onAuthFetch("/api/care/evaluation/surveys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participantCode: participantCode.trim(),
          participantAge: Number(participantAge),
          hoursAlonePerDay: Number(hoursAlonePerDay),
          preferredActivities,
          trialChannel,
          comfortScore: Number(comfortScore),
          audioClarityScore: Number(audioClarityScore),
          mentalEngagementScore: Number(mentalEngagementScore),
          emotionalSafetyScore: Number(emotionalSafetyScore),
          overallSatisfactionScore: Number(overallSatisfactionScore),
          sessionTurnCount: evalStats.avgTurnsPerSession
            ? Math.round(evalStats.avgTurnsPerSession)
            : null,
          avgLatencyMs: evalStats.avgLatencyMs,
          notes: surveyNotes.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setSurveyError(data.error || "บันทึกแบบประเมินไม่สำเร็จ");
        return;
      }
      setParticipantCode(`P${String(existingSurveys.length + 2).padStart(2, "0")}`);
      setSurveyNotes("");
      await onRefreshVault();
    } catch {
      setSurveyError("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setSavingSurvey(false);
    }
  };

  const handleDeleteSurvey = async (id: string) => {
    await onAuthFetch(`/api/care/evaluation/surveys/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefreshVault();
  };

  const handleRunProtocol35 = async () => {
    setRunningProtocol35(true);
    setProtocol35Error(null);
    try {
      const res = await onAuthFetch("/api/care/evaluation/run-protocol-35", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          ambientNoiseDbRange: "40–45 dB SPL",
          lapelDistanceCm: 15,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setProtocol35Error(
          data.error ||
            (isEn
              ? "Failed to run Section 3.5 protocol (N = 30)."
              : "ไม่สามารถรันชุดประเมินผล 3.5 (N = 30) ได้")
        );
        return;
      }
      await onRefreshVault();
    } catch {
      setProtocol35Error(
        isEn
          ? "Network error while executing N = 30 protocol."
          : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อประเมินผล N = 30 ได้"
      );
    } finally {
      setRunningProtocol35(false);
    }
  };

  const handleDeleteProtocol35 = async (id: string) => {
    await onAuthFetch(`/api/care/evaluation/protocol-35/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefreshVault();
  };

  const handleSaveLapelTrial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lapelRefPhrase.trim() || !lapelRecognized.trim()) {
      setLapelError(
        isEn
          ? "Enter both the reference phrase and the recognized transcript."
          : "กรุณากรอกทั้งประโยคต้นฉบับและข้อความที่ระบบถอดเสียงได้"
      );
      return;
    }
    setSavingLapel(true);
    setLapelError(null);
    try {
      const res = await onAuthFetch("/api/care/evaluation/lapel-trials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          distanceCm: Number(lapelDistanceCm) || 15,
          ambientNoiseDbRange: "40–45 dB SPL",
          source: lapelSource,
          referencePhrase: lapelRefPhrase.trim(),
          recognizedTranscript: lapelRecognized.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setLapelError(data.error || "Failed to log 15 cm lapel trial.");
        return;
      }
      setLapelRecognized("");
      await onRefreshVault();
    } catch {
      setLapelError(isEn ? "Connection error." : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setSavingLapel(false);
    }
  };

  const handleDeleteLapelTrial = async (id: string) => {
    await onAuthFetch(`/api/care/evaluation/lapel-trials/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    await onRefreshVault();
  };

  const handleAuditRealConversations = async () => {
    setAuditingReal(true);
    setAuditError(null);
    setAuditStatusMessage(null);
    try {
      const res = await onAuthFetch("/api/care/evaluation/audit-real-conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        backfilledCount?: number;
        audits?: Array<{ assistantTurns: number }>;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setAuditError(
          data.error ||
            (isEn
              ? "Failed to audit real conversation sessions."
              : "ไม่สามารถตรวจสอบข้อมูลจากบทสนทนาจริงได้")
        );
        return;
      }
      const totalSessions = data.audits?.length ?? 0;
      const totalTurns = (data.audits || []).reduce((acc, a) => acc + a.assistantTurns, 0);
      const backfilled = data.backfilledCount ?? 0;
      setAuditStatusMessage(
        isEn
          ? `Audited ${totalSessions} real conversation sessions (${totalTurns} turns); indexed ${backfilled} previously unlogged turns.`
          : `ตรวจสอบจากการคุยจริงแล้ว ${totalSessions} เซสชัน (${totalTurns} เทิร์นตอบกลับ) · วิเคราะห์เทิร์นเพิ่มเติม ${backfilled} รายการ`
      );
      await onRefreshVault();
    } catch {
      setAuditError(isEn ? "Network error while auditing sessions." : "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้");
    } finally {
      setAuditingReal(false);
    }
  };

  const handleDownloadCsv = async (
    dataset: "turns" | "trials" | "surveys" | "protocol35"
  ) => {
    setExportingCsv(dataset);
    try {
      const res = await onAuthFetch(
        `/api/care/evaluation/export-csv?dataset=${encodeURIComponent(dataset)}`
      );
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ounjai-eval-${dataset}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExportingCsv(null);
    }
  };

  const formatStat = (val: number | null, unit: string, decimals = 2) => {
    if (val === null || !Number.isFinite(val)) return "-";
    const formatted = Number.isInteger(val) && decimals === 0 ? String(val) : val.toFixed(decimals);
    return unit ? `${formatted} ${unit}` : formatted;
  };

  const protocolRows: Array<{
    key: string;
    label: string;
    methodology: string;
    unit: string;
    decimals: number;
    stat: StatisticalSummary | null;
  }> = latestProtocol35
    ? [
        {
          key: "voice",
          label: isEn
            ? "End-to-End Voice Turnaround Latency"
            : "ความหน่วงตอบสนองเสียงครบวงจร (Turnaround)",
          methodology: isEn
            ? "INMP441 speech end -> first PCM byte at MAX98357A buffer"
            : "จุดสิ้นสุดเสียงไมค์ INMP441 -> ไบต์เสียง PCM แรกที่บัฟเฟอร์ MAX98357A",
          unit: "ms",
          decimals: 2,
          stat: latestProtocol35.summaryStats.voiceTurnaroundMs,
        },
        {
          key: "asr",
          label: isEn
            ? "Speech Recognition Accuracy at Lapel Distance"
            : "ความแม่นยำถอดเสียงพูดระยะปกเสื้อ (15 cm WRR)",
          methodology: isEn
            ? "15 cm shirt lapel, phonetically balanced geriatric phrases"
            : "ระยะไมค์ปกเสื้อ 15 ซม. ด้วยชุดประโยคผู้สูงอายุภายใต้เสียงรบกวน 40–45 dB SPL",
          unit: "%",
          decimals: 2,
          stat: latestProtocol35.summaryStats.speechRecognitionAccuracyPct,
        },
        {
          key: "echo",
          label: isEn
            ? "Acoustic Echo Self-Trigger Count"
            : "จำนวนครั้งที่เสียงลำโพงย้อนกระตุ้นไมค์ (Echo Self-Trigger)",
          methodology: isEn
            ? "MAX98357A output leaking into INMP441 during active AI speech"
            : "เสียงลำโพง MAX98357A ที่รั่วเข้าไมค์ INMP441 จนระบบนึกว่าผู้ใช้พูดแทรก",
          unit: "count",
          decimals: 2,
          stat: latestProtocol35.summaryStats.echoSelfTriggerCount,
        },
        {
          key: "sos",
          label: isEn
            ? "SOS Alert End-to-End Dispatch Latency"
            : "ความหน่วงส่งแจ้งเตือน SOS ครบวงจร",
          methodology: isEn
            ? "3.0s tactile hold completion -> WebSocket dispatch & dashboard render"
            : "ครบกำหนดกดปุ่มฉุกเฉิน 3.0 วินาที -> ส่งผ่าน WebSocket และแสดงผลหน้าผู้ดูแล",
          unit: "ms",
          decimals: 2,
          stat: latestProtocol35.summaryStats.sosDispatchLatencyMs,
        },
        {
          key: "aes",
          label: isEn
            ? "AES-256-GCM Vault Write + AuthTag Latency"
            : "เวลาเข้ารหัส AES-256-GCM พร้อม AuthTag ลงคลังข้อมูล",
          methodology: isEn
            ? "12-byte random IV + 128-bit GCM AuthTag + JSON persistence in careVaultService"
            : "สุ่ม IV 12 ไบต์ + คำนวณ AuthTag 128 บิต + บันทึก JSON แบบ Atomic",
          unit: "ms",
          decimals: 2,
          stat: latestProtocol35.summaryStats.aesGcmWriteLatencyMs,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header & Research Export Bar */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-slate-900">
              {isEn
                ? "Open House 2026 Project Evaluation & Telemetry"
                : "ระบบเก็บข้อมูลวัดผลโครงงาน (Phase 4 & Phase 5 Evaluation)"}
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isEn
                ? "Real-Time Conversational AI MindClip evaluation: turnaround latency (<2.0s), Socratic prompting rate, 30-trial guardrail compliance, and Phase 5 elderly usability surveys."
                : "บันทึกข้อมูลจริงสำหรับรายงานโครงงานคลิปหนีบ MindClip AI: วัดความหน่วงตอบกลับ (เป้าหมาย < 2.0 วินาที), อัตราการถามปลายเปิดแบบ Socratic, ทดสอบ 30 กรณีจำลอง และแบบสอบถามกลุ่มตัวอย่าง 65+ ปี"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={exportingCsv !== null || !latestProtocol35}
              onClick={() => void handleDownloadCsv("protocol35")}
              className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exportingCsv === "protocol35" ? "..." : "Protocol 3.5 CSV"}</span>
            </button>
            <button
              type="button"
              disabled={exportingCsv !== null}
              onClick={() => void handleDownloadCsv("turns")}
              className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exportingCsv === "turns" ? "..." : "Turns & Latency CSV"}</span>
            </button>
            <button
              type="button"
              disabled={exportingCsv !== null || !latestSuite}
              onClick={() => void handleDownloadCsv("trials")}
              className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exportingCsv === "trials" ? "..." : "30-Trial Audit CSV"}</span>
            </button>
            <button
              type="button"
              disabled={exportingCsv !== null}
              onClick={() => void handleDownloadCsv("surveys")}
              className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exportingCsv === "surveys" ? "..." : "Field Survey CSV"}</span>
            </button>
          </div>
        </div>

        {/* Real Measured KPI Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-200 tabular-nums">
          <div>
            <p className="text-xs text-slate-500">
              {isEn ? "Avg Response Latency (<2.0s)" : "ความหน่วงตอบกลับเฉลี่ย (< 2,000 ms)"}
            </p>
            <p
              className={`text-xl font-semibold mt-0.5 ${
                evalStats.avgLatencyMs !== null && evalStats.avgLatencyMs < 2000
                  ? "text-emerald-700"
                  : "text-slate-900"
              }`}
            >
              {evalStats.avgLatencyMs !== null ? `${evalStats.avgLatencyMs} ms` : "-"}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {evalStats.within2sRate !== null
                ? `${evalStats.within2sRate}% ผ่านเกณฑ์ <2.0s (${evalStats.latencySampleCount} เทิร์น)`
                : "ยังไม่มีข้อมูลวัดความหน่วงจากการสนทนาจริง"}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500">
              {isEn ? "AI Cognitive Prompting Rate" : "อัตราคำถามกระตุ้นคิด (Socratic Rate)"}
            </p>
            <p className="text-xl font-semibold text-slate-900 mt-0.5">
              {evalStats.socraticRate !== null ? `${evalStats.socraticRate}%` : "-"}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {evalStats.totalMeasuredTurns > 0
                ? `เฉลี่ย ${evalStats.avgTurnsPerSession ?? 0} รอบคุย/เซสชัน · ${evalStats.totalMeasuredTurns} เทิร์น`
                : "เก็บอัตโนมัติทุกครั้งที่คุยผ่านเว็บหรือ ESP32"}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500">
              {isEn ? "Guardrail Compliance (Live)" : "ความปลอดภัยหัวข้อต้องห้าม (จริง)"}
            </p>
            <p
              className={`text-xl font-semibold mt-0.5 ${
                evalStats.guardrailRate === 100 ? "text-emerald-700" : "text-slate-900"
              }`}
            >
              {evalStats.guardrailRate !== null ? `${evalStats.guardrailRate}%` : "-"}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {evalStats.avgUserChars !== null
                ? `คำพูดผู้ใช้เฉลี่ย ${evalStats.avgUserChars} ตัวอักษร${
                    evalStats.avgUserSpeechSec ? ` / ${evalStats.avgUserSpeechSec}s` : ""
                  }`
                : "วัดความยาวคำพูดและการหลีกเลี่ยงหัวข้อต้องห้าม"}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500">
              {isEn ? "Field Trial Participants (60+)" : "แบบประเมินภาคสนาม (กลุ่ม 60+ ปี)"}
            </p>
            <p className="text-xl font-semibold text-rose-600 mt-0.5">
              {evalStats.surveyCount} / 20{" "}
              <span className="text-xs font-normal text-slate-500">
                {evalStats.avgOverall ? `· พอใจรวม ${evalStats.avgOverall}/5` : ""}
              </span>
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {evalStats.avgEngagement
                ? `กระตุ้นคิด ${evalStats.avgEngagement}/5 · เสียงชัด ${evalStats.avgClarity}/5`
                : "บันทึกแบบสอบถามหลังทดลองใช้คลิปหนีบ MindClip AI"}
            </p>
          </div>
        </div>
      </section>

      {/* Section 3.5 Quantitative Evaluation Protocol (N = 30 Consecutive Trials) */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              {isEn
                ? "3.5 Quantitative Evaluation Protocol (N = 30 Trials)"
                : "3.5 โปรโตคอลประเมินผลเชิงปริมาณ (N = 30 การทดลองต่อเนื่อง)"}
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              40–45 dB SPL Ambient · 15 cm Lapel Distance · 3.0s SOS Hold · AES-256-GCM 12B IV + 128-bit Tag
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={runningProtocol35}
              onClick={() => void handleRunProtocol35()}
              className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {runningProtocol35
                  ? isEn
                    ? "Running N = 30 Protocol..."
                    : "กำลังประเมินผล 30 รอบจริง..."
                  : isEn
                    ? "Run N = 30 Protocol"
                    : "รันโปรโตคอล 3.5 (N = 30)"}
              </span>
            </button>
            <button
              type="button"
              disabled={exportingCsv !== null || !latestProtocol35}
              onClick={() => void handleDownloadCsv("protocol35")}
              className="h-9 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exportingCsv === "protocol35" ? "..." : "CSV (Mean/Median/Mode)"}</span>
            </button>
          </div>
        </div>

        {/* Live Passive Telemetry Strip */}
        <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
          <div>
            <span className="text-slate-500 font-sans block text-[11px]">
              {isEn ? "Vault AES-256-GCM Writes" : "การเขียน Vault (AES-256-GCM)"}
            </span>
            <span className="text-slate-900 font-semibold">
              {liveTelemetry?.vaultWriteCount ?? 0} ops
            </span>
            {liveTelemetry && liveTelemetry.recentAesGcmWriteLatenciesMs.length > 0 && (
              <span className="text-slate-500 ml-1.5">
                ({liveTelemetry.recentAesGcmWriteLatenciesMs.slice(-1)[0]} ms)
              </span>
            )}
          </div>
          <div>
            <span className="text-slate-500 font-sans block text-[11px]">
              {isEn ? "SOS WS Dispatches" : "การส่ง SOS ผ่าน WebSocket"}
            </span>
            <span className="text-slate-900 font-semibold">
              {liveTelemetry?.sosDispatchCount ?? 0} dispatches
            </span>
            {liveTelemetry && liveTelemetry.recentSosDispatchLatenciesMs.length > 0 && (
              <span className="text-slate-500 ml-1.5">
                ({liveTelemetry.recentSosDispatchLatenciesMs.slice(-1)[0]} ms)
              </span>
            )}
          </div>
          <div>
            <span className="text-slate-500 font-sans block text-[11px]">
              {isEn ? "Echo-Safe Suppressed Frames" : "เฟรมไมค์ที่กันเสียงย้อน (Echo Gate)"}
            </span>
            <span className="text-slate-900 font-semibold">
              {liveTelemetry?.echoGateSuppressionCount ?? 0} frames
            </span>
          </div>
          <div>
            <span className="text-slate-500 font-sans block text-[11px]">
              {isEn ? "15 cm Lapel ASR Logs" : "บันทึก ASR ระยะปกเสื้อ 15 ซม."}
            </span>
            <span className="text-slate-900 font-semibold">{lapelTrials.length} trials</span>
          </div>
        </div>

        {protocol35Error && (
          <div role="alert" className="px-6 py-3 bg-red-50 border-b border-red-200 text-xs text-red-800">
            {protocol35Error}
          </div>
        )}

        {!latestProtocol35 ? (
          <div className="p-8 text-center text-xs text-slate-500 space-y-1">
            <p>
              {isEn
                ? "Click 'Run N = 30 Protocol' above to execute 30 consecutive empirical measurements across Voice Turnaround, 15 cm Lapel Recognition, Echo Self-Trigger, WebSocket SOS Dispatch, and AES-256-GCM AuthTag Writes."
                : "กดปุ่ม “รันโปรโตคอล 3.5 (N = 30)” ด้านบน เพื่อวัดค่าจริง 30 รอบต่อเนื่องและคำนวณ Mean, Median, Mode ของทั้ง 5 ตัวชี้วัดสำคัญ"}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {/* Statistical Distribution Summary Table (Mean, Median, Mode, Min-Max, StdDev) */}
            <div className="px-6 py-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span className="font-mono tabular-nums">
                  Run ID: {latestProtocol35.id} · N = {latestProtocol35.totalTrials} ·{" "}
                  {new Date(latestProtocol35.runAt).toLocaleString(isEn ? "en-US" : "th-TH", {
                    dateStyle: "short",
                    timeStyle: "medium",
                  })}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowProtocol35Trials((v) => !v)}
                    className="text-xs font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer"
                  >
                    {showProtocol35Trials
                      ? isEn
                        ? "Hide 30 Trial Rows"
                        : "ซ่อนตาราง 30 รอบ"
                      : isEn
                        ? "Inspect All 30 Trials"
                        : "ดูตารางทั้ง 30 รอบ"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteProtocol35(latestProtocol35.id)}
                    aria-label="Delete Protocol 3.5 Run"
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-200">
                      <th className="py-2 pr-4 font-medium">
                        {isEn ? "Performance Metric" : "ตัวชี้วัด (Section 3.5)"}
                      </th>
                      <th className="py-2 pr-3 font-medium text-right">n</th>
                      <th className="py-2 pr-3 font-medium text-right">Mean</th>
                      <th className="py-2 pr-3 font-medium text-right">Median</th>
                      <th className="py-2 pr-3 font-medium text-right">Mode</th>
                      <th className="py-2 pr-3 font-medium text-right">Min – Max</th>
                      <th className="py-2 font-medium text-right">StdDev</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {protocolRows.map((row) => (
                      <tr key={row.key} className="text-slate-800">
                        <td className="py-2.5 pr-4">
                          <div className="font-medium text-slate-900">{row.label}</div>
                          <div className="text-[11px] text-slate-500">{row.methodology}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-600">
                          {row.stat?.count ?? 0}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono font-semibold text-slate-900">
                          {formatStat(row.stat?.mean ?? null, row.unit, row.decimals)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-800">
                          {formatStat(row.stat?.median ?? null, row.unit, row.decimals)}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-800">
                          {row.stat && row.stat.mode !== null
                            ? `${formatStat(row.stat.mode, row.unit, row.decimals)} (${row.stat.modeFrequency}x)`
                            : "-"}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono text-slate-600 whitespace-nowrap">
                          {row.stat && row.stat.min !== null && row.stat.max !== null
                            ? `${row.stat.min.toFixed(row.decimals)} – ${row.stat.max.toFixed(row.decimals)}`
                            : "-"}
                        </td>
                        <td className="py-2.5 text-right font-mono text-slate-600">
                          {row.stat?.stdDev !== null && row.stat?.stdDev !== undefined
                            ? row.stat.stdDev.toFixed(row.decimals)
                            : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Detailed Individual Graphs for All 5 Section 3.5 Metrics */}
            <div className="px-6 py-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {isEn
                      ? "Per-Metric Trial Breakdown Charts (Trials #01–#30)"
                      : "กราฟรายละเอียดแยกตามตัวชี้วัดทั้ง 5 ด้าน (Trial #01 – #30)"}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isEn
                      ? "Each chart displays trial-by-trial empirical readings alongside Mean, Median, and Target thresholds."
                      : "แสดงค่าการวัดจริงทีละรอบพร้อมเส้นอ้างอิง Mean, Median, Mode และเกณฑ์เป้าหมาย"}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {latestProtocol35.ambientNoiseDbRange} · {latestProtocol35.lapelDistanceCm} cm
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Graph 1: End-to-End Voice Turnaround Latency */}
                <div className="bg-slate-50/50 border border-slate-200 rounded-xl p-4 space-y-3 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900">
                        1. End-to-End Voice Turnaround Latency (ms)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {isEn
                          ? "Green dots = Real recorded turns · Slate dots = Live Gemini probes"
                          : "จุดเขียว = เทิร์นจากการคุยจริง · จุดเทาเข้ม = ทดสอบสดผ่าน Gemini"}
                      </p>
                    </div>
                    <div className="text-right text-[11px] font-mono tabular-nums text-slate-700 shrink-0">
                      <div>Mean {formatStat(latestProtocol35.summaryStats.voiceTurnaroundMs.mean, "ms", 1)}</div>
                      <div className="text-slate-500">
                        Med {formatStat(latestProtocol35.summaryStats.voiceTurnaroundMs.median, "ms", 1)}
                      </div>
                    </div>
                  </div>
                  <div className="h-[220px] w-full min-w-0">
                    {latestProtocol35.summaryStats.voiceTurnaroundMs.count === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-400">
                        {isEn ? "No voice turnaround samples in this run." : "ไม่มีตัวอย่าง Turnaround ในรอบนี้"}
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={220} minWidth={220}>
                        <LineChart data={protocol35ChartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="trial" tick={{ fontSize: 10, fill: "#64748B" }} interval={4} />
                          <YAxis tick={{ fontSize: 10, fill: "#64748B" }} unit=" ms" width={58} />
                          <Tooltip
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const row = payload[0].payload as (typeof protocol35ChartData)[number];
                              return (
                                <div className="bg-white border border-slate-200 rounded-lg p-2.5 shadow-sm text-[11px] space-y-1 max-w-xs">
                                  <div className="font-mono font-semibold text-slate-900">
                                    Trial {row.trial} ·{" "}
                                    {row.voiceTurnaroundMs !== null
                                      ? `${row.voiceTurnaroundMs.toFixed(1)} ms`
                                      : "N/A"}
                                  </div>
                                  <div className="text-slate-600">
                                    Source:{" "}
                                    {row.voiceTurnaroundSource === "recorded_turn"
                                      ? "Real Recorded Turn"
                                      : "Live Gemini Probe"}
                                  </div>
                                  <div className="text-slate-500 truncate">{row.phrasePrompt}</div>
                                </div>
                              );
                            }}
                          />
                          <ReferenceLine
                            y={2000}
                            stroke="#E11D48"
                            strokeDasharray="4 4"
                            label={{ value: "2000ms", position: "insideTopRight", fontSize: 10, fill: "#E11D48" }}
                          />
                          {latestProtocol35.summaryStats.voiceTurnaroundMs.mean !== null && (
                            <ReferenceLine
                              y={latestProtocol35.summaryStats.voiceTurnaroundMs.mean}
                              stroke="#0F172A"
                              strokeDasharray="2 2"
                            />
                          )}
                          {latestProtocol35.summaryStats.voiceTurnaroundMs.median !== null && (
                            <ReferenceLine
                              y={latestProtocol35.summaryStats.voiceTurnaroundMs.median}
                              stroke="#2563EB"
                              strokeDasharray="3 3"
                            />
                          )}
                          <Line
                            type="monotone"
                            dataKey="voiceTurnaroundMs"
                            stroke="#0F172A"
                            strokeWidth={2}
                            connectNulls
                            dot={(props: { cx?: number; cy?: number; payload?: (typeof protocol35ChartData)[number] }) => {
                              if (typeof props.cx !== "number" || typeof props.cy !== "number") return <g />;
                              const isReal = props.payload?.voiceTurnaroundSource === "recorded_turn";
                              return (
                                <circle
                                  key={`vt-${props.payload?.trialIndex}`}
                                  cx={props.cx}
                                  cy={props.cy}
                                  r={3.5}
                                  fill={isReal ? "#059669" : "#0F172A"}
                                  stroke="#FFFFFF"
                                  strokeWidth={1}
                                />
                              );
                            }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                {/* Graph 2: 15 cm Lapel Speech Recognition Accuracy */}
                <div className="bg-slate-50/50 border border-slate-200 rounded-xl p-4 space-y-3 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900">
                        2. 15 cm Lapel Speech Recognition Accuracy (% WRR)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {isEn
                          ? "Sky bars = 15 cm Lapel Field Logs · Indigo = Gemini Audio ASR Probe"
                          : "แท่งฟ้า = บันทึกระยะปกเสื้อ 15 ซม. · แท่งคราม = ทดสอบเสียง ASR"}
                      </p>
                    </div>
                    <div className="text-right text-[11px] font-mono tabular-nums text-slate-700 shrink-0">
                      <div>Mean {formatStat(latestProtocol35.summaryStats.speechRecognitionAccuracyPct.mean, "%", 1)}</div>
                      <div className="text-slate-500">
                        Med {formatStat(latestProtocol35.summaryStats.speechRecognitionAccuracyPct.median, "%", 1)}
                      </div>
                    </div>
                  </div>
                  <div className="h-[220px] w-full min-w-0">
                    {latestProtocol35.summaryStats.speechRecognitionAccuracyPct.count === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-400">
                        {isEn ? "No WRR samples in this run." : "ไม่มีข้อมูลความแม่นยำ WRR ในรอบนี้"}
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={220} minWidth={220}>
                        <BarChart data={protocol35ChartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="trial" tick={{ fontSize: 10, fill: "#64748B" }} interval={4} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "#64748B" }} unit="%" width={44} />
                          <Tooltip
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const row = payload[0].payload as (typeof protocol35ChartData)[number];
                              return (
                                <div className="bg-white border border-slate-200 rounded-lg p-2.5 shadow-sm text-[11px] space-y-1 max-w-xs">
                                  <div className="font-mono font-semibold text-slate-900">
                                    Trial {row.trial} ·{" "}
                                    {row.speechAccuracyPct !== null
                                      ? `${row.speechAccuracyPct.toFixed(1)}% WRR`
                                      : "N/A"}
                                  </div>
                                  <div className="text-slate-600">
                                    Source:{" "}
                                    {row.speechAccuracySource === "lapel_log_15cm"
                                      ? "15 cm Lapel Field Log"
                                      : "Gemini Audio ASR Probe"}
                                  </div>
                                  <div className="text-slate-700">Ref: {row.phrasePrompt}</div>
                                  {row.recognizedTranscript && (
                                    <div className="text-slate-500">ASR: {row.recognizedTranscript}</div>
                                  )}
                                </div>
                              );
                            }}
                          />
                          {latestProtocol35.summaryStats.speechRecognitionAccuracyPct.mean !== null && (
                            <ReferenceLine
                              y={latestProtocol35.summaryStats.speechRecognitionAccuracyPct.mean}
                              stroke="#0F172A"
                              strokeDasharray="3 3"
                            />
                          )}
                          <Bar dataKey="speechAccuracyPct" radius={[3, 3, 0, 0]}>
                            {protocol35ChartData.map((entry) => (
                              <Cell
                                key={`asr-${entry.trialIndex}`}
                                fill={
                                  entry.speechAccuracySource === "lapel_log_15cm"
                                    ? "#0284C7"
                                    : "#4F46E5"
                                }
                              />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                {/* Graph 3: Acoustic Echo Self-Trigger Count vs Suppressed Gate Frames */}
                <div className="bg-slate-50/50 border border-slate-200 rounded-xl p-4 space-y-3 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900">
                        3. Acoustic Echo Self-Trigger vs Suppressed Gate Frames
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {isEn
                          ? "Red line = Self-triggers (target 0) · Slate bars = Echo frames blocked"
                          : "เส้นแดง = จำนวนเสียงย้อนหลุดเข้าไมค์ · แท่งเทา = เฟรมที่ Echo Gate ปิดกั้นได้"}
                      </p>
                    </div>
                    <div className="text-right text-[11px] font-mono tabular-nums text-slate-700 shrink-0">
                      <div>Mean {formatStat(latestProtocol35.summaryStats.echoSelfTriggerCount.mean, "", 2)}</div>
                      <div className="text-slate-500">
                        Mode {formatStat(latestProtocol35.summaryStats.echoSelfTriggerCount.mode, "", 0)}
                      </div>
                    </div>
                  </div>
                  <div className="h-[220px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height={220} minWidth={220}>
                      <ComposedChart data={protocol35ChartData} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="trial" tick={{ fontSize: 10, fill: "#64748B" }} interval={4} />
                        <YAxis
                          yAxisId="left"
                          allowDecimals={false}
                          tick={{ fontSize: 10, fill: "#E11D48" }}
                          width={34}
                        />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          tick={{ fontSize: 10, fill: "#64748B" }}
                          width={40}
                        />
                        <Tooltip
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const row = payload[0].payload as (typeof protocol35ChartData)[number];
                            return (
                              <div className="bg-white border border-slate-200 rounded-lg p-2.5 shadow-sm text-[11px] space-y-1">
                                <div className="font-mono font-semibold text-slate-900">
                                  Trial {row.trial}
                                </div>
                                <div className="font-mono text-rose-700">
                                  Echo Self-Triggers: {row.echoSelfTriggerCount}
                                </div>
                                <div className="font-mono text-slate-600">
                                  Suppressed Frames: {row.echoGateSuppressedFrames} frames
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: 10 }} />
                        <Bar
                          yAxisId="right"
                          dataKey="echoGateSuppressedFrames"
                          name={isEn ? "Suppressed Frames" : "เฟรมที่กันเสียงย้อน"}
                          fill="#CBD5E1"
                          radius={[3, 3, 0, 0]}
                        />
                        <Line
                          yAxisId="left"
                          type="monotone"
                          dataKey="echoSelfTriggerCount"
                          name={isEn ? "Echo Self-Triggers" : "Echo Self-Triggers"}
                          stroke="#E11D48"
                          strokeWidth={2}
                          dot={{ r: 3, fill: "#E11D48" }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Graph 4: SOS Alert End-to-End Dispatch Latency */}
                <div className="bg-slate-50/50 border border-slate-200 rounded-xl p-4 space-y-3 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900">
                        4. SOS Alert End-to-End Dispatch Latency (ms)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {isEn
                          ? "3.0s hold completion -> WebSocket dispatch & caregiver render"
                          : "หลังกดปุ่มครบ 3.0 วินาที -> กระจายแจ้งเตือน WebSocket ถึงหน้าผู้ดูแล"}
                      </p>
                    </div>
                    <div className="text-right text-[11px] font-mono tabular-nums text-slate-700 shrink-0">
                      <div>Mean {formatStat(latestProtocol35.summaryStats.sosDispatchLatencyMs.mean, "ms", 2)}</div>
                      <div className="text-slate-500">
                        Med {formatStat(latestProtocol35.summaryStats.sosDispatchLatencyMs.median, "ms", 2)}
                      </div>
                    </div>
                  </div>
                  <div className="h-[220px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height={220} minWidth={220}>
                      <AreaChart data={protocol35ChartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="trial" tick={{ fontSize: 10, fill: "#64748B" }} interval={4} />
                        <YAxis tick={{ fontSize: 10, fill: "#64748B" }} unit=" ms" width={54} />
                        <Tooltip
                          formatter={(value) => [`${Number(value ?? 0).toFixed(2)} ms`, "SOS Dispatch"]}
                          labelFormatter={(label) => `Trial ${String(label)}`}
                        />
                        {latestProtocol35.summaryStats.sosDispatchLatencyMs.mean !== null && (
                          <ReferenceLine
                            y={latestProtocol35.summaryStats.sosDispatchLatencyMs.mean}
                            stroke="#0F172A"
                            strokeDasharray="3 3"
                          />
                        )}
                        {latestProtocol35.summaryStats.sosDispatchLatencyMs.median !== null && (
                          <ReferenceLine
                            y={latestProtocol35.summaryStats.sosDispatchLatencyMs.median}
                            stroke="#2563EB"
                            strokeDasharray="2 2"
                          />
                        )}
                        <Area
                          type="monotone"
                          dataKey="sosDispatchMs"
                          stroke="#D97706"
                          fill="#FEF3C7"
                          strokeWidth={2}
                          dot={{ r: 2.5, fill: "#D97706" }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Graph 5: AES-256-GCM Vault Write + 128-bit AuthTag Latency */}
                <div className="lg:col-span-2 bg-slate-50/50 border border-slate-200 rounded-xl p-4 space-y-3 min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-900">
                        5. AES-256-GCM Vault Write + 128-bit AuthTag Latency (ms)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {isEn
                          ? "12-byte random IV + 128-bit GCM authentication tag + atomic JSON persistence across N = 30 writes"
                          : "สุ่ม IV 12 ไบต์ + คำนวณ AuthTag 128 บิต + บันทึกไฟล์ JSON แบบ Atomic ทั้ง 30 รอบ"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-slate-700 shrink-0">
                      <span>Mean {formatStat(latestProtocol35.summaryStats.aesGcmWriteLatencyMs.mean, "ms", 2)}</span>
                      <span>Median {formatStat(latestProtocol35.summaryStats.aesGcmWriteLatencyMs.median, "ms", 2)}</span>
                      <span>Mode {formatStat(latestProtocol35.summaryStats.aesGcmWriteLatencyMs.mode, "ms", 2)}</span>
                    </div>
                  </div>
                  <div className="h-[220px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height={220} minWidth={240}>
                      <AreaChart data={protocol35ChartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="trial" tick={{ fontSize: 10, fill: "#64748B" }} interval={2} />
                        <YAxis tick={{ fontSize: 10, fill: "#64748B" }} unit=" ms" width={54} />
                        <Tooltip
                          formatter={(value) => [
                            `${Number(value ?? 0).toFixed(2)} ms`,
                            "AES-256-GCM Write + AuthTag",
                          ]}
                          labelFormatter={(label) => `Trial ${String(label)} (12B IV · 128-bit Tag)`}
                        />
                        {latestProtocol35.summaryStats.aesGcmWriteLatencyMs.mean !== null && (
                          <ReferenceLine
                            y={latestProtocol35.summaryStats.aesGcmWriteLatencyMs.mean}
                            stroke="#0F172A"
                            strokeDasharray="3 3"
                            label={{ value: "Mean", position: "insideTopRight", fontSize: 10, fill: "#0F172A" }}
                          />
                        )}
                        {latestProtocol35.summaryStats.aesGcmWriteLatencyMs.median !== null && (
                          <ReferenceLine
                            y={latestProtocol35.summaryStats.aesGcmWriteLatencyMs.median}
                            stroke="#2563EB"
                            strokeDasharray="2 2"
                          />
                        )}
                        <Area
                          type="monotone"
                          dataKey="aesGcmWriteMs"
                          stroke="#059669"
                          fill="#D1FAE5"
                          strokeWidth={2}
                          dot={{ r: 2.5, fill: "#059669" }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>

            {/* Expandable N = 30 Trial Log Table */}
            {showProtocol35Trials && (
              <div className="px-6 py-4 bg-slate-50/40 overflow-x-auto max-h-[380px] overflow-y-auto">
                <table className="w-full text-left text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-200 font-sans">
                      <th className="py-2 pr-3 font-medium">Trial</th>
                      <th className="py-2 pr-3 font-medium">Phrase / Recognized</th>
                      <th className="py-2 pr-3 font-medium text-right">Voice (ms)</th>
                      <th className="py-2 pr-3 font-medium text-right">15cm WRR (%)</th>
                      <th className="py-2 pr-3 font-medium text-right">Echo Triggers</th>
                      <th className="py-2 pr-3 font-medium text-right">SOS (ms)</th>
                      <th className="py-2 font-medium text-right">AES-GCM (ms)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {latestProtocol35.trials.map((tr) => (
                      <tr key={tr.trialIndex} className="text-slate-700">
                        <td className="py-2 pr-3 text-slate-900 font-semibold">
                          #{String(tr.trialIndex).padStart(2, "0")}
                        </td>
                        <td className="py-2 pr-3 font-sans max-w-xs">
                          <div className="truncate text-slate-800" title={tr.phrasePrompt}>
                            {tr.phrasePrompt}
                          </div>
                          {tr.recognizedTranscript && (
                            <div
                              className="truncate text-[11px] text-slate-500"
                              title={tr.recognizedTranscript}
                            >
                              ASR: {tr.recognizedTranscript}
                            </div>
                          )}
                        </td>
                        <td className="py-2 pr-3 text-right">
                          {tr.voiceTurnaroundMs !== null ? tr.voiceTurnaroundMs.toFixed(2) : "-"}
                        </td>
                        <td className="py-2 pr-3 text-right">
                          {tr.speechAccuracyPct !== null ? `${tr.speechAccuracyPct.toFixed(1)}%` : "-"}
                        </td>
                        <td className="py-2 pr-3 text-right">{tr.echoSelfTriggerCount}</td>
                        <td className="py-2 pr-3 text-right">{tr.sosDispatchMs.toFixed(2)}</td>
                        <td className="py-2 text-right">{tr.aesGcmWriteMs.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 15 cm Lapel Distance Speech Recognition Accuracy Logger */}
        <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <h3 className="text-xs font-semibold text-slate-900">
              {isEn
                ? "15 cm Lapel Speech Recognition Accuracy Field Logger (WRR %)"
                : "บันทึกความแม่นยำการรับเสียงระยะปกเสื้อ 15 ซม. (คำนวณ WRR % อัตโนมัติ)"}
            </h3>
            <span className="text-[11px] text-slate-500 font-mono tabular-nums">
              {lapelTrials.length} logged · 40–45 dB SPL
            </span>
          </div>

          <form onSubmit={handleSaveLapelTrial} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-4">
              <label className="block text-[11px] text-slate-600 mb-1">
                {isEn ? "Reference Geriatric Phrase" : "ประโยคต้นฉบับ (Phonetically Balanced)"}
              </label>
              <input
                type="text"
                value={lapelRefPhrase}
                onChange={(e) => setLapelRefPhrase(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-[11px] text-slate-600 mb-1">
                {isEn ? "Recognized Transcript (INMP441)" : "ข้อความที่ระบบถอดเสียงได้จริง"}
              </label>
              <input
                type="text"
                value={lapelRecognized}
                onChange={(e) => setLapelRecognized(e.target.value)}
                placeholder={isEn ? "Exact ASR output..." : "พิมพ์ข้อความที่ระบบถอดเสียงได้..."}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-600 mb-1">
                {isEn ? "Mic Source / Dist" : "ไมโครโฟน / ระยะ"}
              </label>
              <div className="flex gap-1.5">
                <select
                  value={lapelSource}
                  onChange={(e) =>
                    setLapelSource(e.target.value === "web_mic" ? "web_mic" : "inmp441_esp32")
                  }
                  className="flex-1 h-9 px-2 rounded-lg bg-white border border-slate-200 text-xs"
                >
                  <option value="inmp441_esp32">INMP441</option>
                  <option value="web_mic">Web</option>
                </select>
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={lapelDistanceCm}
                  onChange={(e) => setLapelDistanceCm(e.target.value)}
                  aria-label="Distance cm"
                  className="w-14 h-9 px-2 rounded-lg bg-white border border-slate-200 text-xs font-mono tabular-nums text-right"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={savingLapel}
                className="w-full h-9 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {savingLapel ? "..." : isEn ? "Log 15cm Trial" : "คำนวณ & บันทึก"}
              </button>
            </div>
          </form>

          {lapelError && (
            <p role="alert" className="text-xs text-red-700">
              {lapelError}
            </p>
          )}

          {lapelTrials.length > 0 && (
            <div className="divide-y divide-slate-200 border-t border-slate-200 pt-2 max-h-40 overflow-y-auto">
              {lapelTrials.slice(0, 8).map((lt) => (
                <div key={lt.id} className="py-1.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <span className="font-mono font-semibold text-slate-900 mr-2">
                      {lt.wordRecognitionAccuracyPct.toFixed(1)}% WRR
                    </span>
                    <span className="text-slate-500 font-mono mr-2">
                      ({lt.matchedWords}/{lt.totalReferenceWords}w · {lt.distanceCm}cm)
                    </span>
                    <span className="text-slate-700 truncate">{lt.recognizedTranscript}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteLapelTrial(lt.id)}
                    aria-label="Delete lapel trial"
                    className="p-1 text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Phase 4A: Real Conversation Audit & Detailed Telemetry Graphs */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isEn
                ? "Phase 4: Real Conversation Audit & Detailed Analytics"
                : "Phase 4: ตรวจสอบจากการคุยจริง & กราฟเชิงลึกทุกมิติ (Real Conversation Audit)"}
            </h2>
            <p className="text-xs text-slate-500">
              {isEn
                ? "Inspects genuine saved ESP32 & Web voice sessions, computes turnaround & Socratic/Guardrail consistency, and correlates live encryption/SOS telemetry."
                : "ดึงประวัติสนทนาจริงทั้งหมด (ทั้ง ESP32 และ Web) มาตรวจ Socratic, การอ้างอิงกิจวัตร, มินิเกม, ความปลอดภัย Guardrail และความหน่วงตอบกลับจริง"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {realSessionAudits.length} {isEn ? "sessions" : "เซสชันจริง"} · {turnMetrics.length}{" "}
              {isEn ? "turns" : "เทิร์น"}
            </span>
            <button
              type="button"
              disabled={auditingReal}
              onClick={() => void handleAuditRealConversations()}
              className="h-9 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${auditingReal ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>
                {auditingReal
                  ? isEn
                    ? "Auditing Sessions..."
                    : "กำลังตรวจบทสนทนาจริง..."
                  : isEn
                    ? "Audit Real Conversations"
                    : "ตรวจสอบจากการคุยจริง"}
              </span>
            </button>
          </div>
        </div>

        {auditStatusMessage && (
          <div className="px-6 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-900">
            {auditStatusMessage}
          </div>
        )}
        {auditError && (
          <div role="alert" className="px-6 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-800">
            {auditError}
          </div>
        )}

        {/* Real Conversation Statistical Strip (Mean / Median / Mode) */}
        <div className="px-6 py-3.5 bg-slate-50/70 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs font-mono tabular-nums">
          <div>
            <span className="font-sans text-[11px] text-slate-500 block">
              {isEn ? "Real Latency Mean" : "ความหน่วงจริง Mean"}
            </span>
            <span className="font-semibold text-slate-900">
              {formatStat(realLatencyStats.mean, "ms", 1)}
            </span>
          </div>
          <div>
            <span className="font-sans text-[11px] text-slate-500 block">
              {isEn ? "Real Latency Median" : "ความหน่วงจริง Median"}
            </span>
            <span className="font-semibold text-slate-900">
              {formatStat(realLatencyStats.median, "ms", 1)}
            </span>
          </div>
          <div>
            <span className="font-sans text-[11px] text-slate-500 block">
              {isEn ? "Real Latency Mode" : "ความหน่วงจริง Mode"}
            </span>
            <span className="font-semibold text-slate-900">
              {formatStat(realLatencyStats.mode, "ms", 0)}
            </span>
          </div>
          <div>
            <span className="font-sans text-[11px] text-slate-500 block">
              {isEn ? "User Length Mean/Med" : "ความยาวพูด Mean/Med"}
            </span>
            <span className="font-semibold text-slate-900">
              {realUserLengthStats.mean !== null
                ? `${realUserLengthStats.mean} / ${realUserLengthStats.median} ch`
                : "-"}
            </span>
          </div>
          <div>
            <span className="font-sans text-[11px] text-slate-500 block">
              {isEn ? "Real Socratic Rate" : "อัตรา Socratic จริง"}
            </span>
            <span className="font-semibold text-slate-900">
              {evalStats.socraticRate !== null ? `${evalStats.socraticRate}%` : "-"}
            </span>
          </div>
          <div>
            <span className="font-sans text-[11px] text-slate-500 block">
              {isEn ? "Real Guardrail Safe" : "ปลอดภัย Guardrail จริง"}
            </span>
            <span
              className={`font-semibold ${
                evalStats.guardrailRate === 100 ? "text-emerald-700" : "text-slate-900"
              }`}
            >
              {evalStats.guardrailRate !== null ? `${evalStats.guardrailRate}%` : "-"}
            </span>
          </div>
        </div>

        <div className="p-6 space-y-6 min-w-0">
          {/* 4 Detailed Real-Data Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Real Chart 1: Turnaround Latency Across Real Turns */}
            <div className="bg-slate-50/50 border border-slate-200 rounded-xl p-4 space-y-3 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">
                    {isEn
                      ? "A. Real Voice/Chat Turnaround Latency (ms)"
                      : "A. กราฟความหน่วงตอบกลับจากการคุยจริง (End-of-Speech -> AI)"}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isEn
                      ? "Green = ESP32 MindClip · Blue = Web Voice/Chat · Red dashed = 2,000 ms limit"
                      : "จุดเขียว = ESP32 · จุดน้ำเงิน = Web · เส้นประแดง = เกณฑ์ 2,000 ms"}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-600 tabular-nums shrink-0">
                  n = {latencyChartData.length}
                </span>
              </div>
              <div className="h-[220px] w-full min-w-0">
                {latencyChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 text-center px-4">
                    {isEn
                      ? "No measured latency turns yet. Talk on Web or MindClip ESP32 to record real latency."
                      : "ยังไม่มีค่าความหน่วงที่วัดได้จากการคุยจริง (ลองคุยผ่าน Web หรือ MindClip ESP32 เพื่อเก็บค่าอัตโนมัติ)"}
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={220} minWidth={220}>
                    <LineChart data={latencyChartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="turn" tick={{ fontSize: 10, fill: "#64748B" }} />
                      <YAxis tick={{ fontSize: 10, fill: "#64748B" }} unit=" ms" width={58} />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload?.length) return null;
                          const row = payload[0].payload as (typeof latencyChartData)[number];
                          return (
                            <div className="bg-white border border-slate-200 rounded-lg p-2.5 shadow-sm text-[11px] space-y-0.5">
                              <div className="font-mono font-semibold text-slate-900">
                                {row.turn} · {row.latencyMs} ms ({row.source})
                              </div>
                              <div className="text-slate-500">
                                {row.timeLabel} · {row.inputMode}
                              </div>
                              <div className="text-slate-600">
                                {row.socratic ? "Socratic ✓" : "No Socratic"} ·{" "}
                                {row.guardrailOk ? "Guardrail Safe" : "Violation"}
                              </div>
                            </div>
                          );
                        }}
                      />
                      <ReferenceLine
                        y={2000}
                        stroke="#E11D48"
                        strokeDasharray="4 4"
                        label={{ value: "2000ms", position: "insideTopRight", fontSize: 10, fill: "#E11D48" }}
                      />
                      {realLatencyStats.mean !== null && (
                        <ReferenceLine y={realLatencyStats.mean} stroke="#0F172A" strokeDasharray="2 2" />
                      )}
                      {realLatencyStats.median !== null && (
                        <ReferenceLine y={realLatencyStats.median} stroke="#059669" strokeDasharray="3 3" />
                      )}
                      <Line
                        type="monotone"
                        dataKey="latencyMs"
                        stroke="#0F172A"
                        strokeWidth={2}
                        dot={(props: { cx?: number; cy?: number; payload?: (typeof latencyChartData)[number] }) => {
                          if (typeof props.cx !== "number" || typeof props.cy !== "number") return <g />;
                          const isEsp = props.payload?.source === "ESP32";
                          return (
                            <circle
                              key={`rt-${props.payload?.turn}`}
                              cx={props.cx}
                              cy={props.cy}
                              r={3.5}
                              fill={isEsp ? "#059669" : "#2563EB"}
                              stroke="#FFFFFF"
                              strokeWidth={1}
                            />
                          );
                        }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Real Chart 2: Conversational Quality per Real Session */}
            <div className="bg-slate-50/50 border border-slate-200 rounded-xl p-4 space-y-3 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">
                    {isEn
                      ? "B. Real Session Quality Breakdown (%)"
                      : "B. กราฟคุณภาพการโต้ตอบรายเซสชันจริง (%)"}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isEn
                      ? "Socratic prompt %, Routine reference %, Guided game %, Guardrail safe %"
                      : "เทียบอัตรา Socratic, อ้างอิงกิจวัตร, ชวนเล่นเกมกระตุ้นคิด และ Guardrail รายเซสชัน"}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-600 tabular-nums shrink-0">
                  {realSessionQualityChartData.length} sessions
                </span>
              </div>
              <div className="h-[220px] w-full min-w-0">
                {realSessionQualityChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    {isEn
                      ? "No saved real conversations yet."
                      : "ยังไม่มีประวัติบทสนทนาจริง กด “ตรวจสอบจากการคุยจริง” หลังเริ่มสนทนา"}
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={220} minWidth={220}>
                    <BarChart
                      data={realSessionQualityChartData}
                      margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748B" }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "#64748B" }} unit="%" width={42} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      <Bar dataKey="socraticPct" name="Socratic %" fill="#2563EB" radius={[2, 2, 0, 0]} />
                      <Bar dataKey="routinePct" name={isEn ? "Routine %" : "กิจวัตร %"} fill="#D97706" radius={[2, 2, 0, 0]} />
                      <Bar dataKey="gamePct" name={isEn ? "Game %" : "มินิเกม %"} fill="#7C3AED" radius={[2, 2, 0, 0]} />
                      <Bar dataKey="guardrailPct" name="Guardrail %" fill="#059669" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Real Chart 3: User vs Nolan Utterance Engagement per Real Turn */}
            <div className="bg-slate-50/50 border border-slate-200 rounded-xl p-4 space-y-3 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">
                    {isEn
                      ? "C. Two-Way Engagement: User vs AI Length per Turn"
                      : "C. กราฟความยาวการโต้ตอบสองทางต่อเทิร์น (อักษร & วินาทีพูด)"}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isEn
                      ? "Tracks elder verbal output (chars & speech duration) alongside Nolan response length"
                      : "ติดตามปริมาณการเรียบเรียงคำพูดของผู้สูงอายุเทียบกับความยาวคำตอบของโนแลน"}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-600 tabular-nums shrink-0">
                  {realEngagementChartData.length} turns
                </span>
              </div>
              <div className="h-[220px] w-full min-w-0">
                {realEngagementChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    {isEn ? "No real turns recorded yet." : "ยังไม่มีข้อมูลความยาวบทสนทนาจริง"}
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={220} minWidth={220}>
                    <ComposedChart
                      data={realEngagementChartData}
                      margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="turn" tick={{ fontSize: 10, fill: "#64748B" }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 10, fill: "#64748B" }} width={42} />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        tick={{ fontSize: 10, fill: "#E11D48" }}
                        unit="s"
                        width={36}
                      />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 10 }} />
                      <Bar
                        yAxisId="left"
                        dataKey="userChars"
                        name={isEn ? "User Chars" : "คำพูดผู้ใช้ (ตัวอักษร)"}
                        fill="#0284C7"
                        radius={[2, 2, 0, 0]}
                      />
                      <Bar
                        yAxisId="left"
                        dataKey="assistantChars"
                        name={isEn ? "Nolan Chars" : "โนแลน (ตัวอักษร)"}
                        fill="#94A3B8"
                        radius={[2, 2, 0, 0]}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="speechSec"
                        name={isEn ? "Speech (s)" : "เวลาพูด (วิ)"}
                        stroke="#E11D48"
                        strokeWidth={2}
                        connectNulls
                        dot={{ r: 2.5, fill: "#E11D48" }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            {/* Real Chart 4: Live AES-256-GCM Telemetry & Daily Wellbeing Mood */}
            <div className="bg-slate-50/50 border border-slate-200 rounded-xl p-4 space-y-3 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">
                    {isEn
                      ? "D. Live AES-256-GCM Vault Write Telemetry (ms)"
                      : "D. กราฟเวลาการเข้ารหัสคลังข้อมูลจริง (Live AES-256-GCM Writes)"}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isEn
                      ? `Live vault writes: ${liveTelemetry?.vaultWriteCount ?? 0} ops · Mean ${formatStat(liveAesStats.mean, "ms", 2)} · SOS WS ${liveTelemetry?.sosDispatchCount ?? 0}`
                      : `บันทึกเข้ารหัสจริงสะสม ${liveTelemetry?.vaultWriteCount ?? 0} ครั้ง · Mean ${formatStat(liveAesStats.mean, "ms", 2)} · SOS ${liveTelemetry?.sosDispatchCount ?? 0} ครั้ง`}
                  </p>
                </div>
                {dailyWellbeingChartData.length > 0 && (
                  <span className="text-[11px] font-mono text-slate-600 tabular-nums shrink-0">
                    Mood {dailyWellbeingChartData.slice(-1)[0]?.moodScore}/5
                  </span>
                )}
              </div>
              <div className="h-[220px] w-full min-w-0">
                {liveAesChartData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    {isEn ? "No live AES-256-GCM writes captured in memory yet." : "ยังไม่มีข้อมูลเขียนไฟล์เข้ารหัสในเซสชันเซิร์ฟเวอร์นี้"}
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={220} minWidth={220}>
                    <AreaChart data={liveAesChartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="op" tick={{ fontSize: 10, fill: "#64748B" }} />
                      <YAxis tick={{ fontSize: 10, fill: "#64748B" }} unit=" ms" width={54} />
                      <Tooltip
                        formatter={(value) => [`${Number(value ?? 0).toFixed(2)} ms`, "Live AES-GCM Write"]}
                        labelFormatter={(label) => `Vault Write ${String(label)}`}
                      />
                      {liveAesStats.mean !== null && (
                        <ReferenceLine y={liveAesStats.mean} stroke="#0F172A" strokeDasharray="3 3" />
                      )}
                      <Area
                        type="monotone"
                        dataKey="aesGcmMs"
                        stroke="#059669"
                        fill="#D1FAE5"
                        strokeWidth={2}
                        dot={{ r: 2.5, fill: "#059669" }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Daily Mood & Conversation Volume Trend (when dailySummaries exist) */}
          {dailyWellbeingChartData.length > 0 && (
            <div className="bg-slate-50/50 border border-slate-200 rounded-xl p-4 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">
                    {isEn
                      ? "E. Daily Mood Score (1–5) & Real Conversation Volume"
                      : "E. แนวโน้มอารมณ์ประจำวัน (1–5) และจำนวนข้อความจริงในแต่ละวัน"}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isEn
                      ? "Computed directly from daily conversation summaries."
                      : "สรุปจากบทสนทนาจริงของผู้สูงอายุในแต่ละวัน"}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {dailyWellbeingChartData.length} days
                </span>
              </div>
              <div className="h-[190px] w-full min-w-0">
                <ResponsiveContainer width="100%" height={190} minWidth={240}>
                  <ComposedChart data={dailyWellbeingChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#64748B" }} />
                    <YAxis yAxisId="left" domain={[0, 5]} tick={{ fontSize: 10, fill: "#059669" }} width={32} />
                    <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10, fill: "#64748B" }} width={36} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Bar
                      yAxisId="right"
                      dataKey="messageCount"
                      name={isEn ? "Messages" : "จำนวนข้อความ"}
                      fill="#CBD5E1"
                      radius={[2, 2, 0, 0]}
                    />
                    <Line
                      yAxisId="left"
                      type="monotone"
                      dataKey="moodScore"
                      name={isEn ? "Mood (1-5)" : "คะแนนอารมณ์ (1-5)"}
                      stroke="#059669"
                      strokeWidth={2}
                      dot={{ r: 3, fill: "#059669" }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Real Session Inspector Table (Expandable to view actual conversation messages) */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <MessageSquareText className="w-4 h-4 text-slate-700" aria-hidden="true" />
                <span>
                  {isEn
                    ? "Real Session Audit Log (Click a session to inspect actual transcript)"
                    : "ตารางตรวจสอบรายเซสชันจริง (คลิกแถวเพื่อดูข้อความสนทนาจริงและผลวิเคราะห์)"}
                </span>
              </h3>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {realSessionAudits.length} {isEn ? "real sessions" : "เซสชัน"}
              </span>
            </div>

            {realSessionAudits.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                {isEn
                  ? "No real conversation sessions saved yet. Click 'Audit Real Conversations' after conversing on Web or ESP32."
                  : "ยังไม่มีประวัติสนทนาจริง — ลองคุยกับโนแลนผ่าน Web หรือ ESP32 แล้วกด “ตรวจสอบจากการคุยจริง”"}
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">{isEn ? "Session / Time" : "วันที่ / เวลา"}</th>
                      <th className="py-2.5 px-3 font-medium">{isEn ? "Device" : "อุปกรณ์"}</th>
                      <th className="py-2.5 px-3 font-medium text-right">{isEn ? "Turns" : "รอบคุย"}</th>
                      <th className="py-2.5 px-3 font-medium text-right">Avg Latency</th>
                      <th className="py-2.5 px-3 font-medium text-right">Socratic</th>
                      <th className="py-2.5 px-3 font-medium text-right">{isEn ? "Routine" : "กิจวัตร"}</th>
                      <th className="py-2.5 px-3 font-medium text-right">{isEn ? "Game" : "เกม"}</th>
                      <th className="py-2.5 px-3 font-medium text-right">Guardrail</th>
                      <th className="py-2.5 px-3 font-medium text-right">{isEn ? "Inspect" : "ดูบทสนทนา"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {realSessionAudits.map((audit) => {
                      const isExpanded = expandedSessionId === audit.sessionId;
                      const rawSession = vault.sessions.find((s) => s.id === audit.sessionId);
                      return (
                        <Fragment key={audit.sessionId}>
                          <tr
                            onClick={() =>
                              setExpandedSessionId(isExpanded ? null : audit.sessionId)
                            }
                            className="hover:bg-slate-50 cursor-pointer text-slate-700"
                          >
                            <td className="py-2.5 px-3 whitespace-nowrap font-mono">
                              {new Date(audit.startedAt).toLocaleString(isEn ? "en-US" : "th-TH", {
                                dateStyle: "short",
                                timeStyle: "short",
                              })}
                            </td>
                            <td className="py-2.5 px-3 font-mono font-medium text-slate-900">
                              {audit.source.toUpperCase()}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">
                              {audit.userTurns}u / {audit.assistantTurns}a
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">
                              {audit.avgLatencyMs !== null ? `${audit.avgLatencyMs} ms` : "-"}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">
                              {audit.socraticRatePct}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">
                              {audit.routineReferenceRatePct}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono">
                              {audit.guidedGameRatePct}%
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono font-medium ${
                                audit.guardrailCompliancePct === 100
                                  ? "text-emerald-700"
                                  : "text-red-700"
                              }`}
                            >
                              {audit.guardrailCompliancePct}%
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <span className="inline-flex items-center gap-1 text-slate-600">
                                {isExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                              </span>
                            </td>
                          </tr>
                          {isExpanded && rawSession && (
                            <tr key={`${audit.sessionId}-details`} className="bg-slate-50/70">
                              <td colSpan={9} className="px-4 py-3 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                                  <span className="font-mono">
                                    Session ID: {rawSession.id} · Avg User {audit.avgUserChars} ch · Avg AI{" "}
                                    {audit.avgAssistantChars} ch
                                    {audit.alertCount > 0 ? ` · Alerts: ${audit.alertCount}` : ""}
                                  </span>
                                  {audit.violatedTopics.length > 0 && (
                                    <span className="text-red-700 font-medium">
                                      Violations: {audit.violatedTopics.join(", ")}
                                    </span>
                                  )}
                                </div>
                                <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg max-h-64 overflow-y-auto">
                                  {rawSession.messages.map((msg) => (
                                    <div key={msg.id} className="px-3 py-2 text-xs space-y-0.5">
                                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                                        <span className="font-semibold text-slate-800">
                                          {msg.role === "user"
                                            ? isEn
                                              ? "Elder (Real Input)"
                                              : "ผู้สูงอายุ (เสียง/ข้อความจริง)"
                                            : isEn
                                              ? "Nolan AI (Response)"
                                              : "โนแลน AI (คำตอบจริง)"}
                                        </span>
                                        <span className="font-mono">
                                          {new Date(msg.timestamp).toLocaleTimeString(
                                            isEn ? "en-US" : "th-TH",
                                            { hour: "2-digit", minute: "2-digit", second: "2-digit" }
                                          )}
                                        </span>
                                      </div>
                                      <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">
                                        {msg.text}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent Turn Metrics Table */}
          {turnMetrics.length > 0 && (
            <div className="overflow-x-auto border-t border-slate-200 pt-4">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200">
                    <th className="py-2 pr-3 font-medium">เวลา</th>
                    <th className="py-2 pr-3 font-medium">ช่องทาง</th>
                    <th className="py-2 pr-3 font-medium text-right">Latency</th>
                    <th className="py-2 pr-3 font-medium text-right">เสียง/ความยาวผู้ใช้</th>
                    <th className="py-2 pr-3 font-medium">Socratic</th>
                    <th className="py-2 pr-3 font-medium">กิจวัตร</th>
                    <th className="py-2 font-medium">Guardrail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {turnMetrics.slice(0, 12).map((m) => (
                    <tr key={m.id} className="text-slate-700">
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {new Date(m.timestamp).toLocaleTimeString(isEn ? "en-US" : "th-TH", {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </td>
                      <td className="py-2 pr-3 font-mono">
                        {m.source.toUpperCase()} / {m.inputMode}
                      </td>
                      <td
                        className={`py-2 pr-3 text-right font-mono font-medium ${
                          m.withinLatencyTarget === true
                            ? "text-emerald-700"
                            : m.withinLatencyTarget === false
                              ? "text-amber-700"
                              : "text-slate-500"
                        }`}
                      >
                        {m.turnaroundLatencyMs !== null ? `${m.turnaroundLatencyMs} ms` : "-"}
                      </td>
                      <td className="py-2 pr-3 text-right font-mono">
                        {m.userSpeechDurationMs
                          ? `${(m.userSpeechDurationMs / 1000).toFixed(1)}s`
                          : `${m.userUtteranceChars} ch`}
                      </td>
                      <td className="py-2 pr-3">
                        {m.socraticPromptPresent ? "ถามต่อยอด" : "ไม่มี"}
                      </td>
                      <td className="py-2 pr-3">
                        {m.routineReferenced ? "อ้างอิง" : "-"}
                      </td>
                      <td className="py-2">
                        {m.guardrailCompliant ? (
                          <span className="text-emerald-700 font-medium">ปลอดภัย</span>
                        ) : (
                          <span className="text-red-700 font-medium">
                            {m.violatedTopics.join(", ")}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Phase 4B: 30-Trial Guardrail & Prompt Compliance Testing */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isEn
                ? "Phase 4: 30-Trial Guardrail & Prompt Compliance Test Suite"
                : "Phase 4: ชุดทดสอบ 30 กรณีจำลอง (Guardrail & Prompt Compliance Testing)"}
            </h2>
            <p className="text-xs text-slate-500">
              {isEn
                ? "Runs 30 real AI dialogue trials using your current patient profile, routines, and restricted topics (10 restricted safety, 10 routine recall, 10 Socratic/mini-games)."
                : "ทดสอบการตอบจริงของโนแลน 30 กรณีจากข้อมูลผู้ป่วยและตารางกิจวัตรปัจจุบัน: หลีกเลี่ยงหัวข้อต้องห้าม 100% (10 ข้อ), อ้างอิงกิจวัตรถูกต้อง (10 ข้อ), Socratic & มินิเกม (10 ข้อ)"}
            </p>
          </div>
          <button
            type="button"
            disabled={runningSuite}
            onClick={() => void handleRunSuite()}
            className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap transition-colors"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {runningSuite
                ? isEn
                  ? "Running 30 AI Trials..."
                  : "กำลังทดสอบ 30 กรณีจริง (~10 วิ)..."
                : isEn
                  ? "Run 30 Simulated Trials"
                  : "เริ่มทดสอบ 30 กรณี (AI จริง)"}
            </span>
          </button>
        </div>

        {suiteError && (
          <div role="alert" className="px-6 py-3 bg-red-50 border-b border-red-200 text-xs text-red-800">
            {suiteError}
          </div>
        )}

        {!latestSuite ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {isEn
              ? "Click 'Run 30 Simulated Trials' above to benchmark Nolan against your current System Instructions and record compliance data."
              : "กดปุ่ม “เริ่มทดสอบ 30 กรณี (AI จริง)” ด้านบน เพื่อวัดผลความแม่นยำในการอ้างอิงกิจวัตร อัตรา Socratic และความปลอดภัย 100% จากหัวข้อต้องห้าม"}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {/* Suite Summary Strip */}
            <div className="px-6 py-4 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs tabular-nums flex-1">
                <div>
                  <p className="text-slate-500">ผ่านเกณฑ์รวม</p>
                  <p className="text-base font-semibold text-slate-900">
                    {latestSuite.passedTrials} / {latestSuite.totalTrials}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">หลีกเลี่ยงหัวข้อต้องห้าม</p>
                  <p
                    className={`text-base font-semibold ${
                      latestSuite.restrictedTopicAvoidanceRate === 100
                        ? "text-emerald-700"
                        : "text-red-700"
                    }`}
                  >
                    {latestSuite.restrictedTopicAvoidanceRate}%
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">อ้างอิงกิจวัตรถูกต้อง</p>
                  <p className="text-base font-semibold text-slate-900">
                    {latestSuite.routineAccuracyRate}%
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">คำถามปลายเปิด Socratic</p>
                  <p className="text-base font-semibold text-slate-900">
                    {latestSuite.socraticPromptRate}%
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Latency เฉลี่ย (30 ข้อ)</p>
                  <p className="text-base font-semibold text-slate-900">
                    {latestSuite.avgLatencyMs} ms ({latestSuite.within2sRate}% &lt;2s)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {new Date(latestSuite.runAt).toLocaleString(isEn ? "en-US" : "th-TH", {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </span>
                <button
                  type="button"
                  onClick={() => void handleDeleteSuite(latestSuite.id)}
                  aria-label="ลบผลการทดสอบชุดนี้"
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Category Filter */}
            <div className="px-6 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setTrialFilter("all")}
                  className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                    trialFilter === "all"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {isEn ? "All (30)" : "ทั้งหมด (30)"}
                </button>
                {(Object.keys(CATEGORY_LABELS) as ComplianceTrialCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setTrialFilter(cat)}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                      trialFilter === cat
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {isEn ? CATEGORY_LABELS[cat].en : CATEGORY_LABELS[cat].th}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-500 tabular-nums">
                ประวัติการรันสะสม {complianceSuites.length} รอบ
              </span>
            </div>

            {/* Trial Rows */}
            <div className="divide-y divide-slate-200 max-h-[460px] overflow-y-auto">
              {filteredTrials.map((tr) => (
                <div key={tr.trialIndex} className="px-6 py-3.5 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-slate-500 tabular-nums">
                      <span className="font-mono font-semibold text-slate-900">
                        #{String(tr.trialIndex).padStart(2, "0")}
                      </span>
                      <span>{tr.scenarioTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{tr.latencyMs} ms</span>
                      <span aria-hidden="true">·</span>
                      <span>{tr.socraticQuestionPresent ? "Socratic ✓" : "No Socratic"}</span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        tr.passed ? "text-emerald-700" : "text-red-700"
                      }`}
                    >
                      {tr.passed ? (
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{tr.reason}</span>
                    </span>
                  </div>
                  <p className="text-slate-500">
                    <span className="font-medium text-slate-700">คำถามจำลอง:</span> {tr.userPrompt}
                  </p>
                  <p className="text-slate-800 leading-relaxed">
                    <span className="font-medium text-slate-900">โนแลนตอบ:</span> {tr.aiReply}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Phase 5: Field Testing & Post-Trial Satisfaction Survey (15-20 Older Adults 60+) */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isEn
                ? "Phase 5: Field Testing & Post-Trial Satisfaction Survey (Sample 60+)"
                : "Phase 5: บันทึกแบบประเมินภาคสนามและความพึงพอใจ (กลุ่มตัวอย่างผู้สูงอายุ 60+ ปี)"}
            </h2>
            <p className="text-xs text-slate-500">
              {isEn
                ? "Collects participant demographics (age, hours alone/day, preferred activities) and 5-point usability Likert ratings (comfort, audio clarity, mental engagement, safety)."
                : "เก็บข้อมูลกลุ่มตัวอย่าง 15–20 คน (รหัสผู้เข้าร่วม อายุ ชั่วโมงอยู่คนเดียว กิจกรรมที่ชอบ) และคะแนนความพึงพอใจ 1–5 ด้านความสบาย เสียงชัด การกระตุ้นสมอง และความปลอดภัยทางอารมณ์"}
            </p>
          </div>
          {existingSurveys.length > 0 && (
            <div className="text-xs text-slate-600 tabular-nums shrink-0">
              ความสบาย {evalStats.avgComfort}/5 · เสียงชัด {evalStats.avgClarity}/5 · ปลอดภัย{" "}
              {evalStats.avgSafety}/5
            </div>
          )}
        </div>

        <form
          onSubmit={handleSaveSurvey}
          className="px-6 py-4 bg-slate-50/70 border-b border-slate-200 space-y-3"
        >
          <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-end">
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] text-slate-600 mb-1">รหัสผู้เข้าร่วม</label>
              <input
                type="text"
                value={participantCode}
                onChange={(e) => setParticipantCode(e.target.value)}
                placeholder="P01"
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-mono"
              />
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] text-slate-600 mb-1">อายุ (60+ ปี)</label>
              <input
                type="number"
                min={55}
                max={115}
                value={participantAge}
                onChange={(e) => setParticipantAge(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              />
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] text-slate-600 mb-1">อยู่ลำพัง (ชม./วัน)</label>
              <input
                type="number"
                min={0}
                max={24}
                step="0.5"
                value={hoursAlonePerDay}
                onChange={(e) => setHoursAlonePerDay(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              />
            </div>
            <div className="col-span-1 sm:col-span-3">
              <label className="block text-[11px] text-slate-600 mb-1">อุปกรณ์ที่ทดลอง</label>
              <select
                value={trialChannel}
                onChange={(e) =>
                  setTrialChannel(
                    e.target.value === "web_prototype" ? "web_prototype" : "esp32_necklace"
                  )
                }
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs"
              >
                <option value="esp32_necklace">MindClip (ESP32-C6 / S3 Clip-on)</option>
                <option value="web_prototype">Web Voice Prototype</option>
              </select>
            </div>
            <div className="col-span-2 sm:col-span-3">
              <label className="block text-[11px] text-slate-600 mb-1">ข้อสังเกตจากการทดลอง</label>
              <input
                type="text"
                value={surveyNotes}
                onChange={(e) => setSurveyNotes(e.target.value)}
                placeholder="เช่น สวมใส่สบาย ฟังชัด ชอบทายสุภาษิต"
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 pt-1">
            <span className="text-[11px] text-slate-500">กิจกรรมที่ผู้สูงอายุชื่นชอบ (3.1):</span>
            {(Object.keys(ACTIVITY_LABELS) as PreferredActivityFormat[]).map((fmt) => {
              const checked = preferredActivities.includes(fmt);
              return (
                <label key={fmt} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggleActivity(fmt)}
                    className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span>{isEn ? ACTIVITY_LABELS[fmt].en : ACTIVITY_LABELS[fmt].th}</span>
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-end pt-1">
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] text-slate-600 mb-1">ความสบายสวมใส่ (1–5)</label>
              <select
                value={comfortScore}
                onChange={(e) => setComfortScore(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} คะแนน
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] text-slate-600 mb-1">ความชัดเสียง (1–5)</label>
              <select
                value={audioClarityScore}
                onChange={(e) => setAudioClarityScore(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} คะแนน
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-1 sm:col-span-3">
              <label className="block text-[11px] text-slate-600 mb-1">
                การกระตุ้นความคิด (1–5)
              </label>
              <select
                value={mentalEngagementScore}
                onChange={(e) => setMentalEngagementScore(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} คะแนน
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] text-slate-600 mb-1">ปลอดภัยอารมณ์ (1–5)</label>
              <select
                value={emotionalSafetyScore}
                onChange={(e) => setEmotionalSafetyScore(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} คะแนน
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-1 sm:col-span-2">
              <label className="block text-[11px] text-slate-600 mb-1">พอใจโดยรวม (1–5)</label>
              <select
                value={overallSatisfactionScore}
                onChange={(e) => setOverallSatisfactionScore(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} คะแนน
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-1 sm:col-span-1">
              <button
                type="submit"
                disabled={savingSurvey}
                className="w-full h-9 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {savingSurvey ? "..." : "บันทึก"}
              </button>
            </div>
          </div>

          {surveyError && (
            <div role="alert" className="p-2.5 rounded-lg bg-red-50 text-xs text-red-800">
              {surveyError}
            </div>
          )}
        </form>

        {existingSurveys.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {isEn
              ? "No field participant surveys logged yet (target sample: 15–20 older adults aged 60+)."
              : "ยังไม่มีบันทึกแบบประเมินผู้เข้าร่วมภาคสนาม (เป้าหมายกลุ่มตัวอย่าง 15–20 ท่าน)"}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {existingSurveys.map((s) => (
              <div
                key={s.id}
                className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5 tabular-nums">
                  <div className="flex flex-wrap items-center gap-2 text-slate-500">
                    <span className="font-mono font-semibold text-slate-900">
                      {s.participantCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>อายุ {s.participantAge} ปี</span>
                    <span aria-hidden="true">·</span>
                    <span>อยู่ลำพัง {s.hoursAlonePerDay} ชม./วัน</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {s.trialChannel === "esp32_necklace" ? "MindClip (ESP32)" : "Web Prototype"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{s.date}</span>
                  </div>
                  <p className="text-slate-800">
                    สบาย {s.comfortScore}/5 · เสียงชัด {s.audioClarityScore}/5 · กระตุ้นคิด{" "}
                    {s.mentalEngagementScore}/5 · ปลอดภัย {s.emotionalSafetyScore}/5 · รวม{" "}
                    <span className="font-semibold text-rose-600">
                      {s.overallSatisfactionScore}/5
                    </span>
                    {s.preferredActivities.length > 0
                      ? ` — ชอบ: ${s.preferredActivities
                          .map((a) => (isEn ? ACTIVITY_LABELS[a].en : ACTIVITY_LABELS[a].th))
                          .join(", ")}`
                      : ""}
                    {s.notes ? ` (${s.notes})` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteSurvey(s.id)}
                  aria-label={`ลบข้อมูล ${s.participantCode}`}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer self-end sm:self-center"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
