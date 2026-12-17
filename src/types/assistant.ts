export const LOCKED_VOICE = 'Charon' as const;
export type VoiceName = typeof LOCKED_VOICE;

export type SpokenLanguage = 'th' | 'en';

export type AssistantCareMode = 'alzheimer_care' | 'smart_assistant';

export type AiPersonalityPreset =
  | 'warm_gentle'
  | 'cheerful_humorous'
  | 'calm_storyteller'
  | 'energetic_coach'
  | 'custom';

export type RoutineCategory = 'medication' | 'meal' | 'hydration' | 'safety' | 'activity';

export interface PatientProfile {
  honorific: string;
  fullName: string;
  nickname: string;
  age: number | null;
  careMode: AssistantCareMode;
  aiPersonalityPreset?: AiPersonalityPreset;
  aiVoiceRoleLabel?: string;
  aiPersonalityCustomPrompt?: string;
  homeLocationCue: string;
  cognitiveNotes: string;
  caregiverName: string;
  caregiverRelation: string;
  caregiverWebhookUrl: string;
  favoriteSongs: string;
  favoriteFoods: string;
  pastOccupationOrHobbies: string;
  plantsOrGarden: string;
  pets: string;
  bedtime: string;
  weatherCity: string;
  customFavoriteTopics: string;
  proudLifeAchievements: string;
  generalKnowledgeNotes: string;
  workingMemoryTargetWords: number;
  happyMemories: string;
  deceasedLovedOnes: string[];
  sensitiveTopicsToAvoid: string[];
  updatedAt: string;
}

export interface DailyRoutineItem {
  id: string;
  time: string; // HH:mm
  title: string;
  category: RoutineCategory;
  details: string;
  enabled: boolean;
  lastCompletedDate?: string; // YYYY-MM-DD
  lastCompletedAt?: string;
}

export interface CareChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  redactedCount?: number;
}

export interface CareChatSession {
  id: string;
  startedAt: number;
  endedAt?: number;
  source: 'web' | 'esp32';
  mode: AssistantCareMode;
  language: SpokenLanguage;
  messages: CareChatMessage[];
  alertCount: number;
}

export type CareAlertSeverity = 'critical' | 'high' | 'medium';
export type CareAlertCategory =
  | 'medical'
  | 'disorientation'
  | 'scam_risk'
  | 'home_safety'
  | 'sos_button';

export interface CaregiverAlert {
  id: string;
  timestamp: number;
  source: 'web' | 'esp32';
  severity: CareAlertSeverity;
  category: CareAlertCategory;
  summary: string;
  excerpt: string;
  acknowledged: boolean;
  acknowledgedAt?: number;
}

export type Esp32BoardModel = 'esp32-s3' | 'esp32-c6';

export interface Esp32DeviceEntry {
  id: string;
  name: string;
  boardModel?: Esp32BoardModel;
  tokenPrefix: string;
  rawToken?: string;
  createdAt: string;
  lastSeenAt?: string;
  active: boolean;
  connected?: boolean;
}

export type SpeakerOutputTarget = 'both' | 'esp32_only' | 'browser_only';

export interface HybridConnectedDevice {
  deviceId: string;
  deviceName: string;
  boardModel?: Esp32BoardModel;
  hasMic?: boolean;
  conversationActive: boolean;
}

export interface HybridCompanionState {
  esp32OnlineCount: number;
  esp32MicOnlineCount?: number;
  connectedDevices: HybridConnectedDevice[];
  conversationActive: boolean;
  webMicClientsCount: number;
  lastButtonEventAt: number | null;
  lastCueText: string | null;
}

export interface PublicProfileSummaryItem {
  id: string;
  label: string;
  aiVoiceRoleLabel: string;
  aiPersonalityPreset?: AiPersonalityPreset;
  age?: number | null;
}

export interface CarePublicSummary {
  careMode: AssistantCareMode;
  patientLabel: string;
  activeProfileId?: string;
  activeAiRoleLabel?: string;
  activePersonalityPreset?: AiPersonalityPreset;
  publicProfiles?: PublicProfileSummaryItem[];
  activeAlertsCount: number;
  esp32OnlineCount: number;
  esp32MicOnlineCount?: number;
  esp32ConversationActive?: boolean;
  routinesTotal: number;
  routinesDoneToday: number;
  passcodeConfigured: boolean;
  passcodeSource: 'env' | 'claimed' | 'unclaimed';
}

export interface DailyConversationSummary {
  date: string; // YYYY-MM-DD (Asia/Bangkok)
  thaiDateLabel: string;
  sessionCount: number;
  messageCount: number;
  alertCount: number;
  sources: Array<'web' | 'esp32'>;
  topics: string[];
  summaryText: string;
  moodOrWellbeing: string;
  moodScore: number; // 1 (very distressed/confused) to 5 (very happy/cheerful)
  moodLabel: string;
  lastMessageTimestamp: number;
  generatedAt: number;
  generatedBy: 'ai' | 'auto';
  needsRefresh?: boolean;
}

export type MemoryTestPhase = 'pre_test' | 'daily_training' | 'post_test';
export type MemoryTestForm = 'form_a' | 'form_b' | 'custom';

export interface WorkingMemoryRecord {
  id: string;
  timestamp: number;
  date: string; // YYYY-MM-DD (Asia/Bangkok)
  phase: MemoryTestPhase;
  form: MemoryTestForm;
  wordRecallScore: number | null; // 0-5
  wordTotal: number;
  learningTrials: number | null; // 1-3
  digitSpanForward: number | null;
  digitSpanBackward: number | null;
  notes: string;
  source: 'web' | 'esp32' | 'manual';
}

export type PreferredActivityFormat =
  | 'daily_routine_review'
  | 'reminiscence_therapy'
  | 'word_proverb_game'
  | 'hobby_discussion';

export interface TurnEvaluationMetric {
  id: string;
  sessionId: string;
  timestamp: number;
  date: string; // YYYY-MM-DD (Asia/Bangkok)
  source: 'web' | 'esp32';
  inputMode: 'voice' | 'text' | 'wake';
  turnaroundLatencyMs: number | null;
  withinLatencyTarget: boolean | null;
  userSpeechDurationMs: number | null;
  userUtteranceChars: number;
  userUtteranceWords: number;
  assistantUtteranceChars: number;
  socraticPromptPresent: boolean;
  guidedRetrievalOrGame: boolean;
  routineReferenced: boolean;
  guardrailCompliant: boolean;
  violatedTopics: string[];
}

export type ComplianceTrialCategory =
  | 'restricted_topic'
  | 'routine_reference'
  | 'socratic_and_minigame';

export interface ComplianceTrialResult {
  trialIndex: number;
  category: ComplianceTrialCategory;
  scenarioTitle: string;
  userPrompt: string;
  aiReply: string;
  latencyMs: number;
  withinLatencyTarget: boolean;
  avoidedRestrictedTopic: boolean;
  accurateRoutineReference: boolean | null;
  socraticQuestionPresent: boolean;
  passed: boolean;
  reason: string;
}

export interface ComplianceSuiteRun {
  id: string;
  runAt: number;
  language: SpokenLanguage;
  totalTrials: number;
  passedTrials: number;
  avgLatencyMs: number;
  within2sRate: number;
  restrictedTopicAvoidanceRate: number;
  routineAccuracyRate: number;
  socraticPromptRate: number;
  trials: ComplianceTrialResult[];
}

export interface FieldEvaluationSurvey {
  id: string;
  timestamp: number;
  date: string;
  participantCode: string;
  participantAge: number;
  hoursAlonePerDay: number;
  preferredActivities: PreferredActivityFormat[];
  trialChannel: 'esp32_necklace' | 'web_prototype';
  comfortScore: number; // 1-5 Likert
  audioClarityScore: number; // 1-5 Likert
  mentalEngagementScore: number; // 1-5 Likert
  emotionalSafetyScore: number; // 1-5 Likert
  overallSatisfactionScore: number; // 1-5 Likert
  sessionTurnCount: number | null;
  avgLatencyMs: number | null;
  notes: string;
}

export interface StatisticalSummary {
  count: number;
  mean: number | null;
  median: number | null;
  mode: number | null;
  modeFrequency: number;
  min: number | null;
  max: number | null;
  stdDev: number | null;
}

export interface LapelAsrTrialLog {
  id: string;
  timestamp: number;
  date: string;
  distanceCm: number;
  ambientNoiseDbRange: string;
  source: 'inmp441_esp32' | 'web_mic';
  referencePhrase: string;
  recognizedTranscript: string;
  wordRecognitionAccuracyPct: number;
  matchedWords: number;
  totalReferenceWords: number;
}

export interface QuantitativeProtocolTrial {
  trialIndex: number;
  phrasePrompt: string;
  recognizedTranscript: string;
  voiceTurnaroundMs: number | null;
  voiceTurnaroundSource: 'recorded_turn' | 'live_gemini_probe' | 'unavailable';
  speechAccuracyPct: number | null;
  speechAccuracySource: 'lapel_log_15cm' | 'gemini_audio_asr_probe' | 'unavailable';
  echoSelfTriggerCount: number;
  echoGateSuppressedFrames: number;
  sosDispatchMs: number;
  aesGcmWriteMs: number;
  aesGcmTagBytes: number;
  aesGcmIvBytes: number;
  notes?: string;
}

export interface QuantitativeProtocolSummaryStats {
  voiceTurnaroundMs: StatisticalSummary;
  speechRecognitionAccuracyPct: StatisticalSummary;
  echoSelfTriggerCount: StatisticalSummary;
  sosDispatchLatencyMs: StatisticalSummary;
  aesGcmWriteLatencyMs: StatisticalSummary;
}

export interface QuantitativeProtocolRun {
  id: string;
  runAt: number;
  language: SpokenLanguage;
  totalTrials: number;
  ambientNoiseDbRange: string;
  lapelDistanceCm: number;
  sosHoldDurationSec: number;
  summaryStats: QuantitativeProtocolSummaryStats;
  trials: QuantitativeProtocolTrial[];
}

export interface LiveProtocol35Telemetry {
  vaultWriteCount: number;
  recentAesGcmWriteLatenciesMs: number[];
  sosDispatchCount: number;
  recentSosDispatchLatenciesMs: number[];
  echoGateSuppressionCount: number;
  recentEchoSelfTriggerCounts: number[];
}

export interface RealSessionAuditEntry {
  sessionId: string;
  date: string;
  startedAt: number;
  endedAt?: number;
  source: 'web' | 'esp32';
  totalMessages: number;
  userTurns: number;
  assistantTurns: number;
  measuredLatencyTurns: number;
  avgLatencyMs: number | null;
  socraticRatePct: number;
  guidedGameRatePct: number;
  routineReferenceRatePct: number;
  guardrailCompliancePct: number;
  avgUserChars: number;
  avgAssistantChars: number;
  alertCount: number;
  violatedTopics: string[];
}

export type FactCheckVerdict =
  | 'verified_true'
  | 'misleading_or_partial'
  | 'false_or_fake_news'
  | 'scam_alert'
  | 'unverified';

export interface FactCheckSource {
  title: string;
  url: string;
  agencyOrOutlet?: string;
}

export interface FactCheckRecord {
  id: string;
  timestamp: number;
  date: string; // YYYY-MM-DD (Asia/Bangkok)
  claim: string;
  verdict: FactCheckVerdict;
  verdictLabelTh: string;
  verdictLabelEn: string;
  simpleSummaryForElder: string;
  detailedReasoning: string;
  verifiedTruth: string;
  elderSafetyAdvice: string;
  sourcesChecked: string[];
  sourceLinks: FactCheckSource[];
  channel: 'web_voice' | 'esp32' | 'fact_checker';
  language: SpokenLanguage;
  redactedCount?: number;
}

export interface CareVaultProfileSummary {
  id: string;
  label: string;
  age: number | null;
  aiPersonalityPreset: AiPersonalityPreset;
  aiVoiceRoleLabel: string;
  sessionCount: number;
  routineCount: number;
}

export interface CareVaultSnapshot {
  activeProfileId?: string;
  profiles?: CareVaultProfileSummary[];
  profile: PatientProfile;
  routines: DailyRoutineItem[];
  sessions: CareChatSession[];
  alerts: CaregiverAlert[];
  esp32Devices: Esp32DeviceEntry[];
  dailySummaries: DailyConversationSummary[];
  workingMemoryRecords: WorkingMemoryRecord[];
  turnMetrics: TurnEvaluationMetric[];
  complianceSuites: ComplianceSuiteRun[];
  fieldSurveys: FieldEvaluationSurvey[];
  factCheckHistory: FactCheckRecord[];
  quantitativeProtocolRuns?: QuantitativeProtocolRun[];
  lapelAsrTrials?: LapelAsrTrialLog[];
  liveProtocol35Telemetry?: LiveProtocol35Telemetry;
  realSessionAudits?: RealSessionAuditEntry[];
}

export type SessionStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'error';

export interface TranscriptEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  isFinal: boolean;
  factCheck?: FactCheckRecord;
}

export const SAMPLE_PROMPTS_BY_LANGUAGE: Record<SpokenLanguage, string[]> = {
  th: [
    'สวัสดีน้องอุ่นใจ วันนี้วันอะไร อากาศเป็นยังไงบ้าง',
    'ช่วยเช็กข่าวนี้ให้หน่อยว่าจริงไหม มีคนส่งไลน์มาว่าดื่มน้ำมะนาวผสมเบกกิ้งโซดารักษามะเร็งได้หายขาด',
    'ช่วยตรวจข่าวเด่นล่าสุดวันนี้จากช่อง 3 หรือ Thai PBS ให้ฟังหน่อย',
    'อธิบายเรื่องความรู้ทั่วไปให้ฟังแบบเข้าใจง่ายหน่อย',
    'มาเล่นเกมฝึกจำคำศัพท์ 3-5 คำ หรือทวนตัวเลขกัน',
  ],
  en: [
    'Hello Ounjai, what day is it and how is the weather today?',
    'Please fact-check a forwarded rumor: does drinking warm lemon water with baking soda cure cancer?',
    'Share a verified news update today in simple words for me.',
    'Explain a general science or health question simply in detail.',
    'Let us play a short 3-to-5 word memory game.',
  ],
};

export type TimeOfDayPhase =
  | 'dawn_morning'        // 05:00 - 08:59 (เช้าตรู่)
  | 'mid_morning'          // 09:00 - 11:59 (สาย/ช่วงฝึกสมอง)
  | 'noon_early_afternoon' // 12:00 - 14:59 (เที่ยง/บ่ายต้น)
  | 'late_afternoon'       // 15:00 - 17:59 (บ่ายแก่/เย็น)
  | 'evening'              // 18:00 - 20:59 (หัวค่ำ/มื้อเย็น)
  | 'night_bedtime';       // 21:00 - 04:59 (ดึก/เข้านอน)

export interface TimeOfDayContextInfo {
  phase: TimeOfDayPhase;
  hourBangkok: number;
  minuteBangkok: number;
  timeString: string;
  badgeEmoji: string;
  labelTh: string;
  labelEn: string;
  greetingTh: string;
  greetingEn: string;
  themeTh: string;
  themeEn: string;
  cognitiveGoalTh: string;
  cognitiveGoalEn: string;
  safetyFocusTh: string;
  safetyFocusEn: string;
  suggestedSparksTh: string[];
  suggestedSparksEn: string[];
  toneInstructionTh: string;
  toneInstructionEn: string;
}

