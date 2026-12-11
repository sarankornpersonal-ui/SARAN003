import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Check, Download, Play, Trash2, X } from "lucide-react";
import type {
  CareVaultSnapshot,
  ComplianceTrialCategory,
  PreferredActivityFormat,
  SpokenLanguage,
} from "../types/assistant";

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

  const turnMetrics = vault.turnMetrics || [];
  const complianceSuites = vault.complianceSuites || [];
  const latestSuite = complianceSuites[0] || null;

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
      .slice(0, 30)
      .reverse()
      .map((t, index) => ({
        turn: `#${index + 1}`,
        latencyMs: t.turnaroundLatencyMs,
        source: t.source.toUpperCase(),
        timeLabel: new Date(t.timestamp).toLocaleTimeString(isEn ? "en-US" : "th-TH", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      }));
  }, [turnMetrics, isEn]);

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

  const handleDownloadCsv = async (dataset: "turns" | "trials" | "surveys") => {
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
                ? "Real-Time Conversational AI Necklace evaluation: turnaround latency (<2.0s), Socratic prompting rate, 30-trial guardrail compliance, and Phase 5 elderly usability surveys."
                : "บันทึกข้อมูลจริงสำหรับรายงานโครงงานสร้อยคอ AI: วัดความหน่วงตอบกลับ (เป้าหมาย < 2.0 วินาที), อัตราการถามปลายเปิดแบบ Socratic, ทดสอบ 30 กรณีจำลอง และแบบสอบถามกลุ่มตัวอย่าง 60+ ปี"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                : "บันทึกแบบสอบถามหลังทดลองใช้สร้อยคอ AI"}
            </p>
          </div>
        </div>
      </section>

      {/* Phase 4A: Real Turnaround Latency Chart & Quantitative Interaction Logs */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isEn
                ? "Phase 4: Turnaround Response Latency (< 2,000 ms Threshold)"
                : "Phase 4: กราฟและบันทึกเวลาตอบสนองจริง (End-of-Speech -> AI Audio Onset)"}
            </h2>
            <p className="text-xs text-slate-500">
              {isEn
                ? "Measured automatically across real Web microphone and ESP32-S3 necklace voice turns."
                : "วัดอัตโนมัติจากจุดสิ้นสุดเสียงพูดของผู้สูงอายุจนถึงจังหวะเสียงตอบกลับแรกของโนแลน (เส้นประสีแดง = เกณฑ์เป้าหมาย 2,000 ms)"}
            </p>
          </div>
          <span className="text-xs text-slate-500 tabular-nums shrink-0">
            {turnMetrics.length} {isEn ? "recorded turns" : "เทิร์นที่บันทึกแล้ว"}
          </span>
        </div>

        {latencyChartData.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {isEn
              ? "No voice or text latency measurements yet. Start a conversation on the Talk tab or connect your ESP32-S3 device to record live turnaround latency."
              : "ยังไม่มีข้อมูลเวลาตอบสนอง — ลองสนทนาในแท็บ “สนทนา” หรือเชื่อมต่อสร้อยคอ ESP32-S3 เพื่อบันทึกความหน่วงและอัตราคำถามกระตุ้นคิดจริง"}
          </div>
        ) : (
          <div className="p-6 space-y-5 min-w-0">
            <div className="h-56 w-full min-w-0">
              <ResponsiveContainer width="100%" height={224} minWidth={240}>
                <LineChart data={latencyChartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="turn" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: "#64748B" }}
                    unit=" ms"
                    width={64}
                  />
                  <Tooltip
                    formatter={(value) => [`${String(value ?? "")} ms`, "Turnaround Latency"]}
                    labelFormatter={(_label, payload) => {
                      const p = payload?.[0]?.payload as
                        | { timeLabel?: string; source?: string }
                        | undefined;
                      return p ? `${p.timeLabel} · ${p.source}` : "";
                    }}
                  />
                  <ReferenceLine
                    y={2000}
                    stroke="#E11D48"
                    strokeDasharray="4 4"
                    label={{ value: "Target 2000ms", position: "insideTopRight", fontSize: 11, fill: "#E11D48" }}
                  />
                  <Line
                    type="monotone"
                    dataKey="latencyMs"
                    stroke="#0F172A"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "#E11D48" }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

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
          </div>
        )}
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
                <option value="esp32_necklace">ESP32 AI Necklace (&lt;80g)</option>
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
                      {s.trialChannel === "esp32_necklace" ? "ESP32 Necklace" : "Web Prototype"}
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
