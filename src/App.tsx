import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Lock, Unlock, VolumeX, X } from "lucide-react";
import { OunjaiVoicePanel } from "./components/OunjaiVoicePanel";
import {
  CaregiverVaultPanel,
  type CareTabId,
} from "./components/CaregiverVaultPanel";
import { useLiveVoiceSession } from "./hooks/useLiveVoiceSession";
import type {
  CarePublicSummary,
  CareVaultSnapshot,
  CaregiverAlert,
  SpokenLanguage,
} from "./types/assistant";

type MainTab = "chat" | CareTabId;

const NAV_TABS: Array<{ id: MainTab; th: string; en: string }> = [
  { id: "chat", th: "สนทนากับน้องอุ่นใจ", en: "Talk with Ounjai" },
  { id: "logs", th: "ประวัติคุย & สรุป", en: "History & Mood" },
  { id: "routines", th: "กิจวัตร & ยา", en: "Routines & Meds" },
  { id: "profile", th: "ข้อมูลผู้ป่วย & การเทรน", en: "Patient & AI" },
  { id: "eval", th: "วัดผลโครงงาน", en: "Project Eval" },
  { id: "esp32", th: "ESP32 + 3.8 Live", en: "ESP32 + 3.8 Live" },
  { id: "architecture", th: "ฐานคิด & ความปลอดภัย", en: "Cognitive & Security" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<MainTab>("chat");
  const [language, setLanguage] = useState<SpokenLanguage>("th");
  const isEn = language === "en";

  const [publicSummary, setPublicSummary] = useState<CarePublicSummary | null>(null);
  const [passcodeConfigured, setPasscodeConfigured] = useState(false);
  const [passcodeSource, setPasscodeSource] = useState<"env" | "claimed" | "unclaimed">("unclaimed");

  // Caregiver Bearer token lives strictly in React memory (never persisted to localStorage/sessionStorage)
  const [careToken, setCareToken] = useState<string | null>(null);
  const careTokenRef = useRef<string | null>(null);
  const [vault, setVault] = useState<CareVaultSnapshot | null>(null);
  const [loadingVault, setLoadingVault] = useState(false);

  const [liveAlert, setLiveAlert] = useState<CaregiverAlert | null>(null);
  const [sirenPlaying, setSirenPlaying] = useState(false);
  const sirenAudioCtxRef = useRef<AudioContext | null>(null);
  const sirenStopTimerRef = useRef<number | null>(null);

  const stopWebSiren = useCallback(() => {
    if (sirenStopTimerRef.current !== null) {
      window.clearTimeout(sirenStopTimerRef.current);
      sirenStopTimerRef.current = null;
    }
    if (sirenAudioCtxRef.current) {
      sirenAudioCtxRef.current.close().catch(() => {});
      sirenAudioCtxRef.current = null;
    }
    setSirenPlaying(false);
  }, []);

  const startWebSiren = useCallback(() => {
    stopWebSiren();
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      sirenAudioCtxRef.current = ctx;

      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const masterGain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.value = 1020;

      lfo.type = "sine";
      lfo.frequency.value = 2.4;
      lfoGain.gain.value = 320;

      masterGain.gain.value = 0.22;

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      osc.connect(masterGain);
      masterGain.connect(ctx.destination);

      osc.start();
      lfo.start();
      setSirenPlaying(true);

      sirenStopTimerRef.current = window.setTimeout(() => {
        stopWebSiren();
      }, 10000);
    } catch {
      setSirenPlaying(false);
    }
  }, [stopWebSiren]);

  useEffect(() => {
    return () => {
      stopWebSiren();
    };
  }, [stopWebSiren]);

  const fetchPublicSummaryAndAuth = useCallback(async () => {
    try {
      const [sumRes, authRes] = await Promise.all([
        fetch("/api/care/public-summary"),
        fetch("/api/care/auth/status"),
      ]);
      if (sumRes.ok) {
        const sumData = (await sumRes.json()) as {
          ok?: boolean;
          summary?: CarePublicSummary;
        };
        if (sumData.summary) setPublicSummary(sumData.summary);
      }
      if (authRes.ok) {
        const authData = (await authRes.json()) as {
          passcodeConfigured?: boolean;
          source?: "env" | "claimed" | "unclaimed";
        };
        if (typeof authData.passcodeConfigured === "boolean") {
          setPasscodeConfigured(authData.passcodeConfigured);
        }
        if (authData.source) {
          setPasscodeSource(authData.source);
        }
      }
    } catch {
      // ignore transient startup polling failures
    }
  }, []);

  const authFetch = useCallback(
    async (url: string, options: RequestInit = {}): Promise<Response> => {
      const token = careTokenRef.current;
      const headers = new Headers(options.headers || {});
      headers.set("X-Requested-With", "XMLHttpRequest");
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
      const response = await fetch(url, { ...options, headers });
      if (response.status === 401) {
        careTokenRef.current = null;
        setCareToken(null);
        setVault(null);
      }
      return response;
    },
    []
  );

  const fetchVault = useCallback(async () => {
    if (!careTokenRef.current) return;
    setLoadingVault(true);
    try {
      const res = await authFetch("/api/care/vault");
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          vault?: CareVaultSnapshot;
        };
        if (data.vault) setVault(data.vault);
      }
    } finally {
      setLoadingVault(false);
    }
  }, [authFetch]);

  useEffect(() => {
    void fetchPublicSummaryAndAuth();
  }, [fetchPublicSummaryAndAuth]);

  const handleCareAlert = useCallback(
    (alert: CaregiverAlert) => {
      setLiveAlert(alert);
      if (alert.category === "sos_button" || alert.severity === "critical") {
        startWebSiren();
      }
      void fetchPublicSummaryAndAuth();
      if (careTokenRef.current) {
        void fetchVault();
      }
    },
    [fetchPublicSummaryAndAuth, fetchVault, startWebSiren]
  );

  const voice = useLiveVoiceSession({
    onCareAlert: handleCareAlert,
  });

  // Subscribe to Caregiver live WebSocket updates while unlocked
  useEffect(() => {
    if (!careToken) return;
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(
      `${protocol}//${window.location.host}/ws/caregiver?token=${encodeURIComponent(
        careToken
      )}`
    );

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as {
          type?: string;
          alert?: CaregiverAlert;
          summary?: CarePublicSummary;
        };
        if (msg.summary) {
          setPublicSummary(msg.summary);
        }
        if (msg.type === "care_alert" && msg.alert) {
          setLiveAlert(msg.alert);
          if (msg.alert.category === "sos_button" || msg.alert.severity === "critical") {
            startWebSiren();
          }
          void fetchVault();
        } else if (
          msg.type === "care_session_updated" ||
          msg.type === "care_routine_updated" ||
          msg.type === "care_summary_updated" ||
          msg.type === "care_memory_updated" ||
          msg.type === "care_factcheck_updated" ||
          msg.type === "care_eval_updated" ||
          msg.type === "esp32_status"
        ) {
          void fetchVault();
        }
      } catch {
        // ignore malformed websocket payload
      }
    };

    return () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    };
  }, [careToken, fetchVault]);

  const handleUnlockSuccess = useCallback(
    (token: string) => {
      careTokenRef.current = token;
      setCareToken(token);
      void fetchPublicSummaryAndAuth();
      void fetchVault();
    },
    [fetchPublicSummaryAndAuth, fetchVault]
  );

  const handleLockVault = useCallback(() => {
    careTokenRef.current = null;
    setCareToken(null);
    setVault(null);
    setActiveTab("chat");
  }, []);

  const handleHeaderCta = () => {
    if (careToken) {
      handleLockVault();
    } else if (activeTab === "chat") {
      setActiveTab("logs");
    }
  };

  const handleLanguageChange = useCallback(
    (nextLang: SpokenLanguage) => {
      if (nextLang === language) return;
      setLanguage(nextLang);
      if (
        voice.status === "connecting" ||
        voice.status === "listening" ||
        voice.status === "speaking"
      ) {
        void voice.startSession(nextLang, false);
      }
    },
    [language, voice]
  );

  const activeAlertsCount = publicSummary?.activeAlertsCount ?? 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Single-row 3-zone top bar */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-6">
          <div className="shrink-0">
            <span className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap">
              {isEn ? "Ounjai Care" : "อุ่นใจ Care"}
            </span>
          </div>

          <nav
            aria-label={isEn ? "Main Navigation" : "เมนูหลัก"}
            className="flex items-center gap-1 overflow-x-auto no-scrollbar"
          >
            {NAV_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-2 text-xs sm:text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? "border-rose-600 text-rose-600"
                      : "border-transparent text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>{isEn ? tab.en : tab.th}</span>
                  {tab.id === "logs" && activeAlertsCount > 0 && (
                    <span className="ml-1.5 font-mono tabular-nums text-rose-600 font-semibold">
                      ({activeAlertsCount})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => handleLanguageChange("th")}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  language === "th"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                ไทย
              </button>
              <button
                type="button"
                onClick={() => handleLanguageChange("en")}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  language === "en"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={handleHeaderCta}
              className={`h-9 px-3.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                careToken
                  ? "bg-slate-900 hover:bg-slate-800 text-white"
                  : "bg-rose-600 hover:bg-rose-700 text-white"
              }`}
            >
              {careToken ? (
                <>
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isEn ? "Lock Vault" : "ล็อกคลัง"}</span>
                </>
              ) : (
                <>
                  <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isEn ? "Caregiver Login" : "ปลดล็อกผู้ดูแล"}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {liveAlert && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-2xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="text-xs text-red-900 space-y-0.5">
                <p className="font-semibold">
                  {isEn ? "Caregiver Alert" : "แจ้งเตือนผู้ดูแล"} ·{" "}
                  {liveAlert.source === "esp32" ? "ESP32" : "WEB"}
                </p>
                <p>{liveAlert.summary}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {sirenPlaying && (
                <button
                  type="button"
                  onClick={stopWebSiren}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isEn ? "Stop Siren" : "ปิดเสียงไซเรน"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab("logs")}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium cursor-pointer"
              >
                {isEn ? "View Details" : "ดูรายละเอียด"}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopWebSiren();
                  setLiveAlert(null);
                }}
                aria-label={isEn ? "Dismiss alert" : "ปิดการแจ้งเตือน"}
                className="p-1.5 rounded-lg text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {activeTab === "chat" ? (
          <OunjaiVoicePanel
            language={language}
            onChangeLanguage={handleLanguageChange}
            publicSummary={publicSummary}
            status={voice.status}
            isThinking={voice.isThinking}
            errorMessage={voice.errorMessage}
            fallbackNotice={voice.fallbackNotice}
            micWarning={voice.micWarning}
            isMuted={voice.isMuted}
            hasMic={voice.hasMic}
            elapsedSeconds={voice.elapsedSeconds}
            transcript={voice.transcript}
            onStartSession={() => void voice.startSession(language, true)}
            onStopSession={voice.stopSession}
            onToggleMute={voice.toggleMute}
            onSendText={voice.sendTextMessage}
            onSparkTopic={voice.sparkFavoriteConversation}
            onClearTranscript={voice.clearTranscript}
            onDismissFallbackNotice={voice.dismissFallbackNotice}
            onOpenHistory={() => setActiveTab("logs")}
            onFactCheckAlert={(alert) => {
              if (alert) {
                handleCareAlert(alert);
              } else {
                void fetchPublicSummaryAndAuth();
              }
            }}
          />
        ) : (
          <CaregiverVaultPanel
            activeTab={activeTab}
            language={language}
            careToken={careToken}
            passcodeConfigured={passcodeConfigured}
            passcodeSource={passcodeSource}
            vault={vault}
            loadingVault={loadingVault}
            onUnlockSuccess={handleUnlockSuccess}
            onAuthFetch={authFetch}
            onRefreshVault={fetchVault}
            onRefreshSummary={fetchPublicSummaryAndAuth}
          />
        )}
      </main>
    </div>
  );
}
