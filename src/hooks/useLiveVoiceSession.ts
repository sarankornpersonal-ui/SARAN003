import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CaregiverAlert,
  FactCheckRecord,
  SessionStatus,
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

export interface UseLiveVoiceSessionOptions {
  onCareAlert?: (alert: CaregiverAlert) => void;
}

export interface UseLiveVoiceSessionReturn {
  status: SessionStatus;
  isThinking: boolean;
  errorMessage: string | null;
  fallbackNotice: string | null;
  micWarning: string | null;
  isMuted: boolean;
  hasMic: boolean;
  elapsedSeconds: number;
  transcript: TranscriptEntry[];
  startSession: (language: SpokenLanguage, greetingEnabled?: boolean) => Promise<void>;
  stopSession: () => void;
  toggleMute: () => void;
  sendTextMessage: (text: string) => void;
  sparkFavoriteConversation: () => void;
  clearTranscript: () => void;
  dismissFallbackNotice: () => void;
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
  const [hasMic, setHasMic] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);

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
  const statusRef = useRef<SessionStatus>("idle");
  const activeUserEntryIdRef = useRef<string | null>(null);
  const activeAssistantEntryIdRef = useRef<string | null>(null);
  const lastLanguageRef = useRef<SpokenLanguage>("th");
  const onCareAlertRef = useRef(options?.onCareAlert);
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

  useEffect(() => {
    onCareAlertRef.current = options?.onCareAlert;
  }, [options?.onCareAlert]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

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
          if (statusRef.current === "speaking") {
            setStatus("listening");
          }
        };
        utterance.onerror = () => {
          if (statusRef.current === "speaking") {
            setStatus("listening");
          }
        };
        window.speechSynthesis.speak(utterance);
      } catch {
        // ignore
      }
    },
    [reportClientPlaybackOnset]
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
          if (activeSourcesRef.current.size === 0 && statusRef.current === "speaking") {
            setStatus("listening");
          }
        };
        source.start(startAt);
      } catch {
        // ignore transient decode or closed-context errors
      }
    },
    [reportClientPlaybackOnset]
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
          if (activeSourcesRef.current.size === 0 && statusRef.current === "speaking") {
            setStatus("listening");
          }
        };
        source.start(startAt);
      } catch {
        // ignore decode errors
      }
    },
    [reportClientPlaybackOnset]
  );

  const stopSession = useCallback(() => {
    finalizeOpenEntries();
    teardownMediaAndSocket();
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
            if (isMutedRef.current) return;
            const ws = wsRef.current;
            if (!ws || ws.readyState !== WebSocket.OPEN) return;
            if (statusRef.current !== "listening" && statusRef.current !== "speaking") return;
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
              const now = Date.now();
              const isAiSpeaking = statusRef.current === "speaking";

              // Adapt ambient noise floor slowly when idle so distant room noise stays gated out
              if (!speechActiveRef.current && !isAiSpeaking) {
                const clampedSample = Math.min(rms, 0.02);
                noiseFloorRmsRef.current = Math.max(
                  0.002,
                  Math.min(0.018, noiseFloorRmsRef.current * 0.94 + clampedSample * 0.06)
                );
              }

              const onsetThreshold = isAiSpeaking && !speechActiveRef.current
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
              playAudioChunk(msg.data);
            }
            break;
          case "audio_wav":
            if (msg.data) void playWavAudio(msg.data);
            break;
          case "speak_text":
            if (msg.text) {
              setIsThinking(false);
              speakBrowserText(msg.text, msg.language || lastLanguageRef.current);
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
          case "turn_complete":
            setIsThinking(false);
            finalizeOpenEntries();
            if (activeSourcesRef.current.size === 0) {
              setStatus("listening");
            }
            break;
          case "interrupted":
            setIsThinking(false);
            stopScheduledAudio();
            finalizeOpenEntries();
            setStatus("listening");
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
      finalizeOpenEntries,
      playAudioChunk,
      playWavAudio,
      speakBrowserText,
      stopScheduledAudio,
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
    setTranscript([]);
    activeUserEntryIdRef.current = null;
    activeAssistantEntryIdRef.current = null;
  }, []);

  const dismissFallbackNotice = useCallback(() => setFallbackNotice(null), []);

  useEffect(() => {
    return () => {
      teardownMediaAndSocket();
    };
  }, [teardownMediaAndSocket]);

  return {
    status,
    isThinking,
    errorMessage,
    fallbackNotice,
    micWarning,
    isMuted,
    hasMic,
    elapsedSeconds,
    transcript,
    startSession,
    stopSession,
    toggleMute,
    sendTextMessage,
    sparkFavoriteConversation,
    clearTranscript,
    dismissFallbackNotice,
  };
}
