import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  HelpCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { MoodTrendChart } from "./MoodTrendChart";
import type {
  CareVaultSnapshot,
  FactCheckVerdict,
  MemoryTestForm,
  MemoryTestPhase,
  RoutineCategory,
  SpokenLanguage,
} from "../types/assistant";

export type OverviewTargetTab = "profile" | "routines" | "logs" | "esp32" | "eval" | "architecture";

interface AllInOneDailySummaryPanelProps {
  language: SpokenLanguage;
  vault: CareVaultSnapshot;
  onAuthFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onRefreshVault: () => Promise<void>;
  onRefreshSummary: () => Promise<void>;
  onNavigateTab: (tab: OverviewTargetTab) => void;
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

function getBangkokDateKey(ts: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ts));
}

export function AllInOneDailySummaryPanel({
  language,
  vault,
  onAuthFetch,
  onRefreshVault,
  onRefreshSummary,
  onNavigateTab,
}: AllInOneDailySummaryPanelProps) {
  const isEn = language === "en";
  const todayIso = getBangkokDateKey(Date.now());

  const [selectedDate, setSelectedDate] = useState<string>("all");
  const [refreshingKey, setRefreshingKey] = useState<string | null>(null);
  const [confirmDeleteDay, setConfirmDeleteDay] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [actionNotice, setActionNotice] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Conversation filters
  const [sessionFilter, setSessionFilter] = useState<"all" | "web" | "esp32">("all");
  const [historyQuery, setHistoryQuery] = useState("");
  const [expandedSessionMap, setExpandedSessionMap] = useState<Record<string, boolean>>({});

  // Fact-check filter
  const [factCheckFilter, setFactCheckFilter] = useState<
    "all" | "verified_true" | "fake_or_misleading" | "scam_alert"
  >("all");

  // Quick routine add form
  const [newTime, setNewTime] = useState("10:00");
  const [newCategory, setNewCategory] = useState<RoutineCategory>("medication");
  const [newTitle, setNewTitle] = useState("");
  const [newDetails, setNewDetails] = useState("");
  const [savingRoutine, setSavingRoutine] = useState(false);

  // Quick working memory add form
  const [wmPhase, setWmPhase] = useState<MemoryTestPhase>("daily_training");
  const [wmForm, setWmForm] = useState<MemoryTestForm>("custom");
  const [wmWordScore, setWmWordScore] = useState("3");
  const [wmWordTotal, setWmWordTotal] = useState("3");
  const [wmDigitF, setWmDigitF] = useState("4");
  const [wmDigitB, setWmDigitB] = useState("3");
  const [wmNotes, setWmNotes] = useState("");
  const [savingWm, setSavingWm] = useState(false);

  const patientDisplayName =
    [vault.profile.honorific, vault.profile.nickname || vault.profile.fullName]
      .filter(Boolean)
      .join(" ")
      .trim() || (isEn ? "Elder" : "ผู้สูงอายุ");

  const availableDates = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of vault.dailySummaries) {
      map.set(d.date, d.thaiDateLabel);
    }
    for (const s of vault.sessions) {
      const k = getBangkokDateKey(s.messages[0]?.timestamp || s.startedAt);
      if (!map.has(k)) map.set(k, k);
    }
    for (const a of vault.alerts) {
      const k = getBangkokDateKey(a.timestamp);
      if (!map.has(k)) map.set(k, k);
    }
    for (const fc of vault.factCheckHistory) {
      const k = fc.date || getBangkokDateKey(fc.timestamp);
      if (!map.has(k)) map.set(k, k);
    }
    for (const wm of vault.workingMemoryRecords) {
      const k = wm.date || getBangkokDateKey(wm.timestamp);
      if (!map.has(k)) map.set(k, k);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [vault]);

  const filteredSummaries = useMemo(
    () =>
      selectedDate === "all"
        ? vault.dailySummaries
        : vault.dailySummaries.filter((d) => d.date === selectedDate),
    [vault.dailySummaries, selectedDate]
  );

  const filteredAlerts = useMemo(
    () =>
      selectedDate === "all"
        ? vault.alerts
        : vault.alerts.filter((a) => getBangkokDateKey(a.timestamp) === selectedDate),
    [vault.alerts, selectedDate]
  );

  const filteredSessions = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return vault.sessions.filter((s) => {
      if (sessionFilter !== "all" && s.source !== sessionFilter) return false;
      const d = getBangkokDateKey(s.messages[0]?.timestamp || s.startedAt);
      if (selectedDate !== "all" && d !== selectedDate) return false;
      if (q && !s.messages.some((m) => m.text.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [vault.sessions, sessionFilter, selectedDate, historyQuery]);

  const filteredFactChecks = useMemo(() => {
    return (vault.factCheckHistory || []).filter((fc) => {
      const d = fc.date || getBangkokDateKey(fc.timestamp);
      if (selectedDate !== "all" && d !== selectedDate) return false;
      if (factCheckFilter === "all") return true;
      if (factCheckFilter === "verified_true") return fc.verdict === "verified_true";
      if (factCheckFilter === "scam_alert") return fc.verdict === "scam_alert";
      return fc.verdict === "false_or_fake_news" || fc.verdict === "misleading_or_partial";
    });
  }, [vault.factCheckHistory, selectedDate, factCheckFilter]);

  const filteredMemoryRecords = useMemo(() => {
    const all = vault.workingMemoryRecords || [];
    if (selectedDate === "all") return all;
    return all.filter((wm) => (wm.date || getBangkokDateKey(wm.timestamp)) === selectedDate);
  }, [vault.workingMemoryRecords, selectedDate]);

  const activeRoutines = useMemo(() => vault.routines.filter((r) => r.enabled), [vault.routines]);
  const routinesDoneToday = useMemo(
    () => activeRoutines.filter((r) => r.lastCompletedDate === todayIso).length,
    [activeRoutines, todayIso]
  );

  const unackedAlertsCount = useMemo(
    () => vault.alerts.filter((a) => !a.acknowledged).length,
    [vault.alerts]
  );

  const esp32OnlineCount = useMemo(
    () => vault.esp32Devices.filter((d) => d.connected).length,
    [vault.esp32Devices]
  );

  const evalStats = useMemo(() => {
    const metrics = vault.turnMetrics || [];
    const latencies = metrics
      .map((m) => m.turnaroundLatencyMs)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const avgLatency =
      latencies.length > 0
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
        : null;
    const guardPass = metrics.filter((m) => m.guardrailCompliant).length;
    const guardPct = metrics.length > 0 ? Math.round((guardPass / metrics.length) * 100) : 100;
    return {
      totalTurns: metrics.length,
      avgLatency,
      guardPct,
      surveysCount: (vault.fieldSurveys || []).length,
      suitesCount: (vault.complianceSuites || []).length,
    };
  }, [vault.turnMetrics, vault.fieldSurveys, vault.complianceSuites]);

  const notify = (type: "ok" | "err", text: string) => {
    setActionNotice({ type, text });
  };

  const handleRefreshAllSummaries = async (dateIso?: string) => {
    const key = dateIso || "all";
    setRefreshingKey(key);
    setActionNotice(null);
    try {
      const res = await onAuthFetch("/api/care/daily-summaries/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          dateIso ? { date: dateIso, language } : { forceAll: true, language }
        ),
      });
      if (!res.ok) {
        notify("err", isEn ? "Could not generate daily summary." : "ไม่สามารถสร้างสรุปประจำวันได้");
        return;
      }
      await onRefreshVault();
      await onRefreshSummary();
      notify(
        "ok",
        dateIso
          ? isEn
            ? `Saved daily summary for ${dateIso}.`
            : `สร้างและบันทึกสรุปประจำวัน ${dateIso} ลงคลังเข้ารหัสเรียบร้อยแล้ว`
          : isEn
            ? "Updated and saved all daily summaries."
            : "อัปเดตและบันทึกสรุปประจำวันทุกวันลงคลังเข้ารหัสเรียบร้อยแล้ว"
      );
    } finally {
      setRefreshingKey(null);
    }
  };

  const handleDeleteDay = async (dateIso: string) => {
    setDeletingKey(`day:${dateIso}`);
    setActionNotice(null);
    try {
      const res = await onAuthFetch(`/api/care/daily-summaries/${encodeURIComponent(dateIso)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        notify("err", isEn ? "Failed to delete day records." : "ไม่สามารถลบข้อมูลของวันนี้ได้");
        return;
      }
      setConfirmDeleteDay(null);
      if (selectedDate === dateIso) {
        setSelectedDate("all");
      }
      await onRefreshVault();
      await onRefreshSummary();
      notify(
        "ok",
        isEn ? `Deleted all records for ${dateIso}.` : `ลบข้อมูลและสรุปของวันที่ ${dateIso} เรียบร้อยแล้ว`
      );
    } finally {
      setDeletingKey(null);
    }
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    const res = await onAuthFetch(`/api/care/alerts/${encodeURIComponent(alertId)}/ack`, {
      method: "POST",
    });
    if (res.ok) {
      await onRefreshVault();
      await onRefreshSummary();
    }
  };

  const handleDeleteAlert = async (alertId: string) => {
    setDeletingKey(`alt:${alertId}`);
    try {
      const res = await onAuthFetch(`/api/care/alerts/${encodeURIComponent(alertId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await onRefreshVault();
        await onRefreshSummary();
        notify("ok", isEn ? "Alert deleted and saved." : "ลบการแจ้งเตือนและบันทึกข้อมูลแล้ว");
      }
    } finally {
      setDeletingKey(null);
    }
  };

  const handleCheckInRoutine = async (id: string, completed: boolean) => {
    const res = await onAuthFetch(`/api/care/routines/${encodeURIComponent(id)}/checkin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completed }),
    });
    if (res.ok) {
      await onRefreshVault();
      await onRefreshSummary();
      notify(
        "ok",
        isEn ? "Routine check-in saved." : "บันทึกเช็กอินกิจวัตรและอัปเดตสรุปวันนี้แล้ว"
      );
    }
  };

  const handleQuickAddRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setSavingRoutine(true);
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
      if (res.ok) {
        setNewTitle("");
        setNewDetails("");
        await onRefreshVault();
        await onRefreshSummary();
        notify("ok", isEn ? "Routine saved." : "บันทึกกิจวัตรใหม่ลงคลังเรียบร้อยแล้ว");
      }
    } finally {
      setSavingRoutine(false);
    }
  };

  const handleDeleteRoutine = async (id: string) => {
    setDeletingKey(`rt:${id}`);
    try {
      const res = await onAuthFetch(`/api/care/routines/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await onRefreshVault();
        await onRefreshSummary();
        notify("ok", isEn ? "Routine deleted." : "ลบรายการกิจวัตรเรียบร้อยแล้ว");
      }
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    setDeletingKey(`sess:${sessionId}`);
    try {
      const res = await onAuthFetch(`/api/care/sessions/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setExpandedSessionMap((prev) => {
          const next = { ...prev };
          delete next[sessionId];
          return next;
        });
        await onRefreshVault();
        await onRefreshSummary();
        notify("ok", isEn ? "Conversation deleted." : "ลบบทสนทนาและอัปเดตสรุปรายวันแล้ว");
      }
    } finally {
      setDeletingKey(null);
    }
  };

  const handleDeleteFactCheck = async (id: string) => {
    setDeletingKey(`fc:${id}`);
    try {
      const res = await onAuthFetch(`/api/care/fact-checks/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await onRefreshVault();
        await onRefreshSummary();
        notify("ok", isEn ? "Fact-check record deleted." : "ลบประวัติตรวจข่าวเรียบร้อยแล้ว");
      }
    } finally {
      setDeletingKey(null);
    }
  };

  const handleSaveWorkingMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWm(true);
    try {
      const res = await onAuthFetch("/api/care/working-memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phase: wmPhase,
          form: wmForm,
          wordRecallScore: wmWordScore !== "" ? Number(wmWordScore) : null,
          wordTotal: wmWordTotal !== "" ? Number(wmWordTotal) : 3,
          digitSpanForward: wmDigitF !== "" ? Number(wmDigitF) : null,
          digitSpanBackward: wmDigitB !== "" ? Number(wmDigitB) : null,
          notes: wmNotes.trim(),
        }),
      });
      if (res.ok) {
        setWmNotes("");
        await onRefreshVault();
        notify("ok", isEn ? "Memory test saved." : "บันทึกผลทดสอบความจำและอัปเดตสรุปวันนี้แล้ว");
      }
    } finally {
      setSavingWm(false);
    }
  };

  const handleDeleteWorkingMemory = async (id: string) => {
    setDeletingKey(`wm:${id}`);
    try {
      const res = await onAuthFetch(`/api/care/working-memory/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await onRefreshVault();
        notify("ok", isEn ? "Memory record deleted." : "ลบบันทึกความจำเรียบร้อยแล้ว");
      }
    } finally {
      setDeletingKey(null);
    }
  };

  const handleRevokeEsp32Token = async (id: string) => {
    setDeletingKey(`esp:${id}`);
    try {
      const res = await onAuthFetch(`/api/care/esp32/tokens/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await onRefreshVault();
        notify("ok", isEn ? "ESP32 token revoked." : "ลบสิทธิ์อุปกรณ์ ESP32 เรียบร้อยแล้ว");
      }
    } finally {
      setDeletingKey(null);
    }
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
      a.download = `ounjai-all-in-one-${todayIso}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  const getVerdictMeta = (verdict: FactCheckVerdict) => {
    if (verdict === "verified_true") {
      return { textClass: "text-emerald-700", Icon: CheckCircle2 };
    }
    if (verdict === "misleading_or_partial") {
      return { textClass: "text-amber-700", Icon: AlertTriangle };
    }
    if (verdict === "false_or_fake_news" || verdict === "scam_alert") {
      return { textClass: "text-rose-700", Icon: ShieldAlert };
    }
    return { textClass: "text-slate-700", Icon: HelpCircle };
  };

  return (
    <div className="space-y-6">
      {/* Header & Single-Page Controls */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-slate-900">
              {isEn
                ? `All-in-One Daily Summary · ${patientDisplayName}`
                : `สรุปรวมทุกวัน & ทุกฟังก์ชันในหน้าเดียว · ${patientDisplayName}`}
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              {isEn
                ? "Auto-saved encrypted daily summaries, conversations, alerts, routines, fact-checks, working memory, evaluation metrics, and ESP32 hardware status — with per-item and per-day delete."
                : "รวมทุกฟังก์ชันไว้หน้าเดียว บันทึกลงคลังเข้ารหัส AES-256-GCM ทุกครั้งที่ใช้งาน และสร้างสรุปรายวันให้อัตโนมัติทุกวัน พร้อมปุ่มลบข้อมูลรายรายการหรือทั้งวัน"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label={isEn ? "Filter by date" : "เลือกดูตามวันที่"}
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setConfirmDeleteDay(null);
              }}
              className="h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 focus:bg-white focus:outline-none focus:border-rose-500"
            >
              <option value="all">
                {isEn
                  ? `All Days (${availableDates.length})`
                  : `ทุกวันที่มีบันทึก (${availableDates.length} วัน)`}
              </option>
              {availableDates.map(([dateKey, thaiLabel]) => (
                <option key={dateKey} value={dateKey}>
                  {dateKey === todayIso
                    ? `${isEn ? "Today" : "วันนี้"} (${dateKey})`
                    : `${dateKey} · ${thaiLabel}`}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={refreshingKey !== null || availableDates.length === 0}
              onClick={() =>
                void handleRefreshAllSummaries(selectedDate === "all" ? undefined : selectedDate)
              }
              className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshingKey !== null ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>
                {refreshingKey !== null
                  ? isEn
                    ? "Summarizing..."
                    : "กำลังสร้างสรุป..."
                  : selectedDate === "all"
                    ? isEn
                      ? "Generate All Daily Summaries"
                      : "สรุปทุกวัน (AI)"
                    : isEn
                      ? "Summarize Selected Day"
                      : "สรุปวันนี้ (AI)"}
              </span>
            </button>

            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportJson()}
              className="h-9 px-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isEn ? "Export JSON" : "ส่งออก JSON"}</span>
            </button>
          </div>
        </div>

        {actionNotice && (
          <div
            role="status"
            className={`px-4 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
              actionNotice.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            <span>{actionNotice.text}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-[11px] underline cursor-pointer shrink-0"
            >
              {isEn ? "Dismiss" : "ปิด"}
            </button>
          </div>
        )}

        {/* 4-Column Tabular KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-200 tabular-nums">
          <div>
            <p className="text-[11px] text-slate-500">
              {isEn ? "Summarized Days" : "วันที่มีบันทึกสรุป"}
            </p>
            <p className="text-lg font-semibold text-slate-900 mt-0.5">
              {filteredSummaries.length} {isEn ? "days" : "วัน"}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">
              {isEn ? "Conversations (Web / ESP32)" : "สนทนาทั้งหมด (Web / ESP32)"}
            </p>
            <p className="text-lg font-semibold text-slate-900 mt-0.5">
              {filteredSessions.length} {isEn ? "sessions" : "ครั้ง"}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">
              {isEn ? "Routines Completed Today" : "กิจวัตรวันนี้"}
            </p>
            <p className="text-lg font-semibold text-emerald-700 mt-0.5">
              {routinesDoneToday}/{activeRoutines.length}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">
              {isEn ? "Alerts · Fact-Checks" : "แจ้งเตือนรอดูแล · ตรวจข่าว"}
            </p>
            <p className="text-lg font-semibold text-slate-900 mt-0.5">
              <span className={unackedAlertsCount > 0 ? "text-rose-600" : ""}>
                {unackedAlertsCount}
              </span>
              <span className="text-slate-400 font-normal"> · </span>
              <span>{filteredFactChecks.length}</span>
            </p>
          </div>
        </div>
      </section>

      {/* Mood Trend Line Chart across All Days */}
      <MoodTrendChart
        summaries={vault.dailySummaries}
        language={language}
        patientName={patientDisplayName}
      />

      {/* Section 1: Daily Summaries (Every Day) with AI Refresh & Whole-Day Delete */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isEn ? "1. Daily Summaries (Every Active Day)" : "1. สรุปประจำวันทุกวัน (บันทึกอัตโนมัติ)"}
            </h2>
            <p className="text-xs text-slate-500">
              {isEn
                ? "Includes conversations, mood scores, safety alerts, fact-checks, and memory exercises."
                : "ครอบคลุมบทสนทนา อารมณ์รายวัน เหตุการณ์แจ้งเตือน ข่าวที่ตรวจสอบ ความจำ และกิจวัตรประจำวัน"}
            </p>
          </div>
          <span className="text-xs text-slate-500 tabular-nums shrink-0">
            {filteredSummaries.length} {isEn ? "days" : "วัน"}
          </span>
        </div>

        {filteredSummaries.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {isEn
              ? "No daily records yet. Start a conversation, check a routine, or run a fact-check to generate today's summary."
              : "ยังไม่มีข้อมูลบันทึกประจำวัน — เมื่อเริ่มสนทนา เช็กอินกิจวัตร ตรวจข่าว หรือฝึกความจำ สรุปของทุกวันจะถูกบันทึกที่นี่โดยอัตโนมัติ"}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredSummaries.map((day) => {
              const isToday = day.date === todayIso;
              const isSelected = selectedDate === day.date;
              const isRefreshingThis =
                refreshingKey === day.date || refreshingKey === "all";
              const isConfirming = confirmDeleteDay === day.date;
              const isDeletingThis = deletingKey === `day:${day.date}`;

              return (
                <div key={day.date} className="px-6 py-5 space-y-3">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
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
                          {isEn ? "Mood" : "อารมณ์"} {day.moodScore ?? 3}/5 ·{" "}
                          {day.moodLabel || (isEn ? "Steady" : "ปกติ")}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {isEn ? `${day.sessionCount} chats` : `สนทนา ${day.sessionCount} ครั้ง`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {isEn ? `${day.messageCount} msgs` : `${day.messageCount} ข้อความ`}
                        </span>
                        {day.sources.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{day.sources.map((s) => s.toUpperCase()).join(", ")}</span>
                          </>
                        )}
                        {day.alertCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-rose-600 font-medium">
                              {isEn ? `${day.alertCount} alerts` : `แจ้งเตือน ${day.alertCount} รายการ`}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>
                          {day.generatedBy === "ai"
                            ? isEn
                              ? "AI Saved"
                              : "สรุปด้วย AI แล้ว"
                            : isEn
                              ? "Auto Saved"
                              : "บันทึกอัตโนมัติ"}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedDate(isSelected ? "all" : day.date)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                          isSelected
                            ? "border-rose-600 bg-rose-50 text-rose-700"
                            : "border-slate-200 hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        {isSelected
                          ? isEn
                            ? "Show All Days"
                            : "แสดงทุกวัน"
                          : isEn
                            ? "Focus This Day"
                            : "ดูข้อมูลวันนี้"}
                      </button>

                      <button
                        type="button"
                        disabled={refreshingKey !== null}
                        onClick={() => void handleRefreshAllSummaries(day.date)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${isRefreshingThis ? "animate-spin" : ""}`}
                          aria-hidden="true"
                        />
                        <span>{isEn ? "Re-summarize AI" : "อัปเดตสรุป AI"}</span>
                      </button>

                      {isConfirming ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isDeletingThis}
                            onClick={() => void handleDeleteDay(day.date)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            {isDeletingThis
                              ? "..."
                              : isEn
                                ? "Confirm Delete Day"
                                : "ยืนยันลบทั้งวันนี้"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDay(null)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                          >
                            {isEn ? "Cancel" : "ยกเลิก"}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDay(day.date)}
                          aria-label={isEn ? `Delete all data for ${day.date}` : `ลบข้อมูลวันที่ ${day.date}`}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-xs text-slate-500 hover:text-red-700 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isEn ? "Delete Day" : "ลบข้อมูลวันนี้"}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-slate-800 leading-relaxed">{day.summaryText}</p>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-x-6 gap-y-1 text-xs text-slate-600">
                    <div>
                      <span className="font-medium text-slate-700">
                        {isEn ? "Topics: " : "หัวข้อสำคัญ: "}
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

      {/* Section 2: Safety & SOS Alerts + Daily Routines (2-column desktop split) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* 2A. Caregiver Alerts & SOS */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isEn ? "2. Safety & SOS Alerts" : "2. แจ้งเตือนฉุกเฉินและเหตุเสี่ยง (SOS)"}
              </h2>
              <p className="text-xs text-slate-500">
                {isEn
                  ? "Auto-detected distress, scam risks, and 3s ESP32 SOS button alerts."
                  : "ตรวจจับคำพูดเสี่ยงภัย มิจฉาชีพ อาการป่วย และปุ่ม SOS 3 วินาที"}
              </p>
            </div>
            <span className="text-xs text-slate-500 tabular-nums shrink-0">
              {filteredAlerts.length} {isEn ? "items" : "รายการ"}
            </span>
          </div>

          {filteredAlerts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {isEn ? "No alerts recorded for this view." : "ไม่พบการแจ้งเตือนฉุกเฉินในช่วงวันที่เลือก"}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[420px] overflow-y-auto">
              {filteredAlerts.map((al) => (
                <div key={al.id} className="px-6 py-4 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                      <span
                        className={
                          al.acknowledged ? "text-slate-600" : "text-rose-600 font-semibold"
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
                    </div>
                    <p className="text-sm font-medium text-slate-900">{al.summary}</p>
                    {al.excerpt && <p className="text-xs text-slate-600">“{al.excerpt}”</p>}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!al.acknowledged && (
                      <button
                        type="button"
                        onClick={() => void handleAcknowledgeAlert(al.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                      >
                        {isEn ? "Ack" : "รับทราบ"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={deletingKey === `alt:${al.id}`}
                      onClick={() => void handleDeleteAlert(al.id)}
                      aria-label={isEn ? "Delete alert" : "ลบการแจ้งเตือนนี้"}
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2B. Daily Routines & Medications */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isEn ? "3. Daily Routines & Medications" : "3. ตารางกิจวัตร & การทานยา"}
              </h2>
              <p className="text-xs text-slate-500">
                {isEn
                  ? "Check-in directly here or add a reminder — automatically updates today's summary."
                  : "เช็กอิน เพิ่มรายการ หรือลบกิจวัตรได้ทันที (บันทึกลงคลังเข้ารหัสทุกครั้ง)"}
              </p>
            </div>
            <span className="text-xs text-emerald-700 font-semibold tabular-nums shrink-0">
              {routinesDoneToday}/{activeRoutines.length}
            </span>
          </div>

          <form
            onSubmit={handleQuickAddRoutine}
            className="px-6 py-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-12 gap-2 items-center"
          >
            <input
              type="time"
              aria-label="เวลา"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="col-span-3 sm:col-span-2 h-8 px-2 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
            />
            <select
              aria-label="หมวดหมู่"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as RoutineCategory)}
              className="col-span-4 sm:col-span-3 h-8 px-2 rounded-lg bg-white border border-slate-200 text-xs"
            >
              <option value="medication">ทานยา</option>
              <option value="hydration">ดื่มน้ำ</option>
              <option value="meal">อาหาร</option>
              <option value="safety">ปลอดภัย</option>
              <option value="activity">กิจกรรม</option>
            </select>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={isEn ? "Add routine (e.g. Heart pill)" : "เพิ่มชื่อกิจวัตร..."}
              className="col-span-5 sm:col-span-5 h-8 px-2.5 rounded-lg bg-white border border-slate-200 text-xs"
            />
            <button
              type="submit"
              disabled={savingRoutine || !newTitle.trim()}
              className="col-span-12 sm:col-span-2 h-8 px-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isEn ? "Add" : "เพิ่ม"}</span>
            </button>
          </form>

          {vault.routines.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {isEn ? "No routines configured yet." : "ยังไม่มีรายการกิจวัตร"}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[360px] overflow-y-auto">
              {vault.routines.map((rt) => {
                const doneToday = rt.lastCompletedDate === todayIso;
                return (
                  <div key={rt.id} className="px-6 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                        <span className="font-mono font-semibold text-slate-900">{rt.time}</span>
                        <span aria-hidden="true">·</span>
                        <span>{CATEGORY_LABELS[rt.category] || rt.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className={doneToday ? "text-emerald-700 font-medium" : ""}>
                          {doneToday ? (isEn ? "Done today" : "ทำแล้ววันนี้") : isEn ? "Pending" : "รอเช็กอิน"}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-slate-900 truncate">{rt.title}</p>
                      {rt.details && <p className="text-xs text-slate-500 truncate">{rt.details}</p>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCheckInRoutine(rt.id, !doneToday)}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                          doneToday
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{doneToday ? (isEn ? "Done" : "ทำแล้ว") : isEn ? "Check" : "เช็กอิน"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingKey === `rt:${rt.id}`}
                        onClick={() => void handleDeleteRoutine(rt.id)}
                        aria-label={`ลบ ${rt.title}`}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Section 4: Full Conversation Logs (Web + ESP32) */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isEn ? "4. Conversation History (Web & ESP32)" : "4. ประวัติการสนทนาทั้งหมด (Web & ESP32)"}
            </h2>
            <p className="text-xs text-slate-500">
              {isEn
                ? "Auto-saved turns with automatic PII redaction and per-session delete."
                : "บันทึกบทสนทนาอัตโนมัติพร้อมระบบซ่อนข้อมูลส่วนตัว และลบเฉพาะเซสชันได้"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={historyQuery}
                onChange={(e) => setHistoryQuery(e.target.value)}
                placeholder={isEn ? "Search transcript..." : "ค้นหาคำพูด..."}
                className="h-8 pl-8 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
              {(
                [
                  { id: "all", label: isEn ? "All" : "ทั้งหมด" },
                  { id: "web", label: "WEB" },
                  { id: "esp32", label: "ESP32" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSessionFilter(opt.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer transition-colors ${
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
        </div>

        {filteredSessions.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            {isEn ? "No conversation logs match the filter." : "ไม่พบบทสนทนาที่ตรงกับตัวกรอง"}
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredSessions.map((sess, idx) => {
              const isOpen = expandedSessionMap[sess.id] ?? idx === 0;
              const toggle = () =>
                setExpandedSessionMap((prev) => ({
                  ...prev,
                  [sess.id]: !(prev[sess.id] ?? idx === 0),
                }));

              return (
                <div key={sess.id} className="px-6 py-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={toggle}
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
                        onClick={toggle}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs text-slate-700 cursor-pointer"
                      >
                        {isOpen ? (isEn ? "Collapse" : "ย่อ") : isEn ? "Expand" : "ดูบทสนทนา"}
                      </button>
                      <button
                        type="button"
                        disabled={deletingKey === `sess:${sess.id}`}
                        onClick={() => void handleDeleteSession(sess.id)}
                        aria-label="ลบประวัติสนทนา"
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="pt-3 border-t border-slate-200 space-y-2.5 max-h-[340px] overflow-y-auto">
                      {sess.messages.map((m) => (
                        <div
                          key={m.id}
                          className={`flex flex-col ${
                            m.role === "user" ? "items-end" : "items-start"
                          }`}
                        >
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 mb-1 tabular-nums">
                            <span className="font-medium text-slate-700">
                              {m.role === "user" ? patientDisplayName : "น้องอุ่นใจ"}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {new Date(m.timestamp).toLocaleTimeString("th-TH", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                          <div
                            className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm leading-relaxed ${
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

      {/* Section 5 & 6: AI Fact-Check Archive & Immediate Working Memory */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* 5. AI Fact-Check & Scam Detection History */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isEn ? "5. AI Fact-Check & Scam Log" : "5. ประวัติ AI ตรวจจับข่าวปลอม & มิจฉาชีพ"}
              </h2>
              <p className="text-xs text-slate-500">
                {isEn
                  ? "Every rumor verified from voice or web checker."
                  : "บันทึกทุกข่าวที่ตรวจสอบพร้อมคำอธิบายและลิงก์อ้างอิง"}
              </p>
            </div>
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
              {(
                [
                  { id: "all", label: isEn ? "All" : "ทั้งหมด" },
                  { id: "verified_true", label: isEn ? "True" : "จริง" },
                  { id: "fake_or_misleading", label: isEn ? "Fake" : "ปลอม" },
                  { id: "scam_alert", label: isEn ? "Scam" : "โกง" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFactCheckFilter(opt.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                    factCheckFilter === opt.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filteredFactChecks.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {isEn ? "No fact-check entries in this range." : "ยังไม่มีประวัติตรวจข่าวในช่วงวันที่เลือก"}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[420px] overflow-y-auto">
              {filteredFactChecks.map((fc) => {
                const meta = getVerdictMeta(fc.verdict);
                const Icon = meta.Icon;
                return (
                  <div key={fc.id} className="px-6 py-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                          <span className={`inline-flex items-center gap-1 font-semibold ${meta.textClass}`}>
                            <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{isEn ? fc.verdictLabelEn : fc.verdictLabelTh}</span>
                          </span>
                          <span aria-hidden="true" className="text-slate-400">·</span>
                          <span className="text-slate-500">
                            {new Date(fc.timestamp).toLocaleString("th-TH", {
                              dateStyle: "short",
                              timeStyle: "short",
                            })}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-slate-900">“{fc.claim}”</p>
                      </div>
                      <button
                        type="button"
                        disabled={deletingKey === `fc:${fc.id}`}
                        onClick={() => void handleDeleteFactCheck(fc.id)}
                        aria-label="ลบประวัติตรวจข่าว"
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {fc.simpleSummaryForElder}
                    </p>
                    {fc.sourceLinks.length > 0 && (
                      <div className="flex flex-wrap gap-3 text-xs">
                        {fc.sourceLinks.slice(0, 3).map((src) => (
                          <a
                            key={src.url}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-rose-700 hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            <span>{src.agencyOrOutlet || src.title}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 6. Immediate Working Memory (Pre/Post & Daily) */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isEn ? "6. Immediate Working Memory" : "6. ผลทดสอบความจำระยะสั้น (Pre/Post)"}
              </h2>
              <p className="text-xs text-slate-500">
                {isEn
                  ? "Word recall & Digit Span forward/backward records with quick save & delete."
                  : "คะแนนทวนคำศัพท์และตัวเลข (บันทึกเพิ่มหรือลบผลทดสอบได้ทันที)"}
              </p>
            </div>
            <span className="text-xs text-slate-500 tabular-nums shrink-0">
              {filteredMemoryRecords.length} {isEn ? "records" : "ครั้ง"}
            </span>
          </div>

          <form
            onSubmit={handleSaveWorkingMemory}
            className="px-6 py-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-12 gap-2 items-end"
          >
            <div className="col-span-4">
              <label className="block text-[10px] text-slate-500 mb-0.5">รอบ</label>
              <select
                value={wmPhase}
                onChange={(e) => {
                  const next = e.target.value as MemoryTestPhase;
                  setWmPhase(next);
                  setWmForm(next === "pre_test" ? "form_a" : next === "post_test" ? "form_b" : "custom");
                }}
                className="w-full h-8 px-2 rounded-lg bg-white border border-slate-200 text-xs"
              >
                <option value="pre_test">Pre-test</option>
                <option value="daily_training">ฝึกประจำวัน</option>
                <option value="post_test">Post-test</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-[10px] text-slate-500 mb-0.5">คำถูก</label>
              <input
                type="number"
                min={0}
                max={5}
                value={wmWordScore}
                onChange={(e) => setWmWordScore(e.target.value)}
                className="w-full h-8 px-2 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-[10px] text-slate-500 mb-0.5">เต็ม</label>
              <input
                type="number"
                min={2}
                max={5}
                value={wmWordTotal}
                onChange={(e) => setWmWordTotal(e.target.value)}
                className="w-full h-8 px-2 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-[10px] text-slate-500 mb-0.5">เลข F/B</label>
              <div className="flex gap-1">
                <input
                  type="number"
                  min={0}
                  max={9}
                  value={wmDigitF}
                  onChange={(e) => setWmDigitF(e.target.value)}
                  aria-label="Digit Forward"
                  className="w-full h-8 px-1.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  max={9}
                  value={wmDigitB}
                  onChange={(e) => setWmDigitB(e.target.value)}
                  aria-label="Digit Backward"
                  className="w-full h-8 px-1.5 rounded-lg bg-white border border-slate-200 text-xs tabular-nums"
                />
              </div>
            </div>
            <div className="col-span-2">
              <button
                type="submit"
                disabled={savingWm}
                className="w-full h-8 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {savingWm ? "..." : isEn ? "Save" : "บันทึก"}
              </button>
            </div>
          </form>

          {filteredMemoryRecords.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {isEn ? "No memory test logs for this view." : "ยังไม่มีผลทดสอบความจำในช่วงวันที่เลือก"}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[340px] overflow-y-auto">
              {filteredMemoryRecords.map((r) => (
                <div key={r.id} className="px-6 py-3 flex items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5 min-w-0">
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
                        {new Date(r.timestamp).toLocaleString("th-TH", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{r.source.toUpperCase()}</span>
                    </div>
                    <p className="text-slate-800 tabular-nums">
                      คำ{" "}
                      <span className="font-semibold">
                        {r.wordRecallScore ?? "-"}/{r.wordTotal}
                      </span>
                      {" · "}Digit F:{r.digitSpanForward ?? "-"} / B:{r.digitSpanBackward ?? "-"}
                      {r.notes ? ` — ${r.notes}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={deletingKey === `wm:${r.id}`}
                    onClick={() => void handleDeleteWorkingMemory(r.id)}
                    aria-label="ลบบันทึกความจำ"
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Section 7: Patient Guardrails, Project Evaluation KPIs & ESP32 Hardware Snapshot */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            {isEn
              ? "7. System Modules Summary (Patient Profile, Evaluation & ESP32)"
              : "7. สรุปภาพรวมทุกโมดูล (โปรไฟล์ผู้สูงอายุ · วัดผลโครงงาน · อุปกรณ์ ESP32)"}
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          {/* Patient Profile Summary */}
          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {isEn ? "Patient & Guardrails" : "ข้อมูลผู้ป่วยและข้อควรระวัง"}
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab("profile")}
                className="text-xs font-medium text-rose-600 hover:underline cursor-pointer"
              >
                {isEn ? "Edit Profile" : "แก้ไขโปรไฟล์"}
              </button>
            </div>
            <div className="space-y-1.5 text-xs text-slate-600 tabular-nums">
              <p>
                <span className="font-medium text-slate-800">{isEn ? "Name: " : "ชื่อเรียก: "}</span>
                {patientDisplayName}
                {vault.profile.age ? ` (${vault.profile.age} ปี)` : ""}
              </p>
              <p>
                <span className="font-medium text-slate-800">{isEn ? "Bedtime & City: " : "เวลานอน / เมือง: "}</span>
                {vault.profile.bedtime || "21:00"} · {vault.profile.weatherCity || "Bangkok"}
              </p>
              <p>
                <span className="font-medium text-slate-800">{isEn ? "Restricted Topics: " : "หัวข้อห้ามถาม: "}</span>
                {vault.profile.sensitiveTopicsToAvoid.length} รายการ
              </p>
              <p>
                <span className="font-medium text-slate-800">{isEn ? "Memory Target: " : "เป้าหมายฝึกคำ: "}</span>
                {vault.profile.workingMemoryTargetWords} คำ/รอบ
              </p>
            </div>
          </div>

          {/* Project Evaluation Summary */}
          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {isEn ? "Project Evaluation KPIs" : "ตัวชี้วัดคุณภาพและงานวิจัย"}
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab("eval")}
                className="text-xs font-medium text-rose-600 hover:underline cursor-pointer"
              >
                {isEn ? "Open Eval" : "เปิดหน้าวัดผล"}
              </button>
            </div>
            <div className="space-y-1.5 text-xs text-slate-600 tabular-nums">
              <p>
                <span className="font-medium text-slate-800">{isEn ? "Recorded Turns: " : "รอบสนทนาที่วัดผล: "}</span>
                {evalStats.totalTurns} ครั้ง
              </p>
              <p>
                <span className="font-medium text-slate-800">{isEn ? "Avg Turn Latency: " : "ความเร็วตอบกลับเฉลี่ย: "}</span>
                {evalStats.avgLatency !== null ? `${evalStats.avgLatency} ms` : "-"}
              </p>
              <p>
                <span className="font-medium text-slate-800">{isEn ? "Guardrail Pass: " : "ผ่านเกณฑ์ความปลอดภัย: "}</span>
                {evalStats.guardPct}%
              </p>
              <p>
                <span className="font-medium text-slate-800">{isEn ? "Suites & Surveys: " : "ชุดทดสอบ / แบบประเมิน: "}</span>
                {evalStats.suitesCount} · {evalStats.surveysCount}
              </p>
            </div>
          </div>

          {/* ESP32 Hardware Devices Summary */}
          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {isEn ? "ESP32 Hardware" : "อุปกรณ์ ESP32 & ปุ่มฉุกเฉิน"}
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab("esp32")}
                className="text-xs font-medium text-rose-600 hover:underline cursor-pointer"
              >
                {isEn ? "Manage ESP32" : "ตั้งค่า ESP32"}
              </button>
            </div>
            <div className="text-xs text-slate-600 tabular-nums space-y-2">
              <p>
                <span className="font-medium text-slate-800">{isEn ? "Online / Paired: " : "ออนไลน์ / ลงทะเบียน: "}</span>
                {esp32OnlineCount} / {vault.esp32Devices.length} เครื่อง
              </p>
              {vault.esp32Devices.length === 0 ? (
                <p className="text-slate-500">
                  {isEn ? "No ESP32 device token issued yet." : "ยังไม่ได้สร้าง Token สำหรับบอร์ด ESP32"}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {vault.esp32Devices.slice(0, 4).map((dev) => (
                    <div
                      key={dev.id}
                      className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0"
                    >
                      <div className="min-w-0 truncate">
                        <span className="font-medium text-slate-800">{dev.name}</span>
                        <span className="text-slate-400"> · </span>
                        <span className={dev.connected ? "text-emerald-700 font-medium" : "text-slate-500"}>
                          {dev.connected ? (isEn ? "Online" : "เชื่อมต่ออยู่") : isEn ? "Offline" : "ไม่ได้เชื่อมต่อ"}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={deletingKey === `esp:${dev.id}`}
                        onClick={() => void handleRevokeEsp32Token(dev.id)}
                        aria-label={`เพิกถอน ${dev.name}`}
                        className="p-1 rounded border border-slate-200 hover:bg-red-50 hover:border-red-200 text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
