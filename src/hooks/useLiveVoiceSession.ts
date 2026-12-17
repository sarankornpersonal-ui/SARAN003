import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CaregiverAlert,
  FactCheckRecord,
  HybridCompanionState,
  SessionStatus,
  SpeakerOutputTarget,
  SpokenLanguage,
  TranscriptEntry,
} from "../types/assistant";

function float32ToInt16Resampled(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): Int16Array {
  if (inputSampleRate === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Int16Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const srcIdx = i * ratio;
    const idx0 = Math.floor(srcIdx);
    const idx1 = Math.min(idx0 + 1, input.length - 1);
    const frac = srcIdx - idx0;
    const sample = input[idx0] * (1 - frac) + input[idx1] * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

function int16ToBase64(int16: Int16Array): string {
  const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToFloat32Pcm24k(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    float32[i] = int16 / 32768;
  }
  return float32;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export interface HybridStateUpdatePayload {
  hybrid?: HybridCompanionState;
  trigger?: string;
  conversationActive?: boolean;
  silent?: boolean;
  autoStartSeamless?: boolean;
}

export interface HybridTranscriptPayload {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp?: number;
  isFinal?: boolean;
}

export interface SpeakerPlaybackStatePayload {
  playing?: boolean;
  source?: "esp32" | "browser" | "server";
  estimatedRemainingMs?: number;
  holdUntil?: number;
}

export interface UseLiveVoiceSessionOptions {
  activeProfileId?: string;
  onCareAlert?: (alert: CaregiverAlert) => void;
  onHybridState?: (payload: HybridStateUpdatePayload) => void;
}

export interface UseLiveVoiceSessionReturn {
  status: SessionStatus;
  isThinking: boolean;
  errorMessage: string | null;
  fallbackNotice: string | null;
  micWarning: string | null;
  isMuted: boolean;
  isHardwarePaused: boolean;
  echoSafeMode: boolean;
  isEchoLocked: boolean;
  espSpeakerPlaying: boolean;
  esp32StartPrompt: boolean;
  speakerTarget: SpeakerOutputTarget;
  hasMic: boolean;
  elapsedSeconds: number;
  transcript: TranscriptEntry[];
  startSession: (language: SpokenLanguage, greetingEnabled?: boolean) => Promise<void>;
  stopSession: () => void;
  toggleMute: () => void;
  setEchoSafeMode: (enabled: boolean) => void;
  setSpeakerTarget: (target: SpeakerOutputTarget, manual?: boolean) => void;
  setHardwarePaused: (paused: boolean, syncToServer?: boolean) => void;
  applyExternalHybridState: (payload: HybridStateUpdatePayload) => void;
  applyExternalSpeakerPlaybackState: (payload: SpeakerPlaybackStatePayload) => void;
  appendHybridTranscriptEntry: (entry: HybridTranscriptPayload) => void;
  playHybridAudioWav: (base64Wav: string) => Promise<void>;
  dismissEsp32StartPrompt: () => void;
  sendTextMessage: (text: string) => void;
  sparkFavoriteConversation: () => void;
  clearTranscript: () => void;
  dismissFallbackNotice: () => void;
}

function normalizeProfileId(profileId?: string): string {
  return profileId && profileId.trim() ? profileId.trim() : "profile-primary";
}

function getTranscriptStorageKey(profileId: string): string {
  return `ounjai_home_transcript_${normalizeProfileId(profileId)}_v2`;
}

function getClearedAtStorageKey(profileId: string): string {
  return `ounjai_home_cleared_at_${normalizeProfileId(profileId)}_v2`;
}

const ECHO_SAFE_STORAGE_KEY = "ounjai_echo_safe_v1";
const SPEAKER_TARGET_STORAGE_KEY = "ounjai_speaker_target_v1";

function loadStoredTranscript(profileId: string): TranscriptEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getTranscriptStorageKey(profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TranscriptEntry[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e) => e && typeof e.id === "string" && typeof e.text === "string" && e.text.trim())
      .map((e) => ({ ...e, isFinal: true }))
      .slice(-100);
  } catch {
    return [];
  }
}

function loadStoredEchoSafe(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(ECHO_SAFE_STORAGE_KEY);
    return raw === "false" ? false : true;
  } catch {
    return true;
  }
}

function loadStoredSpeakerTarget(): SpeakerOutputTarget {
  if (typeof window === "undefined") return "both";
  try {
    const raw = window.localStorage.getItem(SPEAKER_TARGET_STORAGE_KEY);
    if (raw === "esp32_only" || raw === "browser_only" || raw === "both") return raw;
  } catch {
    // ignore
  }
  return "both";
}

export function useLiveVoiceSession(
  options?: UseLiveVoiceSessionOptions
): UseLiveVoiceSessionReturn {
  const [status, setStatus] = useState<SessionStatus>("idle");
  const [isThinking, setIsThinking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [micWarning, setMicWarning] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isHardwarePaused, setIsHardwarePaused] = useState(false);
  const [echoSafeMode, setEchoSafeModeState] = useState<boolean>(loadStoredEchoSafe);
  const [isEchoLocked, setIsEchoLocked] = useState(false);
  const [espSpeakerPlaying, setEspSpeakerPlaying] = useState(false);
  const [esp32StartPrompt, setEsp32StartPrompt] = useState(false);
  const [speakerTarget, setSpeakerTargetState] = useState<SpeakerOutputTarget>(loadStoredSpeakerTarget);
  const currentProfileId = normalizeProfileId(options?.activeProfileId);
  const [hasMic, setHasMic] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [transcriptState, setTranscriptState] = useState<{
    profileId: string;
    entries: TranscriptEntry[];
  }>(() => ({
    profileId: currentProfileId,
    entries: loadStoredTranscript(currentProfileId),
  }));
  const activeProfileIdRef = useRef<string>(currentProfileId);

  const setTranscript = useCallback(
    (updater: TranscriptEntry[] | ((prev: TranscriptEntry[]) => TranscriptEntry[])) => {
      const targetProfileId = activeProfileIdRef.current;
      setTranscriptState((prev) => {
        const base =
          prev.profileId === targetProfileId
            ? prev.entries
            : loadStoredTranscript(targetProfileId);
        const nextEntries =
          typeof updater === "function" ? updater(base) : updater;
        return {
          profileId: targetProfileId,
          entries: nextEntries.slice(-100),
        };
      });
    },
    []
  );

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const filterNodesRef = useRef<AudioNode[]>([]);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMutedRef = useRef(false);
  const hardwarePausedRef = useRef(false);
  const echoSafeModeRef = useRef(true);
  const espSpeakerPlayingRef = useRef(false);
  const serverSpeakerPlayingRef = useRef(false);
  const echoCooldownUntilRef = useRef(0);
  const echoCooldownTimerRef = useRef<number | null>(null);
  const espSpeakerWatchdogRef = useRef<number | null>(null);
  const hasManualTargetRef = useRef(false);
  const speakerTargetRef = useRef<SpeakerOutputTarget>("both");
  const statusRef = useRef<SessionStatus>("idle");
  const activeUserEntryIdRef = useRef<string | null>(null);
  const activeAssistantEntryIdRef = useRef<string | null>(null);
  const lastLanguageRef = useRef<SpokenLanguage>("th");
  const onCareAlertRef = useRef(options?.onCareAlert);
  const onHybridStateRef = useRef(options?.onHybridState);
  const speechActiveRef = useRef(false);
  const speechStartAtRef = useRef(0);
  const lastSpeechAtRef = useRef(0);
  const lastGateActiveAtRef = useRef(0);
  const loudFrameStreakRef = useRef(0);
  const noiseFloorRmsRef = useRef(0.0035);
  const preRollFramesRef = useRef<Int16Array[]>([]);
  const pendingInputEndedAtRef = useRef<number | null>(null);
  const pendingSpeechDurationRef = useRef<number | null>(null);
  const reportedLatencyForTurnRef = useRef(false);

  const syncEchoLockState = useCallback(() => {
    const now = Date.now();
    const activePlayback =
      statusRef.current === "speaking" ||
      espSpeakerPlayingRef.current ||
      serverSpeakerPlayingRef.current;
    const locked =
      echoSafeModeRef.current && (activePlayback || now < echoCooldownUntilRef.current);
    setIsEchoLocked(locked);
  }, []);

  const bumpEchoCooldown = useCallback(
    (cooldownMs = 520) => {
      const targetUntil = Date.now() + cooldownMs;
      if (targetUntil > echoCooldownUntilRef.current) {
        echoCooldownUntilRef.current = targetUntil;
      }
      if (echoCooldownTimerRef.current !== null) {
        window.clearTimeout(echoCooldownTimerRef.current);
        echoCooldownTimerRef.current = null;
      }
      syncEchoLockState();
      const delay = Math.max(60, echoCooldownUntilRef.current - Date.now() + 20);
      echoCooldownTimerRef.current = window.setTimeout(() => {
        echoCooldownTimerRef.current = null;
        syncEchoLockState();
      }, delay);
    },
    [syncEchoLockState]
  );

  useEffect(() => {
    onCareAlertRef.current = options?.onCareAlert;
  }, [options?.onCareAlert]);

  useEffect(() => {
    onHybridStateRef.current = options?.onHybridState;
  }, [options?.onHybridState]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    hardwarePausedRef.current = isHardwarePaused;
  }, [isHardwarePaused]);

  useEffect(() => {
    echoSafeModeRef.current = echoSafeMode;
    try {
      window.localStorage.setItem(ECHO_SAFE_STORAGE_KEY, echoSafeMode ? "true" : "false");
    } catch {
      // ignore
    }
    syncEchoLockState();
  }, [echoSafeMode, syncEchoLockState]);

  useEffect(() => {
    speakerTargetRef.current = speakerTarget;
    try {
      window.localStorage.setItem(SPEAKER_TARGET_STORAGE_KEY, speakerTarget);
    } catch {
      // ignore
    }
  }, [speakerTarget]);

  // Persist Home View conversation transcript strictly within its owning profile's localStorage key
  useEffect(() => {
    try {
      window.localStorage.setItem(
        getTranscriptStorageKey(transcriptState.profileId),
        JSON.stringify(transcriptState.entries.slice(-100))
      );
    } catch {
      // ignore quota errors
    }
  }, [transcriptState]);

  // Hydrate recent messages from server vault whenever active profile changes (zero cross-profile bleed)
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/care/home-transcript")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            ok?: boolean;
            activeProfileId?: string;
            entries?: TranscriptEntry[];
          } | null
        ) => {
          if (cancelled || !data?.ok || !Array.isArray(data.entries)) {
            return;
          }
          if (data.activeProfileId && data.activeProfileId !== currentProfileId) {
            return;
          }
          let clearedAt = 0;
          try {
            clearedAt =
              Number(
                window.localStorage.getItem(getClearedAtStorageKey(currentProfileId)) || "0"
              ) || 0;
          } catch {
            clearedAt = 0;
          }
          const serverEntries = data.entries.filter(
            (e) => e && e.id && e.text?.trim() && (e.timestamp || 0) > clearedAt
          );
          if (serverEntries.length === 0) return;
          setTranscriptState((prev) => {
            if (prev.profileId !== currentProfileId) return prev;
            const map = new Map<string, TranscriptEntry>();
            for (const item of serverEntries) map.set(item.id, item);
            for (const item of prev.entries) map.set(item.id, item);
            return {
              profileId: currentProfileId,
              entries: Array.from(map.values())
                .sort((a, b) => a.timestamp - b.timestamp)
                .slice(-100),
            };
          });
        }
      )
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentProfileId]);

  useEffect(() => {
    statusRef.current = status;
    syncEchoLockState();
  }, [status, syncEchoLockState]);

  useEffect(() => {
    if (status !== "listening" && status !== "speaking") return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status]);

  const stopScheduledAudio = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = outputCtxRef.current ? outputCtxRef.current.currentTime : 0;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  const teardownMediaAndSocket = useCallback(() => {
    stopScheduledAudio();
    if (echoCooldownTimerRef.current !== null) {
      window.clearTimeout(echoCooldownTimerRef.current);
      echoCooldownTimerRef.current = null;
    }
    if (espSpeakerWatchdogRef.current !== null) {
      window.clearTimeout(espSpeakerWatchdogRef.current);
      espSpeakerWatchdogRef.current = null;
    }
    espSpeakerPlayingRef.current = false;
    serverSpeakerPlayingRef.current = false;
    echoCooldownUntilRef.current = 0;
    setEspSpeakerPlaying(false);
    setIsEchoLocked(false);

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    for (const node of filterNodesRef.current) {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    filterNodesRef.current = [];
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceNodeRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    activeUserEntryIdRef.current = null;
    activeAssistantEntryIdRef.current = null;
    speechActiveRef.current = false;
    lastGateActiveAtRef.current = 0;
    loudFrameStreakRef.current = 0;
    noiseFloorRmsRef.current = 0.0035;
    preRollFramesRef.current = [];
    pendingInputEndedAtRef.current = null;
    pendingSpeechDurationRef.current = null;
    reportedLatencyForTurnRef.current = false;
    setIsThinking(false);
    setHasMic(false);
  }, [stopScheduledAudio]);

  const finalizeOpenEntries = useCallback(() => {
    const userId = activeUserEntryIdRef.current;
    const assistantId = activeAssistantEntryIdRef.current;
    if (!userId && !assistantId) return;
    setTranscript((prev) =>
      prev.map((entry) =>
        entry.id === userId || entry.id === assistantId
          ? { ...entry, isFinal: true }
          : entry
      )
    );
    activeUserEntryIdRef.current = null;
    activeAssistantEntryIdRef.current = null;
  }, []);

  const appendTranscriptDelta = useCallback(
    (role: "user" | "assistant", delta: string) => {
      if (!delta) return;
      if (role === "user") {
        if (activeAssistantEntryIdRef.current) {
          const prevId = activeAssistantEntryIdRef.current;
          activeAssistantEntryIdRef.current = null;
          setTranscript((prev) =>
            prev.map((e) => (e.id === prevId ? { ...e, isFinal: true } : e))
          );
        }
        const existingId = activeUserEntryIdRef.current;
        if (existingId) {
          setTranscript((prev) =>
            prev.map((e) => (e.id === existingId ? { ...e, text: e.text + delta } : e))
          );
        } else {
          const newId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          activeUserEntryIdRef.current = newId;
          setTranscript((prev) => [
            ...prev,
            { id: newId, role: "user", text: delta.trimStart(), timestamp: Date.now(), isFinal: false },
          ]);
        }
      } else {
        if (activeUserEntryIdRef.current) {
          const prevId = activeUserEntryIdRef.current;
          activeUserEntryIdRef.current = null;
          setTranscript((prev) =>
            prev.map((e) => (e.id === prevId ? { ...e, isFinal: true } : e))
          );
        }
        const existingId = activeAssistantEntryIdRef.current;
        if (existingId) {
          setTranscript((prev) =>
            prev.map((e) => (e.id === existingId ? { ...e, text: e.text + delta } : e))
          );
        } else {
          const newId = `a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          activeAssistantEntryIdRef.current = newId;
          setTranscript((prev) => [
            ...prev,
            {
              id: newId,
              role: "assistant",
              text: delta.trimStart(),
              timestamp: Date.now(),
              isFinal: false,
            },
          ]);
        }
      }
    },
    []
  );

  const appendHybridTranscriptEntry = useCallback((entry: HybridTranscriptPayload) => {
    const cleanText = (entry.text || "").trim();
    if (!cleanText || !entry.id) return;
    setIsThinking(false);
    setTranscript((prev) => {
      const idx = prev.findIndex((e) => e.id === entry.id);
      if (idx >= 0) {
        const next = prev.slice();
        next[idx] = {
          ...next[idx],
          role: entry.role,
          text: cleanText,
          timestamp: entry.timestamp ?? next[idx].timestamp,
          isFinal: entry.isFinal !== false,
        };
        return next;
      }
      return [
        ...prev,
        {
          id: entry.id,
          role: entry.role,
          text: cleanText,
          timestamp: entry.timestamp ?? Date.now(),
          isFinal: entry.isFinal !== false,
        },
      ].slice(-100);
    });
  }, []);

  const reportClientPlaybackOnset = useCallback(() => {
    if (reportedLatencyForTurnRef.current) return;
    const endedAt = pendingInputEndedAtRef.current;
    if (endedAt === null) return;
    reportedLatencyForTurnRef.current = true;
    const latencyMs = Math.max(0, Date.now() - endedAt);
    const speechDurationMs = pendingSpeechDurationRef.current;
    pendingInputEndedAtRef.current = null;
    pendingSpeechDurationRef.current = null;
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(
          JSON.stringify({
            type: "turn_metrics",
            turnaroundLatencyMs: latencyMs,
            ...(speechDurationMs !== null ? { userSpeechDurationMs: speechDurationMs } : {}),
          })
        );
      } catch {
        // ignore closed socket
      }
    }
  }, []);

  const speakBrowserText = useCallback(
    (text: string, lang: SpokenLanguage) => {
      const clean = text.trim();
      if (!clean || typeof window === "undefined" || !("speechSynthesis" in window)) return;
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(clean);
        utterance.lang = lang === "th" ? "th-TH" : "en-US";
        utterance.rate = 0.9;
        utterance.pitch = 0.94;
        utterance.onstart = () => {
          reportClientPlaybackOnset();
          if (statusRef.current !== "idle" && statusRef.current !== "error") {
            setStatus("speaking");
          }
        };
        utterance.onend = () => {
          bumpEchoCooldown(520);
          if (statusRef.current === "speaking") {
            setStatus("listening");
          }
        };
        utterance.onerror = () => {
          bumpEchoCooldown(400);
          if (statusRef.current === "speaking") {
            setStatus("listening");
          }
        };
        window.speechSynthesis.speak(utterance);
      } catch {
        // ignore
      }
    },
    [bumpEchoCooldown, reportClientPlaybackOnset]
  );

  const playAudioChunk = useCallback(
    (base64Data: string) => {
      const ctx = outputCtxRef.current;
      if (!ctx || ctx.state === "closed") return;
      try {
        if (ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }
        const float32 = base64ToFloat32Pcm24k(base64Data);
        if (float32.length === 0) return;

        reportClientPlaybackOnset();

        const buffer = ctx.createBuffer(1, float32.length, 24000);
        buffer.getChannelData(0).set(float32);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);

        const now = ctx.currentTime;
        const startAt = Math.max(now + 0.015, nextStartTimeRef.current);
        nextStartTimeRef.current = startAt + buffer.duration;
        activeSourcesRef.current.add(source);
        setStatus("speaking");

        source.onended = () => {
          activeSourcesRef.current.delete(source);
          if (activeSourcesRef.current.size === 0) {
            bumpEchoCooldown(520);
            if (statusRef.current === "speaking") {
              setStatus("listening");
            }
          }
        };
        source.start(startAt);
      } catch {
        // ignore transient decode or closed-context errors
      }
    },
    [bumpEchoCooldown, reportClientPlaybackOnset]
  );

  const playWavAudio = useCallback(
    async (base64Wav: string) => {
      const ctx = outputCtxRef.current;
      if (!ctx) return;
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
      try {
        const audioBuffer = await ctx.decodeAudioData(base64ToArrayBuffer(base64Wav));
        reportClientPlaybackOnset();
        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(ctx.destination);
        const now = ctx.currentTime;
        const startAt = Math.max(now + 0.015, nextStartTimeRef.current);
        nextStartTimeRef.current = startAt + audioBuffer.duration;
        activeSourcesRef.current.add(source);
        setIsThinking(false);
        setStatus("speaking");
        source.onended = () => {
          activeSourcesRef.current.delete(source);
          if (activeSourcesRef.current.size === 0) {
            bumpEchoCooldown(520);
            if (statusRef.current === "speaking") {
              setStatus("listening");
            }
          }
        };
        source.start(startAt);
      } catch {
        // ignore decode errors
      }
    },
    [bumpEchoCooldown, reportClientPlaybackOnset]
  );

  const playHybridAudioWav = useCallback(
    async (base64Wav: string) => {
      if (!base64Wav || speakerTargetRef.current === "esp32_only") return;
      try {
        let ctx = outputCtxRef.current;
        if (!ctx || ctx.state === "closed") {
          const OutputCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          ctx = new OutputCtx({ sampleRate: 24000 });
          outputCtxRef.current = ctx;
          nextStartTimeRef.current = ctx.currentTime;
        }
        await playWavAudio(base64Wav);
      } catch {
        // Browser may require user gesture if not yet interacted; ESP32 speaker still plays
      }
    },
    [playWavAudio]
  );

  const setHardwarePaused = useCallback(
    (paused: boolean, syncToServer = false) => {
      hardwarePausedRef.current = paused;
      setIsHardwarePaused(paused);
      if (paused) {
        speechActiveRef.current = false;
        preRollFramesRef.current = [];
        stopScheduledAudio();
        if (statusRef.current === "speaking") {
          setStatus("listening");
        }
      }
      if (syncToServer && wsRef.current?.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(
            JSON.stringify({ type: "conversation_state_sync", active: !paused })
          );
        } catch {
          // ignore
        }
      }
    },
    [stopScheduledAudio]
  );

  const setSpeakerTarget = useCallback(
    (target: SpeakerOutputTarget, manual = true) => {
      if (manual) {
        hasManualTargetRef.current = true;
      }
      speakerTargetRef.current = target;
      setSpeakerTargetState(target);
      if (target === "esp32_only") {
        stopScheduledAudio();
      }
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: "set_speaker_target", target }));
        } catch {
          // ignore
        }
      }
    },
    [stopScheduledAudio]
  );

  const setEchoSafeMode = useCallback(
    (enabled: boolean) => {
      echoSafeModeRef.current = enabled;
      setEchoSafeModeState(enabled);
      syncEchoLockState();
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: "set_echo_safe", enabled }));
        } catch {
          // ignore
        }
      }
    },
    [syncEchoLockState]
  );

  const applyExternalSpeakerPlaybackState = useCallback(
    (payload: SpeakerPlaybackStatePayload) => {
      const isPlaying = Boolean(payload.playing);
      if (espSpeakerWatchdogRef.current !== null) {
        window.clearTimeout(espSpeakerWatchdogRef.current);
        espSpeakerWatchdogRef.current = null;
      }
      if (payload.source === "esp32") {
        espSpeakerPlayingRef.current = isPlaying;
        setEspSpeakerPlaying(isPlaying);
      } else {
        serverSpeakerPlayingRef.current = isPlaying;
      }
      if (isPlaying) {
        const remaining =
          typeof payload.estimatedRemainingMs === "number" && payload.estimatedRemainingMs > 0
            ? Math.min(18000, payload.estimatedRemainingMs)
            : 2500;
        echoCooldownUntilRef.current = Math.max(
          echoCooldownUntilRef.current,
          Date.now() + Math.min(remaining, 1500)
        );
        espSpeakerWatchdogRef.current = window.setTimeout(() => {
          espSpeakerWatchdogRef.current = null;
          espSpeakerPlayingRef.current = false;
          serverSpeakerPlayingRef.current = false;
          setEspSpeakerPlaying(false);
          bumpEchoCooldown(450);
        }, remaining + 600);
        syncEchoLockState();
      } else {
        espSpeakerPlayingRef.current = false;
        serverSpeakerPlayingRef.current = false;
        setEspSpeakerPlaying(false);
        bumpEchoCooldown(480);
      }
    },
    [bumpEchoCooldown, syncEchoLockState]
  );

  const applyExternalHybridState = useCallback(
    (payload: HybridStateUpdatePayload) => {
      const trigger = payload.trigger;
      const espCount = payload.hybrid?.esp32OnlineCount ?? 0;
      if (!hasManualTargetRef.current) {
        if (espCount > 0 && speakerTargetRef.current !== "esp32_only") {
          setSpeakerTarget("esp32_only", false);
        } else if (espCount === 0 && speakerTargetRef.current === "esp32_only") {
          setSpeakerTarget("both", false);
        }
      }

      const isLiveNow =
        statusRef.current === "listening" ||
        statusRef.current === "speaking" ||
        statusRef.current === "connecting";

      if (
        trigger === "esp32_stop" ||
        trigger === "simulator_stop" ||
        trigger === "web_pause"
      ) {
        setEsp32StartPrompt(false);
        if (isLiveNow) {
          setHardwarePaused(true, false);
        }
      } else if (
        trigger === "esp32_start" ||
        trigger === "simulator_start" ||
        trigger === "web_resume" ||
        trigger === "esp32_sos"
      ) {
        if (isLiveNow) {
          setEsp32StartPrompt(false);
          setIsMuted(false);
          isMutedRef.current = false;
          setHardwarePaused(false, false);
        } else if (
          (trigger === "esp32_start" || trigger === "simulator_start") &&
          !payload.autoStartSeamless
        ) {
          setEsp32StartPrompt(true);
        }
      }
    },
    [setHardwarePaused, setSpeakerTarget]
  );

  const dismissEsp32StartPrompt = useCallback(() => setEsp32StartPrompt(false), []);

  const stopSession = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: "conversation_state_sync", active: false }));
      } catch {
        // ignore
      }
    }
    finalizeOpenEntries();
    teardownMediaAndSocket();
    hardwarePausedRef.current = false;
    setIsHardwarePaused(false);
    setEsp32StartPrompt(false);
    setStatus("idle");
    setErrorMessage(null);
    setFallbackNotice(null);
    setMicWarning(null);
  }, [finalizeOpenEntries, teardownMediaAndSocket]);

  const startSession = useCallback(
    async (language: SpokenLanguage, greetingEnabled = true) => {
      lastLanguageRef.current = language;
      teardownMediaAndSocket();
      setErrorMessage(null);
      setFallbackNotice(null);
      setMicWarning(null);
      setElapsedSeconds(0);
      setIsMuted(false);
      isMutedRef.current = false;
      setIsHardwarePaused(false);
      hardwarePausedRef.current = false;
      setEsp32StartPrompt(false);
      setStatus("connecting");

      const OutputCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      let outputCtx: AudioContext;
      try {
        outputCtx = new OutputCtx({ sampleRate: 24000 });
      } catch {
        outputCtx = new OutputCtx();
      }
      await outputCtx.resume().catch(() => {});
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      try {
        if (navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1,
            },
          });
          mediaStreamRef.current = stream;
          const primaryTrack = stream.getAudioTracks()[0];
          if (primaryTrack) {
            primaryTrack.onended = () => {
              setHasMic(false);
              setMicWarning(
                language === "th"
                  ? "การเชื่อมต่อไมโครโฟนขาดหายชั่วคราว กรุณาลองกดเริ่มใหม่ครับ"
                  : "Microphone disconnected temporarily. Please restart the session."
              );
            };
          }

          let inputCtx: AudioContext;
          try {
            inputCtx = new OutputCtx({ sampleRate: 16000 });
          } catch {
            inputCtx = new OutputCtx();
          }
          await inputCtx.resume().catch(() => {});

          const source = inputCtx.createMediaStreamSource(stream);
          // Focus on close-talk human speech band (135Hz - 4400Hz) to strip AC/fan rumble & high hiss
          const highPass = inputCtx.createBiquadFilter();
          highPass.type = "highpass";
          highPass.frequency.value = 135;
          highPass.Q.value = 0.707;

          const lowPass = inputCtx.createBiquadFilter();
          lowPass.type = "lowpass";
          lowPass.frequency.value = 4400;
          lowPass.Q.value = 0.707;

          const processor = inputCtx.createScriptProcessor(2048, 1, 1);
          const silentGain = inputCtx.createGain();
          silentGain.gain.value = 0;

          source.connect(highPass);
          highPass.connect(lowPass);
          lowPass.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(inputCtx.destination);

          inputCtxRef.current = inputCtx;
          sourceNodeRef.current = source;
          filterNodesRef.current = [highPass, lowPass, silentGain];
          processorRef.current = processor;

          processor.onaudioprocess = (event) => {
            if (isMutedRef.current || hardwarePausedRef.current) return;
            const ws = wsRef.current;
            if (!ws || ws.readyState !== WebSocket.OPEN) return;
            if (statusRef.current !== "listening" && statusRef.current !== "speaking") return;

            const now = Date.now();
            const isAiSpeaking =
              statusRef.current === "speaking" ||
              espSpeakerPlayingRef.current ||
              serverSpeakerPlayingRef.current;

            if (isAiSpeaking && echoSafeModeRef.current) {
              // Half-Duplex Echo-Safe Gate: strictly mute mic transmission & purge VAD buffers while AI speaks
              echoCooldownUntilRef.current = Math.max(echoCooldownUntilRef.current, now + 500);
              speechActiveRef.current = false;
              loudFrameStreakRef.current = 0;
              lastGateActiveAtRef.current = 0;
              preRollFramesRef.current = [];
              return;
            }
            if (echoSafeModeRef.current && now < echoCooldownUntilRef.current) {
              // Acoustic decay tail window after AI finishes speaking
              speechActiveRef.current = false;
              loudFrameStreakRef.current = 0;
              preRollFramesRef.current = [];
              return;
            }

            try {
              const channelData = event.inputBuffer.getChannelData(0);
              let sumSq = 0;
              let peak = 0;
              for (let i = 0; i < channelData.length; i++) {
                const s = channelData[i];
                sumSq += s * s;
                const a = s < 0 ? -s : s;
                if (a > peak) peak = a;
              }
              const rms = Math.sqrt(sumSq / Math.max(1, channelData.length));

              // Adapt ambient noise floor slowly when idle so distant room noise stays gated out
              if (!speechActiveRef.current && !isAiSpeaking) {
                const clampedSample = Math.min(rms, 0.02);
                noiseFloorRmsRef.current = Math.max(
                  0.002,
                  Math.min(0.018, noiseFloorRmsRef.current * 0.94 + clampedSample * 0.06)
                );
              }

              const onsetThreshold =
                isAiSpeaking && !speechActiveRef.current
                  ? Math.max(0.032, noiseFloorRmsRef.current * 4.6)
                  : Math.max(0.0075, Math.min(0.024, noiseFloorRmsRef.current * 2.8));
              const sustainThreshold = onsetThreshold * 0.6;
              const activeThreshold = speechActiveRef.current ? sustainThreshold : onsetThreshold;

              const pcm16 = float32ToInt16Resampled(channelData, inputCtx.sampleRate, 16000);

              if (rms > activeThreshold) {
                loudFrameStreakRef.current += 1;
                const strongTransient = rms > onsetThreshold * 2.1 && peak > 0.045;
                if (!speechActiveRef.current && (loudFrameStreakRef.current >= 2 || strongTransient)) {
                  speechActiveRef.current = true;
                  speechStartAtRef.current = now;
                  lastGateActiveAtRef.current = now;
                  reportedLatencyForTurnRef.current = false;
                  // Flush 2 pre-roll frames (~256ms) so opening Thai consonants are never clipped
                  for (const preFrame of preRollFramesRef.current) {
                    ws.send(JSON.stringify({ type: "audio", data: int16ToBase64(preFrame) }));
                  }
                  preRollFramesRef.current = [];
                }
                if (speechActiveRef.current) {
                  lastSpeechAtRef.current = now;
                  lastGateActiveAtRef.current = now;
                  ws.send(JSON.stringify({ type: "audio", data: int16ToBase64(pcm16) }));
                }
              } else {
                loudFrameStreakRef.current = 0;
                if (speechActiveRef.current) {
                  const silenceElapsed = now - lastSpeechAtRef.current;
                  if (silenceElapsed >= 620) {
                    speechActiveRef.current = false;
                    lastGateActiveAtRef.current = 0;
                    const dur = lastSpeechAtRef.current - speechStartAtRef.current;
                    if (dur >= 200) {
                      pendingInputEndedAtRef.current = lastSpeechAtRef.current;
                      pendingSpeechDurationRef.current = dur;
                      reportedLatencyForTurnRef.current = false;
                      ws.send(JSON.stringify({ type: "speech_end", userSpeechDurationMs: dur }));
                      setIsThinking(true);
                    }
                  } else if (silenceElapsed < 220) {
                    // Brief hangover captures soft Thai syllable endings cleanly
                    ws.send(JSON.stringify({ type: "audio", data: int16ToBase64(pcm16) }));
                  } else {
                    // Stream pure digital silence (not room noise) before speech_end so VAD never stalls
                    const cleanSilence = new Int16Array(pcm16.length);
                    ws.send(JSON.stringify({ type: "audio", data: int16ToBase64(cleanSilence) }));
                  }
                } else {
                  // Keep 2-frame ring buffer of close-mic signal while staying silent to ambient noise
                  preRollFramesRef.current.push(pcm16);
                  if (preRollFramesRef.current.length > 2) {
                    preRollFramesRef.current.shift();
                  }
                }
              }
            } catch {
              // ignore closing socket frame error
            }
          };
          setHasMic(true);
        } else {
          setMicWarning(
            language === "th"
              ? "เบราว์เซอร์ไม่รองรับไมโครโฟน สามารถพิมพ์ข้อความคุยกับน้องอุ่นใจได้ครับ"
              : "Microphone unavailable — you can still type messages."
          );
        }
      } catch {
        setHasMic(false);
        setMicWarning(
          language === "th"
            ? "ไม่ได้รับสิทธิ์ไมโครโฟน สามารถพิมพ์ข้อความคุยกับน้องอุ่นใจได้ครับ"
            : "Microphone access declined — you can still type messages."
        );
      }

      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        try {
          ws.send(
            JSON.stringify({
              type: "init",
              language,
              greetingEnabled,
            })
          );
          ws.send(
            JSON.stringify({
              type: "set_speaker_target",
              target: speakerTargetRef.current,
            })
          );
          ws.send(
            JSON.stringify({
              type: "set_echo_safe",
              enabled: echoSafeModeRef.current,
            })
          );
          ws.send(
            JSON.stringify({
              type: "conversation_state_sync",
              active: true,
            })
          );
        } catch {
          // ignore if closed immediately
        }
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws) return;
        let msg: {
          type?: string;
          data?: string;
          text?: string;
          language?: SpokenLanguage;
          message?: string;
          fallbackNotice?: string;
          alert?: CaregiverAlert;
          record?: FactCheckRecord;
          hybrid?: HybridCompanionState;
          trigger?: string;
          conversationActive?: boolean;
          silent?: boolean;
          playing?: boolean;
          source?: "esp32" | "browser" | "server";
          estimatedRemainingMs?: number;
          holdUntil?: number;
        };
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        switch (msg.type) {
          case "ready":
            if (msg.fallbackNotice) setFallbackNotice(msg.fallbackNotice);
            setStatus("listening");
            break;
          case "hybrid_state":
            applyExternalHybridState(msg);
            onHybridStateRef.current?.(msg);
            break;
          case "speaker_playback_state":
            applyExternalSpeakerPlaybackState(msg);
            break;
          case "fallback_notice":
            if (msg.message) setFallbackNotice(msg.message);
            break;
          case "care_alert":
            if (msg.alert && onCareAlertRef.current) {
              onCareAlertRef.current(msg.alert);
            }
            break;
          case "fact_check_result":
            if (msg.record) {
              const rec = msg.record;
              finalizeOpenEntries();
              setTranscript((prev) => {
                if (prev.some((e) => e.factCheck?.id === rec.id)) return prev;
                return [
                  ...prev,
                  {
                    id: `fc-${rec.id}`,
                    role: "assistant",
                    text: rec.simpleSummaryForElder,
                    timestamp: rec.timestamp || Date.now(),
                    isFinal: true,
                    factCheck: rec,
                  },
                ];
              });
            }
            break;
          case "audio":
            if (msg.data) {
              setIsThinking(false);
              if (speakerTargetRef.current !== "esp32_only") {
                playAudioChunk(msg.data);
              } else {
                reportClientPlaybackOnset();
              }
            }
            break;
          case "audio_wav":
            if (msg.data) {
              setIsThinking(false);
              if (speakerTargetRef.current !== "esp32_only") {
                void playWavAudio(msg.data);
              } else {
                reportClientPlaybackOnset();
              }
            }
            break;
          case "speak_text":
            if (msg.text) {
              setIsThinking(false);
              if (speakerTargetRef.current !== "esp32_only") {
                speakBrowserText(msg.text, msg.language || lastLanguageRef.current);
              } else {
                reportClientPlaybackOnset();
              }
            }
            break;
          case "input_transcript":
            if (msg.text) appendTranscriptDelta("user", msg.text);
            break;
          case "output_transcript":
            if (msg.text) {
              setIsThinking(false);
              appendTranscriptDelta("assistant", msg.text);
            }
            break;
          case "hybrid_transcript": {
            const hMsg = msg as unknown as HybridTranscriptPayload;
            if (hMsg.id && hMsg.text) {
              appendHybridTranscriptEntry(hMsg);
            }
            break;
          }
          case "turn_complete":
            setIsThinking(false);
            finalizeOpenEntries();
            if (activeSourcesRef.current.size === 0) {
              setStatus("listening");
            }
            break;
          case "interrupted":
            setIsThinking(false);
            espSpeakerPlayingRef.current = false;
            serverSpeakerPlayingRef.current = false;
            echoCooldownUntilRef.current = 0;
            setEspSpeakerPlaying(false);
            stopScheduledAudio();
            finalizeOpenEntries();
            setStatus("listening");
            syncEchoLockState();
            break;
          case "error":
            setIsThinking(false);
            setErrorMessage(msg.message || "เกิดข้อผิดพลาดในการเชื่อมต่อเสียง");
            finalizeOpenEntries();
            teardownMediaAndSocket();
            setStatus("error");
            break;
          case "closed":
            setIsThinking(false);
            finalizeOpenEntries();
            teardownMediaAndSocket();
            setStatus("idle");
            break;
          default:
            break;
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        setErrorMessage("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์สนทนาได้");
        teardownMediaAndSocket();
        setStatus("error");
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        if (statusRef.current !== "error" && statusRef.current !== "idle") {
          finalizeOpenEntries();
          teardownMediaAndSocket();
          setStatus("idle");
        }
      };
    },
    [
      appendTranscriptDelta,
      applyExternalHybridState,
      applyExternalSpeakerPlaybackState,
      finalizeOpenEntries,
      playAudioChunk,
      playWavAudio,
      reportClientPlaybackOnset,
      speakBrowserText,
      stopScheduledAudio,
      syncEchoLockState,
      teardownMediaAndSocket,
    ]
  );

  const toggleMute = useCallback(() => setIsMuted((prev) => !prev), []);

  const sendTextMessage = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      stopScheduledAudio();
      finalizeOpenEntries();
      pendingInputEndedAtRef.current = Date.now();
      pendingSpeechDurationRef.current = null;
      reportedLatencyForTurnRef.current = false;
      setTranscript((prev) => [
        ...prev,
        {
          id: `u-txt-${Date.now()}`,
          role: "user",
          text: trimmed,
          timestamp: Date.now(),
          isFinal: true,
        },
      ]);
      setIsThinking(true);
      try {
        ws.send(JSON.stringify({ type: "text", text: trimmed }));
      } catch {
        setIsThinking(false);
        setErrorMessage("ไม่สามารถส่งข้อความได้ กรุณาลองใหม่อีกครั้ง");
      }
    },
    [finalizeOpenEntries, stopScheduledAudio]
  );

  const sparkFavoriteConversation = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    stopScheduledAudio();
    finalizeOpenEntries();
    pendingInputEndedAtRef.current = Date.now();
    pendingSpeechDurationRef.current = null;
    reportedLatencyForTurnRef.current = false;
    setIsThinking(true);
    try {
      ws.send(
        JSON.stringify({
          type: "spark_topic",
          language: lastLanguageRef.current,
        })
      );
    } catch {
      setIsThinking(false);
      setErrorMessage("ไม่สามารถเริ่มจุดประกายบทสนทนาได้ กรุณาลองใหม่อีกครั้ง");
    }
  }, [finalizeOpenEntries, stopScheduledAudio]);

  const clearTranscript = useCallback(() => {
    const profileId = activeProfileIdRef.current;
    setTranscriptState({ profileId, entries: [] });
    activeUserEntryIdRef.current = null;
    activeAssistantEntryIdRef.current = null;
    try {
      window.localStorage.setItem(getClearedAtStorageKey(profileId), String(Date.now()));
      window.localStorage.removeItem(getTranscriptStorageKey(profileId));
    } catch {
      // ignore
    }
  }, []);

  // Immediately clear and swap visible transcript + stop active session on profile switch
  useEffect(() => {
    if (activeProfileIdRef.current === currentProfileId) return;
    activeProfileIdRef.current = currentProfileId;
    teardownMediaAndSocket();
    hardwarePausedRef.current = false;
    setIsHardwarePaused(false);
    setEsp32StartPrompt(false);
    setStatus("idle");
    setErrorMessage(null);
    setFallbackNotice(null);
    setMicWarning(null);
    setTranscriptState({
      profileId: currentProfileId,
      entries: loadStoredTranscript(currentProfileId),
    });
  }, [currentProfileId, teardownMediaAndSocket]);

  const dismissFallbackNotice = useCallback(() => setFallbackNotice(null), []);

  useEffect(() => {
    return () => {
      teardownMediaAndSocket();
    };
  }, [teardownMediaAndSocket]);

  const transcript =
    transcriptState.profileId === currentProfileId
      ? transcriptState.entries
      : loadStoredTranscript(currentProfileId);

  return {
    status,
    isThinking,
    errorMessage,
    fallbackNotice,
    micWarning,
    isMuted,
    isHardwarePaused,
    echoSafeMode,
    isEchoLocked,
    espSpeakerPlaying,
    esp32StartPrompt,
    speakerTarget,
    hasMic,
    elapsedSeconds,
    transcript,
    startSession,
    stopSession,
    toggleMute,
    setEchoSafeMode,
    setSpeakerTarget,
    setHardwarePaused,
    applyExternalHybridState,
    applyExternalSpeakerPlaybackState,
    appendHybridTranscriptEntry,
    playHybridAudioWav,
    dismissEsp32StartPrompt,
    sendTextMessage,
    sparkFavoriteConversation,
    clearTranscript,
    dismissFallbackNotice,
  };
}
