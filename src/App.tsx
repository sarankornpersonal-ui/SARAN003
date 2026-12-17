import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarCheck2,
  ClipboardList,
  Cpu,
  Home,
  Lock,
  Mic,
  Unlock,
  VolumeX,
  X,
} from "lucide-react";
import { OunjaiVoicePanel } from "./components/OunjaiVoicePanel";
import type { CareTabId } from "./components/CaregiverVaultPanel";
import {
  useLiveVoiceSession,
  type HybridStateUpdatePayload,
  type SpeakerPlaybackStatePayload,
} from "./hooks/useLiveVoiceSession";
import type {
  CarePublicSummary,
  CareVaultSnapshot,
  CaregiverAlert,
  HybridCompanionState,
  SpokenLanguage,
} from "./types/assistant";

const CaregiverVaultPanel = lazy(() =>
  import("./components/CaregiverVaultPanel").then((m) => ({
    default: m.CaregiverVaultPanel,
  }))
);

type MainTab = "chat" | CareTabId;

const HOME_NAV_ITEMS: Array<{
  id: MainTab;
  th: string;
  en: string;
  mobileTh: string;
  mobileEn: string;
  matchTabs: MainTab[];
}> = [
  {
    id: "chat",
    th: "หน้าบ้าน",
    en: "Home",
    mobileTh: "หน้าบ้าน",
    mobileEn: "Home",
    matchTabs: ["chat"],
  },
  {
    id: "overview",
    th: "สรุปวัน",
    en: "Summary",
    mobileTh: "สรุปวัน",
    mobileEn: "Summary",
    matchTabs: ["overview", "logs", "profile", "eval", "architecture"],
  },
  {
    id: "routines",
    th: "กิจวัตร & ยา",
    en: "Routines",
    mobileTh: "กิจวัตร",
    mobileEn: "Routines",
    matchTabs: ["routines"],
  },
  {
    id: "esp32",
    th: "อุปกรณ์ ESP",
    en: "Devices",
    mobileTh: "อุปกรณ์",
    mobileEn: "Devices",
    matchTabs: ["esp32"],
  },
];

const CARE_TOKEN_STORAGE_KEY = "ounjai_care_session_token_v1";
const ACTIVE_TAB_STORAGE_KEY = "ounjai_active_tab_v1";
const LANGUAGE_STORAGE_KEY = "ounjai_language_v1";

function loadStoredTab(): MainTab {
  if (typeof window === "undefined") return "chat";
  try {
    const raw = window.localStorage.getItem(ACTIVE_TAB_STORAGE_KEY);
    if (
      raw === "chat" ||
      raw === "overview" ||
      raw === "routines" ||
      raw === "logs" ||
      raw === "profile" ||
      raw === "esp32" ||
      raw === "eval" ||
      raw === "architecture"
    ) {
      return raw;
    }
  } catch {
    // ignore
  }
  return "chat";
}

function loadStoredLanguage(): SpokenLanguage {
  if (typeof window === "undefined") return "th";
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === "en" ? "en" : "th";
  } catch {
    return "th";
  }
}

function loadStoredCareToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CARE_TOKEN_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<MainTab>(loadStoredTab);
  const [language, setLanguage] = useState<SpokenLanguage>(loadStoredLanguage);
  const isEn = language === "en";

  const [publicSummary, setPublicSummary] = useState<CarePublicSummary | null>(null);
  const [passcodeConfigured, setPasscodeConfigured] = useState(false);
  const [passcodeSource, setPasscodeSource] = useState<"env" | "claimed" | "unclaimed">("unclaimed");

  // Caregiver Bearer token persists in localStorage across web refreshes until explicit Lock or 12h expiry
  const initialCareToken = loadStoredCareToken();
  const [careToken, setCareToken] = useState<string | null>(initialCareToken);
  const careTokenRef = useRef<string | null>(initialCareToken);
  const [vault, setVault] = useState<CareVaultSnapshot | null>(null);
  const [loadingVault, setLoadingVault] = useState(false);

  const [hybridState, setHybridState] = useState<HybridCompanionState | null>(null);
  const [liveAlert, setLiveAlert] = useState<CaregiverAlert | null>(null);
  const [sirenPlaying, setSirenPlaying] = useState(false);
  const [switchingProfile, setSwitchingProfile] = useState(false);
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
    void fetch("/api/care/sos-silence", {
      method: "POST",
      headers: { "X-Requested-With": "XMLHttpRequest" },
    }).catch(() => {});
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
        try {
          window.localStorage.removeItem(CARE_TOKEN_STORAGE_KEY);
        } catch {
          // ignore
        }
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
    if (careTokenRef.current) {
      void fetchVault();
    }
  }, [fetchPublicSummaryAndAuth, fetchVault]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, activeTab);
    } catch {
      // ignore
    }
  }, [activeTab]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // ignore
    }
  }, [language]);

  const handleCareAlert = useCallback(
    (alert: CaregiverAlert) => {
      setLiveAlert(alert);
      if (alert.category === "sos_button") {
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
    activeProfileId: publicSummary?.activeProfileId,
    onCareAlert: handleCareAlert,
    onHybridState: (payload) => {
      if (payload.hybrid) setHybridState(payload.hybrid);
    },
  });

  const handleCareAlertRef = useRef(handleCareAlert);
  const applyHybridRef = useRef(voice.applyExternalHybridState);
  const applyPlaybackRef = useRef(voice.applyExternalSpeakerPlaybackState);
  const appendHybridTranscriptRef = useRef(voice.appendHybridTranscriptEntry);
  const playHybridAudioWavRef = useRef(voice.playHybridAudioWav);
  const startSessionRef = useRef(voice.startSession);
  const stopSessionRef = useRef(voice.stopSession);
  const stopWebSirenRef = useRef(stopWebSiren);
  const fetchVaultRef = useRef(fetchVault);
  const voiceStatusRef = useRef(voice.status);
  const languageRef = useRef(language);
  useEffect(() => {
    handleCareAlertRef.current = handleCareAlert;
  }, [handleCareAlert]);
  useEffect(() => {
    applyHybridRef.current = voice.applyExternalHybridState;
  }, [voice.applyExternalHybridState]);
  useEffect(() => {
    applyPlaybackRef.current = voice.applyExternalSpeakerPlaybackState;
  }, [voice.applyExternalSpeakerPlaybackState]);
  useEffect(() => {
    appendHybridTranscriptRef.current = voice.appendHybridTranscriptEntry;
  }, [voice.appendHybridTranscriptEntry]);
  useEffect(() => {
    playHybridAudioWavRef.current = voice.playHybridAudioWav;
  }, [voice.playHybridAudioWav]);
  useEffect(() => {
    startSessionRef.current = voice.startSession;
  }, [voice.startSession]);
  useEffect(() => {
    stopSessionRef.current = voice.stopSession;
  }, [voice.stopSession]);
  useEffect(() => {
    stopWebSirenRef.current = stopWebSiren;
  }, [stopWebSiren]);
  useEffect(() => {
    fetchVaultRef.current = fetchVault;
  }, [fetchVault]);
  useEffect(() => {
    voiceStatusRef.current = voice.status;
  }, [voice.status]);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  // Persistent public Hybrid Companion WebSocket (/ws/hybrid) — receives real-time ESP32 button, seamless transcript, Echo-Safe playback & SOS updates
  useEffect(() => {
    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      ws = new WebSocket(`${protocol}//${window.location.host}/ws/hybrid`);

      ws.onopen = () => {
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ type: "ping" }));
            } catch {
              // ignore
            }
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as HybridStateUpdatePayload &
            SpeakerPlaybackStatePayload & {
              type?: string;
              summary?: CarePublicSummary;
              alert?: CaregiverAlert;
              id?: string;
              role?: "user" | "assistant";
              text?: string;
              timestamp?: number;
              isFinal?: boolean;
              data?: string;
            };
          if (msg.summary) {
            setPublicSummary(msg.summary);
          }
          if (msg.hybrid) {
            setHybridState(msg.hybrid);
          }
          if (msg.type === "hybrid_state") {
            applyHybridRef.current(msg);
            const hasHardwareMic = (msg.hybrid?.esp32MicOnlineCount ?? 0) > 0;
            if (
              !hasHardwareMic &&
              msg.autoStartSeamless &&
              (msg.trigger === "esp32_start" || msg.trigger === "simulator_start") &&
              (voiceStatusRef.current === "idle" || voiceStatusRef.current === "error")
            ) {
              // Seamlessly open browser mic only when ESP32 does not have INMP441 mic onboard
              void startSessionRef.current(languageRef.current, false);
            }
          } else if (msg.type === "hybrid_transcript" && msg.id && msg.text) {
            appendHybridTranscriptRef.current({
              id: msg.id,
              role: msg.role || "assistant",
              text: msg.text,
              timestamp: msg.timestamp,
              isFinal: msg.isFinal,
            });
          } else if (msg.type === "hybrid_audio_wav" && msg.data) {
            if (voiceStatusRef.current === "idle") {
              void playHybridAudioWavRef.current(msg.data);
            }
          } else if (msg.type === "speaker_playback_state") {
            applyPlaybackRef.current(msg);
          } else if (msg.type === "care_alert" && msg.alert) {
            handleCareAlertRef.current(msg.alert);
          } else if (msg.type === "profile_switched") {
            setLiveAlert(null);
            stopWebSirenRef.current();
            if (voiceStatusRef.current !== "idle") {
              stopSessionRef.current();
            }
            if (careTokenRef.current) {
              void fetchVaultRef.current();
            }
          } else if (msg.type === "care_profile_updated") {
            if (careTokenRef.current) {
              void fetchVaultRef.current();
            }
          }
        } catch {
          // ignore malformed payload
        }
      };

      ws.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };

      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          // ignore
        }
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, []);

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
          hybrid?: HybridCompanionState;
        };
        if (msg.summary) {
          setPublicSummary(msg.summary);
        }
        if (msg.hybrid) {
          setHybridState(msg.hybrid);
        }
        if (msg.type === "care_alert" && msg.alert) {
          setLiveAlert(msg.alert);
          if (msg.alert.category === "sos_button") {
            startWebSiren();
          }
          void fetchVault();
        } else if (msg.type === "profile_switched") {
          setLiveAlert(null);
          void fetchVault();
        } else if (
          msg.type === "care_profile_updated" ||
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
  }, [careToken, fetchVault, startWebSiren]);

  const handleUnlockSuccess = useCallback(
    (token: string) => {
      careTokenRef.current = token;
      setCareToken(token);
      try {
        window.localStorage.setItem(CARE_TOKEN_STORAGE_KEY, token);
      } catch {
        // ignore
      }
      void fetchPublicSummaryAndAuth();
      void fetchVault();
    },
    [fetchPublicSummaryAndAuth, fetchVault]
  );

  const handleLockVault = useCallback(() => {
    careTokenRef.current = null;
    setCareToken(null);
    setVault(null);
    try {
      window.localStorage.removeItem(CARE_TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
    setActiveTab("chat");
  }, []);

  const handleHeaderCta = () => {
    if (careToken) {
      handleLockVault();
    } else {
      setActiveTab("overview");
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

  const handleSwitchProfile = useCallback(
    async (profileId: string) => {
      if (!profileId || switchingProfile) return;
      if (publicSummary?.activeProfileId === profileId) return;
      setSwitchingProfile(true);
      try {
        if (voice.status !== "idle") {
          voice.stopSession();
        }
        setLiveAlert(null);
        stopWebSiren();
        const res = await fetch("/api/care/profiles/switch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify({ profileId }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            summary?: CarePublicSummary;
          };
          if (data.summary) {
            setPublicSummary(data.summary);
          } else {
            await fetchPublicSummaryAndAuth();
          }
          if (careTokenRef.current) {
            await fetchVault();
          }
        }
      } catch {
        // ignore transient errors
      } finally {
        setSwitchingProfile(false);
      }
    },
    [
      fetchPublicSummaryAndAuth,
      fetchVault,
      publicSummary?.activeProfileId,
      stopWebSiren,
      switchingProfile,
      voice,
    ]
  );

  const activeAlertsCount = publicSummary?.activeAlertsCount ?? 0;
  const hasHardwareMic = (hybridState?.esp32MicOnlineCount ?? 0) > 0;
  const hardwareConversationActive = Boolean(hybridState?.conversationActive);

  const triggerHardwareHybridControl = useCallback(
    async (action: "start" | "stop") => {
      try {
        const res = await fetch("/api/care/hybrid/control", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify({
            action,
            language,
            playBrowserWav: voice.speakerTarget !== "esp32_only" && !hasHardwareMic,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { hybrid?: HybridCompanionState };
          if (data.hybrid) setHybridState(data.hybrid);
        }
      } catch {
        // ignore transient network errors
      }
    },
    [hasHardwareMic, language, voice.speakerTarget]
  );

  const sendHardwareTextMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      try {
        await fetch("/api/care/hybrid/send-text", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify({ text: trimmed, language }),
        });
      } catch {
        // ignore transient network errors
      }
    },
    [language]
  );

  const handleHomeStartSession = useCallback(() => {
    if (hasHardwareMic) {
      // Talk directly through ESP32-C6 INMP441 + MAX98357A without opening browser/Bluetooth mic
      void triggerHardwareHybridControl("start");
      return;
    }
    void voice.startSession(language, true);
  }, [hasHardwareMic, language, triggerHardwareHybridControl, voice]);

  const handleHomeStopSession = useCallback(() => {
    if (voice.status !== "idle") {
      voice.stopSession();
    }
    if (hasHardwareMic || hardwareConversationActive) {
      void triggerHardwareHybridControl("stop");
    }
  }, [hardwareConversationActive, hasHardwareMic, triggerHardwareHybridControl, voice]);

  return (
    <div className="min-h-screen bg-[#F2F3F7] text-slate-900 flex flex-col">
      {/* 3-Zone Top App Bar (56px height, crisp single line) */}
      <header className="sticky top-0 z-30 bg-[#F2F3F7]/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab("chat")}
            className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isEn ? "Ounjai Home" : "บ้านอุ่นใจ"}
          </button>

          {/* Zone 2: Desktop Single-Line Navigation */}
          <nav
            aria-label={isEn ? "Main Navigation" : "เมนูหลัก"}
            className="hidden md:flex items-center gap-6"
          >
            {HOME_NAV_ITEMS.map((item) => {
              const isActive = item.matchTabs.includes(activeTab);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`min-h-[44px] px-1 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                    isActive
                      ? "border-rose-600 text-slate-900"
                      : "border-transparent text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>{isEn ? item.en : item.th}</span>
                  {item.id === "overview" && activeAlertsCount > 0 && (
                    <span className="font-mono tabular-nums text-xs text-rose-600 font-semibold">
                      ({activeAlertsCount})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleHeaderCta}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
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
                  <span>{isEn ? "Caregiver" : "ผู้ดูแล"}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content (cleared above iPhone fixed bottom bar) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 pb-24 md:py-6 space-y-4 sm:space-y-6">
        {liveAlert && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-3xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="text-xs text-red-900 space-y-0.5">
                <p className="font-semibold">
                  {isEn ? "Urgent Home Alert" : "แจ้งเตือนด่วนจากบ้านอุ่นใจ"} ·{" "}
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
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isEn ? "Stop Siren" : "ปิดเสียงไซเรน"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab("overview")}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                {isEn ? "Open Summary" : "ดูรายละเอียด"}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopWebSiren();
                  setLiveAlert(null);
                }}
                aria-label={isEn ? "Dismiss alert" : "ปิดการแจ้งเตือน"}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {!hasHardwareMic && voice.esp32StartPrompt && voice.status === "idle" && (
          <div
            role="status"
            className="bg-amber-50 border border-amber-200 rounded-3xl px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <Mic className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="text-xs text-amber-950 space-y-0.5">
                <p className="font-semibold">
                  {isEn
                    ? "ESP32 speaker button pressed to start"
                    : "ลำโพง ESP32 กดปุ่มเริ่มสนทนาแล้ว"}
                </p>
                <p>
                  {isEn
                    ? "No INMP441 hardware mic detected on this board — tap once to use this device mic instead."
                    : "ยังไม่พบไมค์ INMP441 บนบอร์ดนี้ แตะปุ่มด้านขวา 1 ครั้งเพื่อใช้ไมค์ในตัวเครื่องแทนชั่วคราว"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("chat");
                  void voice.startSession(language, true);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isEn ? "Open Device Mic" : "เปิดไมค์เครื่องนี้"}</span>
              </button>
              <button
                type="button"
                onClick={voice.dismissEsp32StartPrompt}
                aria-label={isEn ? "Dismiss" : "ปิด"}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-amber-800 hover:bg-amber-100 cursor-pointer"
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
            hybridState={hybridState}
            status={voice.status}
            isThinking={voice.isThinking}
            errorMessage={voice.errorMessage}
            fallbackNotice={voice.fallbackNotice}
            micWarning={voice.micWarning}
            isMuted={voice.isMuted}
            isHardwarePaused={voice.isHardwarePaused}
            echoSafeMode={voice.echoSafeMode}
            isEchoLocked={voice.isEchoLocked}
            espSpeakerPlaying={voice.espSpeakerPlaying}
            esp32StartPrompt={voice.esp32StartPrompt}
            speakerTarget={voice.speakerTarget}
            hasMic={voice.hasMic}
            elapsedSeconds={voice.elapsedSeconds}
            transcript={voice.transcript}
            onStartSession={handleHomeStartSession}
            onStopSession={handleHomeStopSession}
            onToggleMute={voice.toggleMute}
            onToggleEchoSafe={voice.setEchoSafeMode}
            onToggleHardwarePause={(paused) => {
              if (hasHardwareMic && voice.status === "idle") {
                void triggerHardwareHybridControl(paused ? "stop" : "start");
              } else {
                voice.setHardwarePaused(paused, true);
              }
            }}
            onChangeSpeakerTarget={(target) => voice.setSpeakerTarget(target, true)}
            onSendText={(txt) => {
              if (hasHardwareMic && voice.status === "idle") {
                void sendHardwareTextMessage(txt);
              } else {
                voice.sendTextMessage(txt);
              }
            }}
            onSparkTopic={() => {
              if (hasHardwareMic && voice.status === "idle") {
                void sendHardwareTextMessage(
                  language === "en"
                    ? "Spark a warm conversation about my favorite topics!"
                    : "ชวนคุยเรื่องที่ชอบหรือถามคำถามฝึกสมองสนุกๆ สัก 1 เรื่องหน่อยครับ"
                );
              } else {
                voice.sparkFavoriteConversation();
              }
            }}
            onClearTranscript={voice.clearTranscript}
            onDismissFallbackNotice={voice.dismissFallbackNotice}
            onOpenHistory={() => setActiveTab("overview")}
            onOpenRoutines={() => setActiveTab("routines")}
            onOpenDevices={() => setActiveTab("esp32")}
            onSwitchProfile={(pid) => void handleSwitchProfile(pid)}
            switchingProfile={switchingProfile}
            onOpenManageProfiles={() => setActiveTab("profile")}
            onFactCheckAlert={(alert) => {
              if (alert) {
                handleCareAlert(alert);
              } else {
                void fetchPublicSummaryAndAuth();
              }
            }}
          />
        ) : (
          <Suspense
            fallback={
              <div className="bg-white border border-slate-200/80 rounded-3xl p-8 text-center text-sm text-slate-500">
                {isEn ? "Loading Home Studio..." : "กำลังเปิดหน้าจัดการบ้านอุ่นใจ..."}
              </div>
            }
          >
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
              onSwitchProfile={handleSwitchProfile}
              onSelectTab={(tab) => setActiveTab(tab)}
            />
          </Suspense>
        )}
      </main>

      {/* Fixed Bottom Thumb-Zone Tab Bar (iPhone 13 Pro Max ergonomic reach zone) */}
      <nav
        aria-label={isEn ? "Mobile Home Navigation" : "แถบนำทางล่าง"}
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/92 backdrop-blur-md border-t border-slate-200/80 pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-16 px-2">
          {HOME_NAV_ITEMS.map((item) => {
            const isActive = item.matchTabs.includes(activeTab);
            const Icon =
              item.id === "chat"
                ? Home
                : item.id === "overview"
                  ? ClipboardList
                  : item.id === "routines"
                    ? CalendarCheck2
                    : Cpu;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                  isActive ? "text-rose-600" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <Icon className="w-[22px] h-[22px]" aria-hidden="true" />
                <span className="text-[11px] font-medium tracking-tight">
                  {isEn ? item.mobileEn : item.mobileTh}
                </span>
                {item.id === "overview" && activeAlertsCount > 0 && (
                  <span className="absolute top-1 right-4 text-[10px] font-mono tabular-nums font-semibold text-rose-600">
                    {activeAlertsCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
