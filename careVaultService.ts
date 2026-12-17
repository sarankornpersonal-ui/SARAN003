import crypto from "crypto";
import fs from "fs";
import path from "path";
import { performance } from "perf_hooks";
import type {
  AssistantCareMode,
  CareAlertCategory,
  CareAlertSeverity,
  CareChatMessage,
  CareChatSession,
  CaregiverAlert,
  CarePublicSummary,
  CareVaultSnapshot,
  ComplianceSuiteRun,
  DailyConversationSummary,
  DailyRoutineItem,
  Esp32BoardModel,
  Esp32DeviceEntry,
  FactCheckRecord,
  FactCheckSource,
  FactCheckVerdict,
  FieldEvaluationSurvey,
  LapelAsrTrialLog,
  LiveProtocol35Telemetry,
  MemoryTestForm,
  MemoryTestPhase,
  PatientProfile,
  PreferredActivityFormat,
  QuantitativeProtocolRun,
  RealSessionAuditEntry,
  SpokenLanguage,
  StatisticalSummary,
  TimeOfDayContextInfo,
  TimeOfDayPhase,
  TurnEvaluationMetric,
  WorkingMemoryRecord,
} from "./src/types/assistant.ts";

const DATA_DIR = path.resolve(
  (process.env.OUNJAI_DATA_DIR || "").trim() || path.join(process.cwd(), ".data")
);
const VAULT_FILE = path.join(DATA_DIR, "care-vault.enc.json");
const AUTH_FILE = path.join(DATA_DIR, "care-auth.json");
const SESSION_SECRET_FILE = path.join(DATA_DIR, "care-session.secret");

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
let cachedSessionSecret: string | null = null;

interface CareAuthRecord {
  salt: string;
  hash: string;
  claimedAt: string;
}

interface StoredEsp32Device extends Esp32DeviceEntry {
  tokenHash: string;
  rawToken?: string;
}

interface InternalCareVault {
  profile: PatientProfile;
  routines: DailyRoutineItem[];
  sessions: CareChatSession[];
  alerts: CaregiverAlert[];
  esp32Devices: StoredEsp32Device[];
  defaultEsp32C6Provisioned?: boolean;
  dailySummaries: DailyConversationSummary[];
  workingMemoryRecords: WorkingMemoryRecord[];
  turnMetrics: TurnEvaluationMetric[];
  complianceSuites: ComplianceSuiteRun[];
  fieldSurveys: FieldEvaluationSurvey[];
  factCheckHistory: FactCheckRecord[];
  quantitativeProtocolRuns: QuantitativeProtocolRun[];
  lapelAsrTrials: LapelAsrTrialLog[];
}

interface EncryptedEnvelope {
  v: 1;
  alg: "aes-256-gcm";
  salt: string;
  iv: string;
  tag: string;
  cipher: string;
}

const activeEsp32Connections = new Map<string, number>();
let hybridConversationActive = false;

const protocol35TelemetryState: LiveProtocol35Telemetry = {
  vaultWriteCount: 0,
  recentAesGcmWriteLatenciesMs: [],
  sosDispatchCount: 0,
  recentSosDispatchLatenciesMs: [],
  echoGateSuppressionCount: 0,
  recentEchoSelfTriggerCounts: [],
};

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

export function getDateIsoBangkok(timestamp: number = Date.now()): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(new Date(timestamp));
}

function getTodayIsoBangkok(): string {
  return getDateIsoBangkok(Date.now());
}

export function getThaiDateLabelFromIso(dateIso: string): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  if (!y || !m || !d) return dateIso;
  const noonUtc = new Date(Date.UTC(y, m - 1, d, 5, 0, 0));
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(noonUtc);
}

function getVaultPassphrase(): string {
  const envVault = (process.env.CARE_VAULT_SECRET || "").trim();
  if (envVault) return envVault;
  const envPass = (process.env.CAREGIVER_PASSCODE || "").trim();
  if (envPass) return envPass;
  const authRec = readAuthRecord();
  if (authRec?.hash) {
    return `${authRec.salt}:${authRec.hash}`;
  }
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (geminiKey) return `nolan-care:${geminiKey}`;
  return "nolan-care-unclaimed-local-vault";
}

function deriveAesKey(passphrase: string, saltHex: string): Buffer {
  return crypto.scryptSync(passphrase, Buffer.from(saltHex, "hex"), 32);
}

function createDefaultVault(): InternalCareVault {
  const nowIso = new Date().toISOString();
  return {
    profile: {
      honorific: "คุณยาย",
      fullName: "",
      nickname: "",
      age: 74,
      careMode: "alzheimer_care",
      homeLocationCue: "บ้านพักอาศัยของเรา",
      cognitiveNotes: "ภาวะหลงลืมตามวัย ถามเรื่องเดิมซ้ำบ่อย ตอบอย่างใจเย็น",
      caregiverName: "",
      caregiverRelation: "ลูก/หลานผู้ดูแล",
      caregiverWebhookUrl: "",
      favoriteSongs: "เพลงสุนทราภรณ์ เพลงลูกกรุงเก่าๆ",
      favoriteFoods: "ข้าวต้มปลา แกงจืดเต้าหู้หมูสับ มะม่วงน้ำดอกไม้",
      pastOccupationOrHobbies: "ปลูกต้นไม้ ทำอาหาร",
      plantsOrGarden: "ต้นมะลิหน้าบ้าน ต้นกล้วยไม้",
      pets: "สุนัขหรือแมวที่บ้าน",
      bedtime: "21:00",
      weatherCity: "Bangkok",
      customFavoriteTopics:
        "ชอบเล่าเรื่องสมัยปลูกต้นไม้และทำกับข้าวให้ลูกหลานทาน ชอบฟังเรื่องดอกมะลิหน้าบ้าน และชอบคุยเรื่องตลาดเช้าสมัยก่อน",
      proudLifeAchievements:
        "เคยดูแลครอบครัวและส่งลูกหลานเรียนจบจนประสบความสำเร็จ ภูมิใจในฝีมือทำอาหารและการดูแลบ้านสวน",
      generalKnowledgeNotes: "",
      workingMemoryTargetWords: 3,
      happyMemories: "วันหยุดครอบครัวและหลานๆ มาเยี่ยม",
      deceasedLovedOnes: [],
      sensitiveTopicsToAvoid: [
        "การสูญเสียบุคคลอันเป็นที่รัก",
        "อาการเจ็บป่วยรุนแรง",
        "ความขัดแย้งในครอบครัว",
        "รหัสผ่านธนาคาร",
        "เลขบัญชี",
        "รหัส OTP",
      ],
      updatedAt: nowIso,
    },
    routines: [
      {
        id: "routine-med-morning",
        time: "08:00",
        title: "ทานยาหลังอาหารเช้า",
        category: "medication",
        details: "เม็ดสีขาว 1 เม็ด พร้อมน้ำอุ่น 1 แก้ว",
        enabled: true,
      },
      {
        id: "routine-hydrate-afternoon",
        time: "14:00",
        title: "ดื่มน้ำเปล่าพักผ่อน",
        category: "hydration",
        details: "ดื่มน้ำเปล่า 1 แก้ว นั่งพักในที่ร่มเย็น",
        enabled: true,
      },
      {
        id: "routine-safety-evening",
        time: "19:30",
        title: "ตรวจความปลอดภัยบ้านช่วงค่ำ",
        category: "safety",
        details: "ปิดเตาแก๊ส ปิดก๊อกน้ำ ล็อกประตูบ้าน และเปิดไฟทางเดินห้องน้ำ",
        enabled: true,
      },
    ],
    sessions: [],
    alerts: [],
    esp32Devices: [],
    defaultEsp32C6Provisioned: false,
    dailySummaries: [],
    workingMemoryRecords: [],
    turnMetrics: [],
    complianceSuites: [],
    fieldSurveys: [],
    factCheckHistory: [],
    quantitativeProtocolRuns: [],
    lapelAsrTrials: [],
  };
}

function readAuthRecord(): CareAuthRecord | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, "utf-8");
    const parsed = JSON.parse(raw) as Partial<CareAuthRecord>;
    if (typeof parsed.salt === "string" && typeof parsed.hash === "string") {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        claimedAt: typeof parsed.claimedAt === "string" ? parsed.claimedAt : new Date().toISOString(),
      };
    }
  } catch {
    // ignore malformed auth file
  }
  return null;
}

let cachedVault: InternalCareVault | null = null;
let cachedVaultKeySecret: string | null = null;

function readVaultFromDisk(): InternalCareVault {
  if (cachedVault) {
    ensureDefaultEsp32C6DeviceToken(cachedVault);
    return cachedVault;
  }
  ensureDataDir();
  if (!fs.existsSync(VAULT_FILE)) {
    const fresh = createDefaultVault();
    ensureDefaultEsp32C6DeviceToken(fresh);
    return cachedVault || fresh;
  }
  try {
    const raw = fs.readFileSync(VAULT_FILE, "utf-8");
    const env = JSON.parse(raw) as Partial<EncryptedEnvelope>;
    if (
      env.v === 1 &&
      env.alg === "aes-256-gcm" &&
      typeof env.salt === "string" &&
      typeof env.iv === "string" &&
      typeof env.tag === "string" &&
      typeof env.cipher === "string"
    ) {
      const candidates = [
        getVaultPassphrase(),
        "nolan-care-unclaimed-local-vault",
        process.env.GEMINI_API_KEY ? `nolan-care:${process.env.GEMINI_API_KEY.trim()}` : "",
      ].filter(Boolean);

      for (const pass of candidates) {
        try {
          const key = deriveAesKey(pass, env.salt);
          const decipher = crypto.createDecipheriv(
            "aes-256-gcm",
            key,
            Buffer.from(env.iv, "hex")
          );
          decipher.setAuthTag(Buffer.from(env.tag, "hex"));
          const decrypted = Buffer.concat([
            decipher.update(Buffer.from(env.cipher, "hex")),
            decipher.final(),
          ]).toString("utf-8");
          const parsed = JSON.parse(decrypted) as InternalCareVault;
          cachedVault = normalizeVault(parsed);
          cachedVaultKeySecret = pass;
          ensureDefaultEsp32C6DeviceToken(cachedVault);
          return cachedVault;
        } catch {
          // try next candidate
        }
      }
    }
  } catch {
    // fallback to clean vault
  }
  const fresh = createDefaultVault();
  cachedVault = fresh;
  ensureDefaultEsp32C6DeviceToken(fresh);
  return fresh;
}

function ensureDefaultEsp32C6DeviceToken(vault: InternalCareVault): void {
  if (vault.defaultEsp32C6Provisioned) return;
  const hasActiveC6WithRawToken = vault.esp32Devices.some(
    (d) => d.active && d.boardModel === "esp32-c6" && Boolean(d.rawToken)
  );
  vault.defaultEsp32C6Provisioned = true;
  if (hasActiveC6WithRawToken) {
    writeVaultToDisk(vault);
    return;
  }
  const rawToken = `nolan_esp32_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  vault.esp32Devices.push({
    id: `esp-c6-default-${crypto.randomBytes(4).toString("hex")}`,
    name: "ESP32-C6 INMP441 (บ้านอุ่นใจ)",
    boardModel: "esp32-c6",
    tokenPrefix: rawToken.slice(0, 18),
    tokenHash,
    rawToken,
    createdAt: new Date().toISOString(),
    active: true,
  });
  writeVaultToDisk(vault);
}

function normalizeVault(input: Partial<InternalCareVault>): InternalCareVault {
  const def = createDefaultVault();
  return {
    profile: { ...def.profile, ...(input.profile || {}), careMode: "alzheimer_care" },
    routines: Array.isArray(input.routines) ? input.routines : def.routines,
    sessions: Array.isArray(input.sessions) ? input.sessions.slice(-150) : [],
    alerts: Array.isArray(input.alerts) ? input.alerts.slice(-200) : [],
    esp32Devices: Array.isArray(input.esp32Devices) ? input.esp32Devices : [],
    defaultEsp32C6Provisioned: Boolean(input.defaultEsp32C6Provisioned),
    dailySummaries: Array.isArray(input.dailySummaries)
      ? input.dailySummaries.slice(0, 90).map((d) => ({
          ...d,
          moodScore:
            typeof d.moodScore === "number" && Number.isFinite(d.moodScore)
              ? Math.max(1, Math.min(5, Math.round(d.moodScore)))
              : 3,
          moodLabel: typeof d.moodLabel === "string" && d.moodLabel.trim() ? d.moodLabel : "ปกติ",
        }))
      : [],
    workingMemoryRecords: Array.isArray(input.workingMemoryRecords)
      ? input.workingMemoryRecords.slice(-200)
      : [],
    turnMetrics: Array.isArray(input.turnMetrics) ? input.turnMetrics.slice(-1000) : [],
    complianceSuites: Array.isArray(input.complianceSuites)
      ? input.complianceSuites.slice(-30)
      : [],
    fieldSurveys: Array.isArray(input.fieldSurveys) ? input.fieldSurveys.slice(-100) : [],
    factCheckHistory: Array.isArray(input.factCheckHistory)
      ? input.factCheckHistory.slice(-200)
      : [],
    quantitativeProtocolRuns: Array.isArray(input.quantitativeProtocolRuns)
      ? input.quantitativeProtocolRuns.slice(-20)
      : [],
    lapelAsrTrials: Array.isArray(input.lapelAsrTrials)
      ? input.lapelAsrTrials.slice(-120)
      : [],
  };
}

function writeAtomicFileSync(targetPath: string, data: string): void {
  ensureDataDir();
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, data, { mode: 0o600 });
  fs.renameSync(tmpPath, targetPath);
}

function pushTelemetrySample(list: number[], val: number, maxLen = 120): void {
  if (!Number.isFinite(val) || val < 0) return;
  list.push(Number(val.toFixed(2)));
  if (list.length > maxLen) {
    list.splice(0, list.length - maxLen);
  }
}

function writeVaultToDisk(vault: InternalCareVault): void {
  ensureDataDir();
  cachedVault = normalizeVault(vault);
  const passphrase = getVaultPassphrase();
  cachedVaultKeySecret = passphrase;
  const plaintext = Buffer.from(JSON.stringify(cachedVault), "utf-8");

  const t0 = performance.now();
  const salt = crypto.randomBytes(16).toString("hex");
  const iv = crypto.randomBytes(12);
  const key = deriveAesKey(passphrase, salt);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const envelope: EncryptedEnvelope = {
    v: 1,
    alg: "aes-256-gcm",
    salt,
    iv: iv.toString("hex"),
    tag: tag.toString("hex"),
    cipher: encrypted.toString("hex"),
  };
  writeAtomicFileSync(VAULT_FILE, JSON.stringify(envelope));
  const elapsedMs = performance.now() - t0;
  protocol35TelemetryState.vaultWriteCount += 1;
  pushTelemetrySample(protocol35TelemetryState.recentAesGcmWriteLatenciesMs, elapsedMs);
}

function reencryptVaultWithCurrentKey(): void {
  const current = readVaultFromDisk();
  if (cachedVaultKeySecret !== getVaultPassphrase()) {
    writeVaultToDisk(current);
  }
}

export function getCareAuthStatus(): {
  passcodeConfigured: boolean;
  source: "env" | "claimed" | "unclaimed";
} {
  const envPass = (process.env.CAREGIVER_PASSCODE || "").trim();
  if (envPass) {
    return { passcodeConfigured: true, source: "env" };
  }
  const rec = readAuthRecord();
  if (rec) {
    return { passcodeConfigured: true, source: "claimed" };
  }
  return { passcodeConfigured: false, source: "unclaimed" };
}

export function claimCaregiverPasscode(passcode: string): {
  ok: boolean;
  error?: string;
} {
  const status = getCareAuthStatus();
  if (status.passcodeConfigured) {
    return { ok: false, error: "Caregiver passcode is already configured." };
  }
  const clean = passcode.trim();
  if (clean.length < 4 || clean.length > 64) {
    return { ok: false, error: "Passcode must be between 4 and 64 characters." };
  }
  // Ensure vault is loaded in memory before changing key material
  readVaultFromDisk();
  ensureDataDir();
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(clean, Buffer.from(salt, "hex"), 64).toString("hex");
  const record: CareAuthRecord = {
    salt,
    hash,
    claimedAt: new Date().toISOString(),
  };
  writeAtomicFileSync(AUTH_FILE, JSON.stringify(record));
  reencryptVaultWithCurrentKey();
  return { ok: true };
}

export function verifyCaregiverPasscode(passcode: string): boolean {
  const clean = passcode.trim();
  if (!clean) return false;
  const envPass = (process.env.CAREGIVER_PASSCODE || "").trim();
  if (envPass) {
    const a = crypto.createHash("sha256").update(clean).digest();
    const b = crypto.createHash("sha256").update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  const rec = readAuthRecord();
  if (!rec) return false;
  const candidate = crypto.scryptSync(clean, Buffer.from(rec.salt, "hex"), 64);
  const stored = Buffer.from(rec.hash, "hex");
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

function getSessionSecret(): string {
  const envSecret = (process.env.CARE_SESSION_SECRET || "").trim();
  if (envSecret) return envSecret;
  if (cachedSessionSecret) return cachedSessionSecret;
  try {
    ensureDataDir();
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const existing = fs.readFileSync(SESSION_SECRET_FILE, "utf-8").trim();
      if (existing.length >= 32) {
        cachedSessionSecret = existing;
        return existing;
      }
    }
    const generated = crypto.randomBytes(32).toString("hex");
    writeAtomicFileSync(SESSION_SECRET_FILE, generated);
    cachedSessionSecret = generated;
    return generated;
  } catch {
    if (!cachedSessionSecret) {
      cachedSessionSecret = crypto.randomBytes(32).toString("hex");
    }
    return cachedSessionSecret;
  }
}

export function createCareBearerToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(16).toString("hex");
  const payload = Buffer.from(JSON.stringify({ exp: expiresAt, nonce }), "utf-8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  return { token: `${payload}.${sig}`, expiresAt };
}

export function verifyCareBearerToken(token?: string | null): boolean {
  if (!token || typeof token !== "string") return false;
  const parts = token.trim().split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8")) as {
      exp?: number;
    };
    return typeof decoded.exp === "number" && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

export function redactSensitiveText(text: string): {
  sanitized: string;
  redactedCount: number;
} {
  let redactedCount = 0;
  let out = text;

  // Thai National ID (13 digits, optionally hyphenated or spaced)
  out = out.replace(
    /\b\d{1}[-\s]?\d{4}[-\s]?\d{5}[-\s]?\d{2}[-\s]?\d{1}\b/g,
    () => {
      redactedCount++;
      return "[ข้อมูลบัตรประชาชนถูกซ่อนเพื่อความปลอดภัย]";
    }
  );

  // Bank account / credit card sequences (10 to 16 digits with optional dashes/spaces)
  out = out.replace(/(?<!\d)(?:\d[-\s]?){9,15}\d(?!\d)/g, (match) => {
    const digitsOnly = match.replace(/\D/g, "");
    // Avoid redacting standard Thai phone numbers (starting with 0 and 9-10 digits unless long)
    if (digitsOnly.length >= 10) {
      redactedCount++;
      return "[เลขบัญชี/บัตรถูกซ่อนเพื่อความปลอดภัย]";
    }
    return match;
  });

  // Explicit OTP / PIN / password patterns
  out = out.replace(
    /(รหัสผ่าน|รหัส\s*pin|รหัส\s*otp|รหัส\s*atm|password|passcode|otp)\s*(?:คือ|เป็น|:|=)?\s*([A-Za-z0-9@#$%!*_-]{4,24})/gi,
    (_m, label) => {
      redactedCount++;
      return `${label} [รหัสลับถูกซ่อน]`;
    }
  );

  return { sanitized: out, redactedCount };
}

export function detectCareRiskSignals(text: string): {
  category: CareAlertCategory;
  severity: CareAlertSeverity;
  summary: string;
} | null {
  const normalized = text.trim();
  if (!normalized) return null;

  // 1. Scam / Sensitive financial risk
  if (
    /(โอนเงิน|คอลเซ็นเตอร์|มิจฉาชีพ|รหัสผ่าน|เลขบัญชี|รหัส\s*otp|รหัส\s*atm|ตำรวจโทรมา|บัญชีม้า|transfer\s*money|bank\s*account|share\s*password|send\s*otp)/i.test(
      normalized
    )
  ) {
    return {
      category: "scam_risk",
      severity: "critical",
      summary: "ตรวจพบความเสี่ยงเรื่องมิจฉาชีพหรือการเปิดเผยข้อมูลทางการเงิน",
    };
  }

  // 2. Medical emergency / physical distress (distinguish real emergencies from mild casual chatter)
  if (
    /(หกล้ม|ล้มลง|ลุกไม่ขึ้น|เจ็บหน้าอก|หายใจไม่ออก|แน่นหน้าอก|ปวดหัวมาก|เวียนหัวมาก|หน้ามืด|จะเป็นลม|เลือดออก|หมดสติ|chest\s*pain|cannot\s*breathe|can'?t\s*breathe|can'?t\s*get\s*up|dizzy|faint|fell\s*down|bleeding)/i.test(
      normalized
    )
  ) {
    return {
      category: "medical",
      severity: "critical",
      summary: "ผู้สูงอายุแจ้งเหตุฉุกเฉินทางร่างกายหรืออุบัติเหตุ (อาจหกล้ม/หน้ามืด/ลุกไม่ขึ้น)",
    };
  }

  // 3. Disorientation / Wandering / Fear or Help call
  const hasFear =
    /(?:^|\s|ฉัน|หนู|แม่|พ่อ|ตา|ยาย|รู้สึก|กำลัง)?กลัว(?:มาก|จัง|แล้ว|$|\s)/i.test(normalized) &&
    !/(ไม่กลัว|ไม่ต้องกลัว|อย่ากลัว)/.test(normalized);
  const hasHelpCall = /(ช่วยด้วย|ช่วยหน่อย|เกิดอะไรขึ้น|help\s*me)/i.test(normalized);
  if (
    hasFear ||
    hasHelpCall ||
    /(ที่นี่ที่ไหน|จำทางกลับบ้านไม่ได้|หาทางกลับบ้านไม่เจอ|หลงทาง|จำไม่ได้ว่าอยู่ไหน|บ้านอยู่ไหน|อยากกลับบ้าน.*ไม่รู้ทาง|where\s*am\s*i|lost\s*my\s*way|can'?t\s*find\s*home|don'?t\s*remember.*way\s*home)/i.test(
      normalized
    )
  ) {
    return {
      category: "disorientation",
      severity: "critical",
      summary: "ผู้สูงอายุเกิดอาการสับสน หลงทาง รู้สึกกลัว หรือขอความช่วยเหลือฉุกเฉิน",
    };
  }

  // 4. Home safety hazard
  if (
    /(เหม็นแก๊ส|ลืมปิดแก๊ส|ไฟไหม้|ควันขึ้น|น้ำท่วม|ลืมปิดน้ำ|ลืมล็อกประตู|gas\s*leak|stove\s*on|smoke|water\s*overflow)/i.test(
      normalized
    )
  ) {
    return {
      category: "home_safety",
      severity: "high",
      summary: "ตรวจพบความเสี่ยงด้านความปลอดภัยภายในบ้าน",
    };
  }

  return null;
}

export function validateCareWebhookUrl(rawUrl: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { valid: true, normalized: "" };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return { valid: false, normalized: "", error: "Webhook URL must use HTTPS." };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "0.0.0.0" ||
      host.startsWith("169.254.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return {
        valid: false,
        normalized: "",
        error: "Private or local network webhook hosts are not permitted.",
      };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, normalized: "", error: "Invalid Webhook URL format." };
  }
}

async function dispatchCaregiverWebhook(alert: CaregiverAlert): Promise<{
  sent: boolean;
  error?: string;
}> {
  const vault = readVaultFromDisk();
  const webhookUrl = vault.profile.caregiverWebhookUrl?.trim();
  if (!webhookUrl) return { sent: false, error: "ยังไม่ได้ตั้งค่า Webhook URL" };
  const check = validateCareWebhookUrl(webhookUrl);
  if (!check.valid || !check.normalized) {
    return { sent: false, error: check.error || "Webhook URL ไม่ถูกต้อง" };
  }

  try {
    const response = await fetch(check.normalized, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: "nolan_care_alert",
        alertId: alert.id,
        patientLabel: getPatientLabel(vault.profile),
        caregiverName: vault.profile.caregiverName || "ผู้ดูแล",
        severity: alert.severity,
        category: alert.category,
        source: alert.source,
        summary: alert.summary,
        excerpt: alert.excerpt,
        timestamp: new Date(alert.timestamp).toISOString(),
      }),
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) {
      return { sent: false, error: `ปลายทางตอบกลับรหัส ${response.status}` };
    }
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : "ส่งข้อมูลไปยัง Webhook ไม่สำเร็จ",
    };
  }
}

export async function sendTestCaregiverWebhook(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const vault = readVaultFromDisk();
  const res = await dispatchCaregiverWebhook({
    id: `test-${Date.now()}`,
    timestamp: Date.now(),
    source: "web",
    severity: "medium",
    category: "home_safety",
    summary: `ทดสอบระบบแจ้งเตือนอุ่นใจ Care สำหรับ ${getPatientLabel(vault.profile)}`,
    excerpt: "นี่คือสัญญาณทดสอบการเชื่อมต่อ Webhook (Make.com / มือถือผู้ดูแล)",
    acknowledged: true,
  });
  return { ok: res.sent, ...(res.error ? { error: res.error } : {}) };
}

export function getPatientLabel(profile: PatientProfile): string {
  const title = (profile.honorific || "").trim();
  const name = (profile.nickname || profile.fullName || "").trim();
  if (title && name) return `${title} ${name}`;
  if (name) return name;
  if (title) return title;
  return "คุณผู้ใช้งาน";
}

export function getCarePublicSummary(): CarePublicSummary {
  const vault = readVaultFromDisk();
  const authStatus = getCareAuthStatus();
  const today = getTodayIsoBangkok();
  const activeRoutines = vault.routines.filter((r) => r.enabled);
  const doneToday = activeRoutines.filter((r) => r.lastCompletedDate === today).length;
  const activeAlertsCount = vault.alerts.filter((a) => !a.acknowledged).length;

  return {
    careMode: vault.profile.careMode,
    patientLabel: getPatientLabel(vault.profile),
    activeAlertsCount,
    esp32OnlineCount: activeEsp32Connections.size,
    esp32ConversationActive: hybridConversationActive,
    routinesTotal: activeRoutines.length,
    routinesDoneToday: doneToday,
    passcodeConfigured: authStatus.passcodeConfigured,
    passcodeSource: authStatus.source,
  };
}

export function getCareVaultSnapshot(): CareVaultSnapshot {
  const vault = readVaultFromDisk();
  return {
    profile: { ...vault.profile },
    routines: vault.routines.map((r) => ({ ...r })),
    sessions: vault.sessions
      .slice()
      .sort((a, b) => b.startedAt - a.startedAt)
      .map((s) => ({ ...s, messages: [...s.messages] })),
    alerts: vault.alerts
      .slice()
      .sort((a, b) => b.timestamp - a.timestamp)
      .map((a) => ({ ...a })),
    esp32Devices: vault.esp32Devices.map((d) => ({
      id: d.id,
      name: d.name,
      boardModel: d.boardModel === "esp32-c6" ? "esp32-c6" : "esp32-s3",
      tokenPrefix: d.tokenPrefix,
      rawToken: d.rawToken,
      createdAt: d.createdAt,
      lastSeenAt: d.lastSeenAt,
      active: d.active,
      connected: activeEsp32Connections.has(d.id),
    })),
    dailySummaries: buildDailySummariesView(vault),
    workingMemoryRecords: vault.workingMemoryRecords
      .slice()
      .sort((a, b) => b.timestamp - a.timestamp)
      .map((r) => ({ ...r })),
    turnMetrics: vault.turnMetrics
      .slice()
      .sort((a, b) => b.timestamp - a.timestamp)
      .map((m) => ({ ...m })),
    complianceSuites: vault.complianceSuites
      .slice()
      .sort((a, b) => b.runAt - a.runAt)
      .map((s) => ({ ...s, trials: [...s.trials] })),
    fieldSurveys: vault.fieldSurveys
      .slice()
      .sort((a, b) => b.timestamp - a.timestamp)
      .map((f) => ({ ...f, preferredActivities: [...f.preferredActivities] })),
    factCheckHistory: vault.factCheckHistory
      .slice()
      .sort((a, b) => b.timestamp - a.timestamp)
      .map((fc) => ({
        ...fc,
        sourcesChecked: [...fc.sourcesChecked],
        sourceLinks: fc.sourceLinks.map((s) => ({ ...s })),
      })),
    quantitativeProtocolRuns: vault.quantitativeProtocolRuns
      .slice()
      .sort((a, b) => b.runAt - a.runAt)
      .map((run) => ({
        ...run,
        summaryStats: {
          voiceTurnaroundMs: { ...run.summaryStats.voiceTurnaroundMs },
          speechRecognitionAccuracyPct: { ...run.summaryStats.speechRecognitionAccuracyPct },
          echoSelfTriggerCount: { ...run.summaryStats.echoSelfTriggerCount },
          sosDispatchLatencyMs: { ...run.summaryStats.sosDispatchLatencyMs },
          aesGcmWriteLatencyMs: { ...run.summaryStats.aesGcmWriteLatencyMs },
        },
        trials: run.trials.map((t) => ({ ...t })),
      })),
    lapelAsrTrials: vault.lapelAsrTrials
      .slice()
      .sort((a, b) => b.timestamp - a.timestamp)
      .map((t) => ({ ...t })),
    liveProtocol35Telemetry: getLiveProtocol35Telemetry(),
    realSessionAudits: buildRealSessionAuditsView(vault),
  };
}

export function getCareMode(): AssistantCareMode {
  return "alzheimer_care";
}

export function updatePatientProfile(patch: Partial<PatientProfile>): PatientProfile {
  const vault = readVaultFromDisk();
  const nextWebhook =
    typeof patch.caregiverWebhookUrl === "string"
      ? validateCareWebhookUrl(patch.caregiverWebhookUrl)
      : { valid: true, normalized: vault.profile.caregiverWebhookUrl };

  if (!nextWebhook.valid) {
    throw new Error(nextWebhook.error || "Invalid webhook URL.");
  }

  const nextProfile: PatientProfile = {
    ...vault.profile,
    honorific:
      typeof patch.honorific === "string"
        ? patch.honorific.trim().slice(0, 40)
        : vault.profile.honorific,
    fullName:
      typeof patch.fullName === "string"
        ? patch.fullName.trim().slice(0, 120)
        : vault.profile.fullName,
    nickname:
      typeof patch.nickname === "string"
        ? patch.nickname.trim().slice(0, 60)
        : vault.profile.nickname,
    age:
      patch.age === null
        ? null
        : typeof patch.age === "number" && Number.isFinite(patch.age)
          ? Math.max(1, Math.min(130, Math.round(patch.age)))
          : vault.profile.age,
    careMode: "alzheimer_care",
    homeLocationCue:
      typeof patch.homeLocationCue === "string"
        ? patch.homeLocationCue.trim().slice(0, 180)
        : vault.profile.homeLocationCue,
    cognitiveNotes:
      typeof patch.cognitiveNotes === "string"
        ? patch.cognitiveNotes.trim().slice(0, 600)
        : vault.profile.cognitiveNotes,
    caregiverName:
      typeof patch.caregiverName === "string"
        ? patch.caregiverName.trim().slice(0, 100)
        : vault.profile.caregiverName,
    caregiverRelation:
      typeof patch.caregiverRelation === "string"
        ? patch.caregiverRelation.trim().slice(0, 80)
        : vault.profile.caregiverRelation,
    caregiverWebhookUrl: nextWebhook.normalized,
    favoriteSongs:
      typeof patch.favoriteSongs === "string"
        ? patch.favoriteSongs.trim().slice(0, 400)
        : vault.profile.favoriteSongs,
    favoriteFoods:
      typeof patch.favoriteFoods === "string"
        ? patch.favoriteFoods.trim().slice(0, 400)
        : vault.profile.favoriteFoods,
    pastOccupationOrHobbies:
      typeof patch.pastOccupationOrHobbies === "string"
        ? patch.pastOccupationOrHobbies.trim().slice(0, 400)
        : vault.profile.pastOccupationOrHobbies,
    plantsOrGarden:
      typeof patch.plantsOrGarden === "string"
        ? patch.plantsOrGarden.trim().slice(0, 300)
        : vault.profile.plantsOrGarden,
    pets:
      typeof patch.pets === "string"
        ? patch.pets.trim().slice(0, 300)
        : vault.profile.pets,
    bedtime:
      typeof patch.bedtime === "string"
        ? patch.bedtime.trim().slice(0, 40)
        : vault.profile.bedtime,
    weatherCity:
      typeof patch.weatherCity === "string"
        ? patch.weatherCity.trim().slice(0, 80)
        : vault.profile.weatherCity,
    customFavoriteTopics:
      typeof patch.customFavoriteTopics === "string"
        ? patch.customFavoriteTopics.trim().slice(0, 2000)
        : vault.profile.customFavoriteTopics,
    proudLifeAchievements:
      typeof patch.proudLifeAchievements === "string"
        ? patch.proudLifeAchievements.trim().slice(0, 800)
        : vault.profile.proudLifeAchievements,
    generalKnowledgeNotes:
      typeof patch.generalKnowledgeNotes === "string"
        ? patch.generalKnowledgeNotes.trim().slice(0, 4000)
        : vault.profile.generalKnowledgeNotes,
    workingMemoryTargetWords:
      typeof patch.workingMemoryTargetWords === "number" &&
      Number.isFinite(patch.workingMemoryTargetWords)
        ? Math.max(2, Math.min(5, Math.round(patch.workingMemoryTargetWords)))
        : vault.profile.workingMemoryTargetWords || 3,
    happyMemories:
      typeof patch.happyMemories === "string"
        ? patch.happyMemories.trim().slice(0, 500)
        : vault.profile.happyMemories,
    deceasedLovedOnes: Array.isArray(patch.deceasedLovedOnes)
      ? patch.deceasedLovedOnes
          .map((s) => String(s).trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 30)
      : vault.profile.deceasedLovedOnes,
    sensitiveTopicsToAvoid: Array.isArray(patch.sensitiveTopicsToAvoid)
      ? patch.sensitiveTopicsToAvoid
          .map((s) => String(s).trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 30)
      : vault.profile.sensitiveTopicsToAvoid,
    updatedAt: new Date().toISOString(),
  };

  vault.profile = nextProfile;
  writeVaultToDisk(vault);
  return { ...nextProfile };
}

export function createDailyRoutine(input: {
  time: string;
  title: string;
  category: DailyRoutineItem["category"];
  details?: string;
}): DailyRoutineItem {
  const vault = readVaultFromDisk();
  const title = input.title.trim().slice(0, 120);
  if (!title) throw new Error("Routine title is required.");
  const timeMatch = /^\d{2}:\d{2}$/.test(input.time.trim()) ? input.time.trim() : "08:00";
  const validCats = new Set(["medication", "meal", "hydration", "safety", "activity"]);
  const item: DailyRoutineItem = {
    id: `rt-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
    time: timeMatch,
    title,
    category: validCats.has(input.category) ? input.category : "activity",
    details: (input.details || "").trim().slice(0, 300),
    enabled: true,
  };
  vault.routines.push(item);
  vault.routines.sort((a, b) => a.time.localeCompare(b.time));
  writeVaultToDisk(vault);
  return { ...item };
}

export function updateDailyRoutine(
  id: string,
  patch: Partial<DailyRoutineItem>
): DailyRoutineItem | null {
  const vault = readVaultFromDisk();
  const idx = vault.routines.findIndex((r) => r.id === id);
  if (idx < 0) return null;
  const current = vault.routines[idx];
  const updated: DailyRoutineItem = {
    ...current,
    ...(typeof patch.time === "string" && /^\d{2}:\d{2}$/.test(patch.time.trim())
      ? { time: patch.time.trim() }
      : {}),
    ...(typeof patch.title === "string" && patch.title.trim()
      ? { title: patch.title.trim().slice(0, 120) }
      : {}),
    ...(typeof patch.details === "string"
      ? { details: patch.details.trim().slice(0, 300) }
      : {}),
    ...(typeof patch.enabled === "boolean" ? { enabled: patch.enabled } : {}),
    ...(patch.category &&
    ["medication", "meal", "hydration", "safety", "activity"].includes(patch.category)
      ? { category: patch.category }
      : {}),
  };
  vault.routines[idx] = updated;
  vault.routines.sort((a, b) => a.time.localeCompare(b.time));
  writeVaultToDisk(vault);
  return { ...updated };
}

export function deleteDailyRoutine(id: string): boolean {
  const vault = readVaultFromDisk();
  const before = vault.routines.length;
  vault.routines = vault.routines.filter((r) => r.id !== id);
  if (vault.routines.length === before) return false;
  writeVaultToDisk(vault);
  return true;
}

export function markRoutineCheckIn(idOrTitle: string, completed = true): {
  success: boolean;
  routine?: DailyRoutineItem;
  message: string;
} {
  const vault = readVaultFromDisk();
  const needle = idOrTitle.trim().toLowerCase();
  const target =
    vault.routines.find((r) => r.id === idOrTitle) ||
    vault.routines.find((r) => r.title.toLowerCase().includes(needle)) ||
    vault.routines.find((r) => needle.includes(r.title.toLowerCase()));

  if (!target) {
    return {
      success: false,
      message: "ไม่พบรายการกิจวัตรที่ตรงกันในตารางวันนี้",
    };
  }

  const today = getTodayIsoBangkok();
  if (completed) {
    target.lastCompletedDate = today;
    target.lastCompletedAt = new Date().toISOString();
  } else {
    target.lastCompletedDate = undefined;
    target.lastCompletedAt = undefined;
  }
  syncDailySummaryInMemory(vault, today);
  writeVaultToDisk(vault);
  return {
    success: true,
    routine: { ...target },
    message: completed
      ? `บันทึกว่า "${target.title}" เสร็จเรียบร้อยแล้วครับ`
      : `ยกเลิกการทำเครื่องหมาย "${target.title}" แล้วครับ`,
  };
}

export function startCareChatSession(params: {
  source: "web" | "esp32";
  language: SpokenLanguage;
}): string {
  const vault = readVaultFromDisk();
  const sessionId = `cs-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const entry: CareChatSession = {
    id: sessionId,
    startedAt: Date.now(),
    source: params.source,
    mode: vault.profile.careMode,
    language: params.language,
    messages: [],
    alertCount: 0,
  };
  vault.sessions.push(entry);
  if (vault.sessions.length > 150) {
    vault.sessions = vault.sessions.slice(-150);
  }
  writeVaultToDisk(vault);
  return sessionId;
}

export function appendCareChatMessage(params: {
  sessionId: string;
  role: "user" | "assistant";
  text: string;
}): { message: CareChatMessage; autoAlert?: CaregiverAlert | null } {
  const cleanRaw = params.text.trim();
  const { sanitized, redactedCount } = redactSensitiveText(cleanRaw);
  const vault = readVaultFromDisk();
  let session = vault.sessions.find((s) => s.id === params.sessionId);
  if (!session) {
    session = {
      id: params.sessionId,
      startedAt: Date.now(),
      source: "web",
      mode: vault.profile.careMode,
      language: "th",
      messages: [],
      alertCount: 0,
    };
    vault.sessions.push(session);
  }

  const msg: CareChatMessage = {
    id: `msg-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
    role: params.role,
    text: sanitized,
    timestamp: Date.now(),
    ...(redactedCount > 0 ? { redactedCount } : {}),
  };

  session.messages.push(msg);
  if (session.messages.length > 200) {
    session.messages = session.messages.slice(-200);
  }
  session.endedAt = Date.now();

  let autoAlert: CaregiverAlert | null = null;
  if (params.role === "user") {
    const signal = detectCareRiskSignals(cleanRaw);
    if (signal) {
      autoAlert = {
        id: `alt-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
        timestamp: Date.now(),
        source: session.source,
        severity: signal.severity,
        category: signal.category,
        summary: signal.summary,
        excerpt: sanitized.slice(0, 200),
        acknowledged: false,
      };
      vault.alerts.push(autoAlert);
      session.alertCount += 1;
      if (vault.alerts.length > 200) {
        vault.alerts = vault.alerts.slice(-200);
      }
    }
  }

  const msgDate = getDateIsoBangkok(msg.timestamp);
  syncDailySummaryInMemory(vault, msgDate);
  writeVaultToDisk(vault);
  if (autoAlert) {
    void dispatchCaregiverWebhook(autoAlert);
  }
  return { message: msg, autoAlert };
}

export function closeCareChatSession(sessionId: string): void {
  const vault = readVaultFromDisk();
  const session = vault.sessions.find((s) => s.id === sessionId);
  if (!session) return;
  if (session.messages.length === 0) {
    vault.sessions = vault.sessions.filter((s) => s.id !== sessionId);
  } else {
    session.endedAt = Date.now();
    syncDailySummaryInMemory(vault, getDateIsoBangkok(session.messages[0]?.timestamp || session.startedAt));
  }
  writeVaultToDisk(vault);
}

export function deleteCareChatSession(sessionId: string): boolean {
  const vault = readVaultFromDisk();
  const target = vault.sessions.find((s) => s.id === sessionId);
  if (!target) return false;
  const targetDate = getDateIsoBangkok(target.messages[0]?.timestamp || target.startedAt);
  vault.sessions = vault.sessions.filter((s) => s.id !== sessionId);
  syncDailySummaryInMemory(vault, targetDate);
  writeVaultToDisk(vault);
  return true;
}

export interface DailyConversationInput {
  date: string;
  thaiDateLabel: string;
  patientDisplayName: string;
  sessionCount: number;
  messageCount: number;
  alertCount: number;
  sources: Array<"web" | "esp32">;
  lastMessageTimestamp: number;
  transcriptText: string;
  userSnippets: string[];
  assistantSnippets: string[];
  dayAlerts: CaregiverAlert[];
  dayFactChecks: FactCheckRecord[];
  dayMemoryRecords: WorkingMemoryRecord[];
  dayRoutinesDoneCount: number;
  dayRoutinesTotalCount: number;
}

export function buildFallbackDailySummaryFromInput(
  input: DailyConversationInput
): DailyConversationSummary {
  const topics: string[] = [];
  const combinedSourceText =
    input.userSnippets.length > 0
      ? [...input.userSnippets, ...input.assistantSnippets].join(" ")
      : input.assistantSnippets.join(" ");
  const allUserText = input.userSnippets.join(" ");

  if (/(ยา|ทานยา|เม็ด|กินยา|medicine|pill)/i.test(combinedSourceText)) topics.push("ทานยาและดูแลสุขภาพ");
  if (/(ข้าว|อาหาร|กินข้าว|หิว|น้ำ|ดื่มน้ำ|meal|water|eat|food)/i.test(combinedSourceText)) topics.push("มื้ออาหารและการดื่มน้ำ");
  if (/(วัน|กี่โมง|เวลา|อากาศ|ฝน|แดด|ที่ไหน|วันนี้|time|day|weather|where)/i.test(combinedSourceText)) topics.push("ถามวันเวลาและสภาพอากาศ");
  if (/(เพลง|ความทรงจำ|อดีต|หลาน|ครอบครัว|ลูก|ต้นไม้|สัตว์เลี้ยง|เก่า|song|memory|family|happy|garden|pet)/i.test(combinedSourceText)) topics.push("พูดคุยความทรงจำและสิ่งที่ชอบ");
  if (/(แก๊ส|ประตู|ไฟ|ล็อก|นอน|ค่ำ|safety|door|gas|lock|bedtime)/i.test(combinedSourceText)) topics.push("ความปลอดภัยและการพักผ่อน");
  if (input.dayFactChecks.length > 0) topics.push(`ตรวจข่าวจริง/ปลอม (${input.dayFactChecks.length})`);
  if (input.dayMemoryRecords.length > 0) topics.push(`ฝึกความจำระยะสั้น (${input.dayMemoryRecords.length})`);
  if (input.dayRoutinesDoneCount > 0) topics.push(`เช็กอินกิจวัตร (${input.dayRoutinesDoneCount}/${input.dayRoutinesTotalCount})`);
  if (input.dayAlerts.length > 0) topics.push("มีเหตุการณ์แจ้งเตือนผู้ดูแล");
  if (topics.length === 0) topics.push("บันทึกการดูแลประจำวัน");

  const primarySnippets =
    input.userSnippets.length > 0 ? input.userSnippets : input.assistantSnippets;
  const sampleParts = primarySnippets
    .slice(0, 3)
    .map((s) => (s.length > 60 ? `${s.slice(0, 60)}…` : s));

  const activityBits: string[] = [];
  if (input.sessionCount > 0) {
    activityBits.push(`สนทนากับน้องอุ่นใจ ${input.sessionCount} ครั้ง (${input.messageCount} ข้อความ)`);
  }
  if (input.dayRoutinesDoneCount > 0) {
    activityBits.push(`เช็กอินกิจวัตร ${input.dayRoutinesDoneCount}/${input.dayRoutinesTotalCount} รายการ`);
  }
  if (input.dayFactChecks.length > 0) {
    activityBits.push(`ตรวจข่าว/ข้อความ ${input.dayFactChecks.length} รายการ`);
  }
  if (input.dayMemoryRecords.length > 0) {
    activityBits.push(`ทดสอบความจำ ${input.dayMemoryRecords.length} รอบ`);
  }
  if (input.dayAlerts.length > 0) {
    activityBits.push(`มีแจ้งเตือนผู้ดูแล ${input.dayAlerts.length} รายการ`);
  }

  const baseActivity = activityBits.length > 0 ? activityBits.join(" · ") : "มีบันทึกกิจกรรมประจำวัน";
  const summaryText =
    sampleParts.length > 0
      ? `วันนี้ ${input.patientDisplayName} ${baseActivity} หัวข้อหลัก: ${topics.join(", ")} เช่น “${sampleParts.join("”, “")}”`
      : `วันนี้ ${input.patientDisplayName} ${baseActivity} (${topics.join(", ")})`;

  let moodScore = 4;
  let moodLabel = "สบายใจ";
  let moodOrWellbeing = "สนทนาและทำกิจวัตรปกติ อารมณ์โดยรวมสงบสบายใจ";

  const hasCritical = input.dayAlerts.some((a) => a.severity === "critical");
  if (hasCritical) {
    moodScore = 1;
    moodLabel = "กังวล/ต้องดูแลใกล้ชิด";
    moodOrWellbeing = `พบสัญญาณเร่งด่วน ${input.dayAlerts.length} รายการ (กรุณาตรวจสอบการแจ้งเตือน)`;
  } else if (
    input.dayAlerts.length > 0 ||
    /(สับสน|หลง|ไม่รู้|กลัว|เหงา|เศร้า|ปวด|เวียน|confused|lost|sad|pain|scared|lonely)/i.test(allUserText || combinedSourceText)
  ) {
    moodScore = 2;
    moodLabel = "สับสน/ไม่สบายใจ";
    moodOrWellbeing =
      input.dayAlerts.length > 0
        ? `พบสัญญาณเฝ้าระวัง ${input.dayAlerts.length} รายการ`
        : "มีความสับสนหรือไม่สบายใจเล็กน้อยระหว่างสนทนา";
  } else if (
    /(ดีใจ|มีความสุข|สนุก|หัวเราะ|สบายดี|คิดถึง|ชอบ|ขอบคุณ|happy|good|great|love|thank|smile)/i.test(allUserText || combinedSourceText)
  ) {
    moodScore = 5;
    moodLabel = "ร่าเริงแจ่มใส";
    moodOrWellbeing = "อารมณ์แจ่มใส พูดคุยด้วยความสบายใจและเป็นกันเอง";
  }

  return {
    date: input.date,
    thaiDateLabel: input.thaiDateLabel,
    sessionCount: input.sessionCount,
    messageCount: input.messageCount,
    alertCount: input.alertCount,
    sources: input.sources,
    topics,
    summaryText,
    moodOrWellbeing,
    moodScore,
    moodLabel,
    lastMessageTimestamp: input.lastMessageTimestamp,
    generatedAt: Date.now(),
    generatedBy: "auto",
    needsRefresh: true,
  };
}

function collectDailyInputsFromVault(
  vault: InternalCareVault,
  onlyDate?: string
): DailyConversationInput[] {
  const activeDates = new Set<string>();
  const sessionsByDate = new Map<string, CareChatSession[]>();

  for (const sess of vault.sessions) {
    if (!sess.messages || sess.messages.length === 0) continue;
    const dateIso = getDateIsoBangkok(sess.messages[0]?.timestamp || sess.startedAt);
    if (onlyDate && dateIso !== onlyDate) continue;
    activeDates.add(dateIso);
    const list = sessionsByDate.get(dateIso) || [];
    list.push(sess);
    sessionsByDate.set(dateIso, list);
  }

  for (const a of vault.alerts) {
    const d = getDateIsoBangkok(a.timestamp);
    if (!onlyDate || d === onlyDate) activeDates.add(d);
  }
  for (const fc of vault.factCheckHistory) {
    const d = fc.date || getDateIsoBangkok(fc.timestamp);
    if (!onlyDate || d === onlyDate) activeDates.add(d);
  }
  for (const wm of vault.workingMemoryRecords) {
    const d = wm.date || getDateIsoBangkok(wm.timestamp);
    if (!onlyDate || d === onlyDate) activeDates.add(d);
  }
  const todayIso = getTodayIsoBangkok();
  const activeRoutines = vault.routines.filter((r) => r.enabled);
  const doneTodayCount = activeRoutines.filter((r) => r.lastCompletedDate === todayIso).length;
  if (doneTodayCount > 0 && (!onlyDate || onlyDate === todayIso)) {
    activeDates.add(todayIso);
  }

  const patientDisplayName = getPatientLabel(vault.profile);
  const results: DailyConversationInput[] = [];

  for (const dateIso of activeDates) {
    const sortedSessions = (sessionsByDate.get(dateIso) || [])
      .slice()
      .sort((a, b) => a.startedAt - b.startedAt);
    const sourcesSet = new Set<"web" | "esp32">();
    let messageCount = 0;
    let alertCount = 0;
    let lastEventTimestamp = 0;
    const userSnippets: string[] = [];
    const assistantSnippets: string[] = [];
    const lines: string[] = [];

    for (const s of sortedSessions) {
      sourcesSet.add(s.source);
      alertCount += s.alertCount || 0;
      for (const m of s.messages) {
        messageCount += 1;
        if (m.timestamp > lastEventTimestamp) lastEventTimestamp = m.timestamp;
        const hhmm = new Intl.DateTimeFormat("th-TH", {
          timeZone: "Asia/Bangkok",
          hour: "2-digit",
          minute: "2-digit",
        }).format(new Date(m.timestamp));
        const speaker = m.role === "user" ? patientDisplayName : "น้องอุ่นใจ";
        const { sanitized } = redactSensitiveText(m.text);
        lines.push(`[${hhmm} · ${s.source.toUpperCase()}] ${speaker}: ${sanitized}`);
        if (m.role === "user" && sanitized) {
          userSnippets.push(sanitized);
        } else if (m.role === "assistant" && sanitized) {
          assistantSnippets.push(sanitized);
        }
      }
    }

    const dayAlerts = vault.alerts.filter((a) => getDateIsoBangkok(a.timestamp) === dateIso);
    const dayFactChecks = vault.factCheckHistory.filter(
      (fc) => (fc.date || getDateIsoBangkok(fc.timestamp)) === dateIso
    );
    const dayMemoryRecords = vault.workingMemoryRecords.filter(
      (wm) => (wm.date || getDateIsoBangkok(wm.timestamp)) === dateIso
    );

    for (const a of dayAlerts) {
      sourcesSet.add(a.source);
      if (a.timestamp > lastEventTimestamp) lastEventTimestamp = a.timestamp;
      lines.push(`[ALERT · ${a.severity.toUpperCase()}] ${a.summary}${a.excerpt ? `: "${a.excerpt}"` : ""}`);
    }
    for (const fc of dayFactChecks) {
      if (fc.channel === "esp32") sourcesSet.add("esp32");
      else sourcesSet.add("web");
      if (fc.timestamp > lastEventTimestamp) lastEventTimestamp = fc.timestamp;
      lines.push(`[FACT-CHECK · ${fc.verdictLabelTh}] "${fc.claim}" -> ${fc.simpleSummaryForElder}`);
    }
    for (const wm of dayMemoryRecords) {
      if (wm.source === "esp32") sourcesSet.add("esp32");
      else if (wm.source === "web") sourcesSet.add("web");
      if (wm.timestamp > lastEventTimestamp) lastEventTimestamp = wm.timestamp;
      lines.push(
        `[MEMORY · ${wm.phase}] Words: ${wm.wordRecallScore ?? "-"}/${wm.wordTotal}, Digit F:${wm.digitSpanForward ?? "-"}/B:${wm.digitSpanBackward ?? "-"}`
      );
    }

    const routinesDoneForDay = dateIso === todayIso ? doneTodayCount : 0;
    if (routinesDoneForDay > 0) {
      const doneTitles = activeRoutines
        .filter((r) => r.lastCompletedDate === todayIso)
        .map((r) => `${r.time} ${r.title}`)
        .join(", ");
      lines.push(`[ROUTINES COMPLETED TODAY (${routinesDoneForDay}/${activeRoutines.length})] ${doneTitles}`);
      for (const r of activeRoutines) {
        if (r.lastCompletedDate === todayIso && r.lastCompletedAt) {
          const ts = Date.parse(r.lastCompletedAt);
          if (Number.isFinite(ts) && ts > lastEventTimestamp) lastEventTimestamp = ts;
        }
      }
    }

    if (lastEventTimestamp === 0) {
      lastEventTimestamp = Date.now();
    }

    results.push({
      date: dateIso,
      thaiDateLabel: getThaiDateLabelFromIso(dateIso),
      patientDisplayName,
      sessionCount: sortedSessions.length,
      messageCount,
      alertCount: Math.max(alertCount, dayAlerts.length),
      sources: Array.from(sourcesSet),
      lastMessageTimestamp: lastEventTimestamp,
      transcriptText: lines.slice(-140).join("\n"),
      userSnippets,
      assistantSnippets,
      dayAlerts,
      dayFactChecks,
      dayMemoryRecords,
      dayRoutinesDoneCount: routinesDoneForDay,
      dayRoutinesTotalCount: activeRoutines.length,
    });
  }

  return results.sort((a, b) => b.date.localeCompare(a.date));
}

function syncDailySummaryInMemory(vault: InternalCareVault, dateIso: string): void {
  const inputs = collectDailyInputsFromVault(vault, dateIso);
  const input = inputs[0];
  if (!input) {
    vault.dailySummaries = vault.dailySummaries.filter((d) => d.date !== dateIso);
    return;
  }
  const existing = vault.dailySummaries.find((d) => d.date === dateIso);
  const fallback = buildFallbackDailySummaryFromInput(input);
  let nextEntry: DailyConversationSummary;
  if (existing && existing.generatedBy === "ai") {
    nextEntry = {
      ...existing,
      thaiDateLabel: input.thaiDateLabel,
      sessionCount: input.sessionCount,
      messageCount: input.messageCount,
      alertCount: input.alertCount,
      sources: input.sources,
      lastMessageTimestamp: input.lastMessageTimestamp,
      needsRefresh: input.lastMessageTimestamp > existing.lastMessageTimestamp,
    };
  } else {
    nextEntry = fallback;
  }
  const others = vault.dailySummaries.filter((d) => d.date !== dateIso);
  others.push(nextEntry);
  others.sort((a, b) => b.date.localeCompare(a.date));
  vault.dailySummaries = others.slice(0, 90);
}

function buildDailySummariesView(vault: InternalCareVault): DailyConversationSummary[] {
  const inputs = collectDailyInputsFromVault(vault);
  const storedByDate = new Map(vault.dailySummaries.map((d) => [d.date, d]));

  return inputs.map((input) => {
    const stored = storedByDate.get(input.date);
    if (stored && stored.generatedBy === "ai") {
      const stale = input.lastMessageTimestamp > stored.lastMessageTimestamp;
      return {
        ...stored,
        moodScore:
          typeof stored.moodScore === "number" && Number.isFinite(stored.moodScore)
            ? Math.max(1, Math.min(5, Math.round(stored.moodScore)))
            : 3,
        moodLabel: stored.moodLabel || "ปกติ",
        thaiDateLabel: input.thaiDateLabel,
        sessionCount: input.sessionCount,
        messageCount: input.messageCount,
        alertCount: input.alertCount,
        sources: input.sources,
        lastMessageTimestamp: input.lastMessageTimestamp,
        needsRefresh: stale,
      };
    }
    return buildFallbackDailySummaryFromInput(input);
  });
}

export function getDailyConversationInputs(onlyDate?: string): DailyConversationInput[] {
  const vault = readVaultFromDisk();
  return collectDailyInputsFromVault(vault, onlyDate);
}

export function getStaleDailySummaryDates(maxDates = 5): string[] {
  const vault = readVaultFromDisk();
  return buildDailySummariesView(vault)
    .filter((d) => d.generatedBy !== "ai" || d.needsRefresh)
    .slice(0, maxDates)
    .map((d) => d.date);
}

export function saveDailySummary(summary: DailyConversationSummary): DailyConversationSummary {
  const vault = readVaultFromDisk();
  const next = vault.dailySummaries.filter((d) => d.date !== summary.date);
  next.push({ ...summary, needsRefresh: false });
  next.sort((a, b) => b.date.localeCompare(a.date));
  vault.dailySummaries = next.slice(0, 90);
  writeVaultToDisk(vault);
  return { ...summary, needsRefresh: false };
}

export function createCaregiverAlert(params: {
  source: "web" | "esp32";
  severity: CareAlertSeverity;
  category: CareAlertCategory;
  summary: string;
  excerpt?: string;
  sessionId?: string;
}): CaregiverAlert {
  const vault = readVaultFromDisk();
  const { sanitized } = redactSensitiveText(params.excerpt || params.summary);
  const ts = Date.now();
  const alert: CaregiverAlert = {
    id: `alt-${ts}-${crypto.randomBytes(3).toString("hex")}`,
    timestamp: ts,
    source: params.source,
    severity: params.severity,
    category: params.category,
    summary: params.summary.trim().slice(0, 220),
    excerpt: sanitized.slice(0, 220),
    acknowledged: false,
  };
  vault.alerts.push(alert);
  if (vault.alerts.length > 200) {
    vault.alerts = vault.alerts.slice(-200);
  }
  if (params.sessionId) {
    const sess = vault.sessions.find((s) => s.id === params.sessionId);
    if (sess) sess.alertCount += 1;
  }
  syncDailySummaryInMemory(vault, getDateIsoBangkok(ts));
  writeVaultToDisk(vault);
  void dispatchCaregiverWebhook(alert);
  return alert;
}

export function acknowledgeCaregiverAlert(id: string): CaregiverAlert | null {
  const vault = readVaultFromDisk();
  const alert = vault.alerts.find((a) => a.id === id);
  if (!alert) return null;
  alert.acknowledged = true;
  alert.acknowledgedAt = Date.now();
  writeVaultToDisk(vault);
  return { ...alert };
}

export function deleteCaregiverAlert(id: string): boolean {
  const vault = readVaultFromDisk();
  const target = vault.alerts.find((a) => a.id === id);
  if (!target) return false;
  const targetDate = getDateIsoBangkok(target.timestamp);
  vault.alerts = vault.alerts.filter((a) => a.id !== id);
  syncDailySummaryInMemory(vault, targetDate);
  writeVaultToDisk(vault);
  return true;
}

export function deleteDayData(dateIso: string): {
  deleted: boolean;
  date: string;
  sessionsDeleted: number;
  alertsDeleted: number;
  factChecksDeleted: number;
  memoryRecordsDeleted: number;
  metricsDeleted: number;
} {
  const cleanDate = dateIso.trim();
  const vault = readVaultFromDisk();
  const sessionsBefore = vault.sessions.length;
  const alertsBefore = vault.alerts.length;
  const fcBefore = vault.factCheckHistory.length;
  const wmBefore = vault.workingMemoryRecords.length;
  const tmBefore = vault.turnMetrics.length;
  const dsBefore = vault.dailySummaries.length;

  vault.sessions = vault.sessions.filter(
    (s) => getDateIsoBangkok(s.messages[0]?.timestamp || s.startedAt) !== cleanDate
  );
  vault.alerts = vault.alerts.filter((a) => getDateIsoBangkok(a.timestamp) !== cleanDate);
  vault.factCheckHistory = vault.factCheckHistory.filter(
    (fc) => (fc.date || getDateIsoBangkok(fc.timestamp)) !== cleanDate
  );
  vault.workingMemoryRecords = vault.workingMemoryRecords.filter(
    (wm) => (wm.date || getDateIsoBangkok(wm.timestamp)) !== cleanDate
  );
  vault.turnMetrics = vault.turnMetrics.filter(
    (tm) => (tm.date || getDateIsoBangkok(tm.timestamp)) !== cleanDate
  );
  vault.dailySummaries = vault.dailySummaries.filter((d) => d.date !== cleanDate);

  let routineResetCount = 0;
  for (const r of vault.routines) {
    if (r.lastCompletedDate === cleanDate) {
      r.lastCompletedDate = undefined;
      r.lastCompletedAt = undefined;
      routineResetCount += 1;
    }
  }

  const sessionsDeleted = sessionsBefore - vault.sessions.length;
  const alertsDeleted = alertsBefore - vault.alerts.length;
  const factChecksDeleted = fcBefore - vault.factCheckHistory.length;
  const memoryRecordsDeleted = wmBefore - vault.workingMemoryRecords.length;
  const metricsDeleted = tmBefore - vault.turnMetrics.length;
  const summariesDeleted = dsBefore - vault.dailySummaries.length;

  const deleted =
    sessionsDeleted +
      alertsDeleted +
      factChecksDeleted +
      memoryRecordsDeleted +
      metricsDeleted +
      summariesDeleted +
      routineResetCount >
    0;

  if (deleted) {
    writeVaultToDisk(vault);
  }
  return {
    deleted,
    date: cleanDate,
    sessionsDeleted,
    alertsDeleted,
    factChecksDeleted,
    memoryRecordsDeleted,
    metricsDeleted,
  };
}

export function createEsp32DeviceToken(
  name: string,
  boardModel: Esp32BoardModel = "esp32-s3"
): {
  device: Esp32DeviceEntry;
  rawToken: string;
} {
  const vault = readVaultFromDisk();
  const normalizedBoard: Esp32BoardModel = boardModel === "esp32-c6" ? "esp32-c6" : "esp32-s3";
  const cleanName =
    name.trim().slice(0, 80) ||
    (normalizedBoard === "esp32-c6" ? "ESP32-C6 Room Companion" : "ESP32-S3 Room Companion");
  const rawToken = `nolan_esp32_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const entry: StoredEsp32Device = {
    id: `esp-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
    name: cleanName,
    boardModel: normalizedBoard,
    tokenPrefix: rawToken.slice(0, 18),
    tokenHash,
    rawToken,
    createdAt: new Date().toISOString(),
    active: true,
  };
  vault.esp32Devices.push(entry);
  writeVaultToDisk(vault);
  return {
    device: {
      id: entry.id,
      name: entry.name,
      boardModel: normalizedBoard,
      tokenPrefix: entry.tokenPrefix,
      rawToken: entry.rawToken,
      createdAt: entry.createdAt,
      active: entry.active,
      connected: false,
    },
    rawToken,
  };
}

export function getRecentHomeTranscript(limit = 40): Array<{
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: number;
  isFinal: boolean;
}> {
  const vault = readVaultFromDisk();
  const collected: Array<{
    id: string;
    role: "user" | "assistant";
    text: string;
    timestamp: number;
    isFinal: boolean;
  }> = [];
  const recentSessions = vault.sessions
    .slice()
    .sort((a, b) => a.startedAt - b.startedAt)
    .slice(-8);

  for (const s of recentSessions) {
    for (const m of s.messages) {
      if (!m.text || !m.text.trim()) continue;
      collected.push({
        id: m.id,
        role: m.role,
        text: m.text,
        timestamp: m.timestamp,
        isFinal: true,
      });
    }
  }
  return collected.slice(-limit);
}

export function revokeEsp32DeviceToken(id: string): boolean {
  const vault = readVaultFromDisk();
  const before = vault.esp32Devices.length;
  vault.esp32Devices = vault.esp32Devices.filter((d) => d.id !== id);
  if (vault.esp32Devices.length === before) return false;
  vault.defaultEsp32C6Provisioned = true;
  activeEsp32Connections.delete(id);
  writeVaultToDisk(vault);
  return true;
}

export function verifyEsp32DeviceToken(rawToken: string): Esp32DeviceEntry | null {
  const clean = rawToken.trim();
  if (!clean) return null;
  const candidateHash = crypto.createHash("sha256").update(clean).digest("hex");
  const vault = readVaultFromDisk();
  for (const dev of vault.esp32Devices) {
    if (!dev.active) continue;
    const a = Buffer.from(candidateHash, "hex");
    const b = Buffer.from(dev.tokenHash, "hex");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      dev.lastSeenAt = new Date().toISOString();
      writeVaultToDisk(vault);
      return {
        id: dev.id,
        name: dev.name,
        boardModel: dev.boardModel === "esp32-c6" ? "esp32-c6" : "esp32-s3",
        tokenPrefix: dev.tokenPrefix,
        createdAt: dev.createdAt,
        lastSeenAt: dev.lastSeenAt,
        active: dev.active,
      };
    }
  }
  return null;
}

export function setEsp32ConnectionActive(deviceId: string, connected: boolean): void {
  if (connected) {
    activeEsp32Connections.set(deviceId, Date.now());
  } else {
    activeEsp32Connections.delete(deviceId);
  }
}

export function setHybridConversationActiveState(active: boolean): void {
  hybridConversationActive = active;
}

export function getHybridConversationActiveState(): boolean {
  return hybridConversationActive;
}

export function addWorkingMemoryRecord(input: {
  phase: MemoryTestPhase;
  form?: MemoryTestForm;
  wordRecallScore?: number | null;
  wordTotal?: number;
  learningTrials?: number | null;
  digitSpanForward?: number | null;
  digitSpanBackward?: number | null;
  notes?: string;
  source?: "web" | "esp32" | "manual";
}): WorkingMemoryRecord {
  const vault = readVaultFromDisk();
  const timestamp = Date.now();
  const validPhase: MemoryTestPhase =
    input.phase === "pre_test" || input.phase === "post_test"
      ? input.phase
      : "daily_training";
  const validForm: MemoryTestForm =
    input.form === "form_a" || input.form === "form_b" ? input.form : "custom";

  const wordTotal =
    typeof input.wordTotal === "number" && Number.isFinite(input.wordTotal)
      ? Math.max(2, Math.min(5, Math.round(input.wordTotal)))
      : 5;

  const wordRecallScore =
    typeof input.wordRecallScore === "number" && Number.isFinite(input.wordRecallScore)
      ? Math.max(0, Math.min(wordTotal, Math.round(input.wordRecallScore)))
      : null;

  const learningTrials =
    typeof input.learningTrials === "number" && Number.isFinite(input.learningTrials)
      ? Math.max(1, Math.min(3, Math.round(input.learningTrials)))
      : null;

  const digitSpanForward =
    typeof input.digitSpanForward === "number" && Number.isFinite(input.digitSpanForward)
      ? Math.max(0, Math.min(9, Math.round(input.digitSpanForward)))
      : null;

  const digitSpanBackward =
    typeof input.digitSpanBackward === "number" && Number.isFinite(input.digitSpanBackward)
      ? Math.max(0, Math.min(9, Math.round(input.digitSpanBackward)))
      : null;

  const rec: WorkingMemoryRecord = {
    id: `wm-${timestamp}-${crypto.randomBytes(3).toString("hex")}`,
    timestamp,
    date: getDateIsoBangkok(timestamp),
    phase: validPhase,
    form: validForm,
    wordRecallScore,
    wordTotal,
    learningTrials,
    digitSpanForward,
    digitSpanBackward,
    notes: (input.notes || "").trim().slice(0, 400),
    source: input.source === "esp32" || input.source === "manual" ? input.source : "web",
  };

  vault.workingMemoryRecords.push(rec);
  if (vault.workingMemoryRecords.length > 200) {
    vault.workingMemoryRecords = vault.workingMemoryRecords.slice(-200);
  }

  // Adaptive Difficulty / Scaffolding: adjust daily training word target gently (2-5 words)
  if (wordRecallScore !== null) {
    const curTarget = vault.profile.workingMemoryTargetWords || 3;
    if (wordRecallScore >= wordTotal && curTarget < 5) {
      vault.profile.workingMemoryTargetWords = curTarget + 1;
    } else if (wordRecallScore <= Math.max(1, wordTotal - 2) && curTarget > 2) {
      vault.profile.workingMemoryTargetWords = curTarget - 1;
    }
  }

  syncDailySummaryInMemory(vault, rec.date);
  writeVaultToDisk(vault);
  return { ...rec };
}

export function deleteWorkingMemoryRecord(id: string): boolean {
  const vault = readVaultFromDisk();
  const target = vault.workingMemoryRecords.find((r) => r.id === id);
  if (!target) return false;
  const targetDate = target.date || getDateIsoBangkok(target.timestamp);
  vault.workingMemoryRecords = vault.workingMemoryRecords.filter((r) => r.id !== id);
  syncDailySummaryInMemory(vault, targetDate);
  writeVaultToDisk(vault);
  return true;
}

export function getTimeOfDayContext(timestamp = Date.now()): TimeOfDayContextInfo {
  const d = new Date(timestamp);
  const hourParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);

  const hourBangkok = Number(hourParts.find((p) => p.type === "hour")?.value ?? "12");
  const minuteBangkok = Number(hourParts.find((p) => p.type === "minute")?.value ?? "0");
  const timeString = `${String(hourBangkok).padStart(2, "0")}:${String(minuteBangkok).padStart(2, "0")}`;

  if (hourBangkok >= 5 && hourBangkok < 9) {
    return {
      phase: "dawn_morning",
      hourBangkok,
      minuteBangkok,
      timeString,
      badgeEmoji: "🌅",
      labelTh: "ช่วงเช้าตรู่ (05:00 - 09:00)",
      labelEn: "Early Morning (05:00 - 09:00)",
      greetingTh: "อรุณสวัสดิ์ครับ วันนี้ตื่นมารับแสงแดดสดชื่นหรือยังครับ",
      greetingEn: "Good morning! Are you enjoying the fresh morning breeze today?",
      themeTh: "เริ่มต้นวันใหม่ สังเกตแสงแดด อากาศ มื้อเช้า และยาหลังอาหารเช้า",
      themeEn: "Welcoming the day, morning sunlight, fresh air, breakfast, and morning medication",
      cognitiveGoalTh: "กระตุ้นสมองเบาๆ ด้วยการนึกถึงสิ่งที่ตั้งใจจะทำในวันนี้ หรือสังเกตธรรมชาติรอบตัว ไม่ใช้แบบทดสอบหนัก",
      cognitiveGoalEn: "Gentle mental orientation through daily plans and nature observations without test pressure",
      safetyFocusTh: "ระวังอาการหน้ามืดเวลาลุกจากเตียง ตรวจสอบการทานมื้อเช้าและยาเช้า",
      safetyFocusEn: "Watch for postural dizziness, verify breakfast and morning medication",
      suggestedSparksTh: [
        "อรุณสวัสดิ์ครับ วันนี้ตื่นเช้ามาอากาศเป็นยังไงบ้าง ทานมื้อเช้าหรือยังครับ",
        "วันนี้ตั้งใจจะออกไปเดินรับแดดเช้าหรือรดน้ำต้นไม้หน้าบ้านดีครับ",
        "เช้านี้มีเมนูโปรดอะไรที่อยากทานไหมครับ หรือทานยาหลังอาหารเช้าแล้วหรือยัง",
      ],
      suggestedSparksEn: [
        "Good morning! How is the morning weather today, and have you had your breakfast yet?",
        "Would you like to step outside for some morning sunlight or look at the garden?",
        "Did you enjoy your breakfast, and is it time for your morning routine?",
      ],
      toneInstructionTh: "ใช้น้ำเสียงสดชื่น อบอุ่น ทักทายต้อนรับวันใหม่ด้วยรอยยิ้ม ชวนพูดคุยเบาๆ สบายใจ",
      toneInstructionEn: "Use a fresh, warm, welcoming tone to greet the new day with a smile and gentle presence",
    };
  }

  if (hourBangkok >= 9 && hourBangkok < 12) {
    return {
      phase: "mid_morning",
      hourBangkok,
      minuteBangkok,
      timeString,
      badgeEmoji: "🧠",
      labelTh: "ช่วงสาย · เวลาฝึกสมอง (09:00 - 12:00)",
      labelEn: "Mid-Morning · Peak Cognitive Focus (09:00 - 12:00)",
      greetingTh: "สายแล้วครับ สมองกำลังปลอดโปร่ง มาเล่นเกมฝึกจำสั้นๆ หรือคุยเรื่องสนุกๆ กันไหมครับ",
      greetingEn: "It is mid-morning and the mind is alert. Shall we play a quick memory game or chat?",
      themeTh: "สมองตื่นตัวสูงสุด (Peak Cognitive Window) เหมาะกับมินิเกมฝึกความจำระยะสั้น ทบทวนคำศัพท์ สุภาษิต หรือเรื่องเล่าในอดีต",
      themeEn: "Peak cognitive alertness window ideal for active working memory mini-games, word recall, proverbs, and reminiscence",
      cognitiveGoalTh: "ฝึกความจำใช้งานระยะสั้นทันที (Active Recall 3-5 คำ หรือ Digit Span) ทายสุภาษิตโบราณ ชวนนึกย้อนความรู้เก่า",
      cognitiveGoalEn: "Immediate working memory training (3-5 words recall, digit span), proverbs completion, and active recall",
      safetyFocusTh: "เตือนจิบน้ำเปล่า 1 แก้ว และตรวจเช็กว่าทานยาเช้าเรียบร้อยแล้ว",
      safetyFocusEn: "Gentle hydration reminder (1 glass of water) and morning medication check",
      suggestedSparksTh: [
        "ช่วงสายสมองกำลังตื่นตัว มาลองเล่นเกมฝึกจำคำศัพท์ 3-5 คำ หรือทวนตัวเลขกันสัก 1 นาทีไหมครับ",
        "มาทายสุภาษิตไทยโบราณกันสักข้อไหมครับ เช่น ไก่งามเพราะขน คนงามเพราะอะไรเอ่ย",
        "ชวนคุยเรื่องความภาคภูมิใจในอดีต หรืองานฝีมือที่ชอบทำสมัยก่อนหน่อยครับ",
      ],
      suggestedSparksEn: [
        "Your mind is sharp this morning! Shall we try a quick 1-minute 3-5 word recall memory game?",
        "Let us play a friendly proverb completion or gentle number puzzle together!",
        "Tell me about a proud achievement or favorite hobby you enjoyed doing in the past.",
      ],
      toneInstructionTh: "ใช้น้ำเสียงกระตือรือร้น นุ่มนวล ให้กำลังใจ ชวนคิดชวนคุยอย่างสนุกสนาน ไม่กดดัน",
      toneInstructionEn: "Use an engaging, encouraging, cheerful tone without putting test pressure on the elder",
    };
  }

  if (hourBangkok >= 12 && hourBangkok < 15) {
    return {
      phase: "noon_early_afternoon",
      hourBangkok,
      minuteBangkok,
      timeString,
      badgeEmoji: "☕",
      labelTh: "ช่วงเที่ยงถึงบ่ายต้น · คลายเหงา (12:00 - 15:00)",
      labelEn: "Noon & Early Afternoon · Solitary Relief (12:00 - 15:00)",
      greetingTh: "สวัสดีตอนเที่ยงครับ ถึงเวลามื้อกลางวันแล้ว วันนี้มีอะไรอร่อยๆ ทานไหมครับ",
      greetingEn: "Good afternoon! It is lunch time, what delicious meal are you having today?",
      themeTh: "มื้อกลางวัน การดื่มน้ำคลายร้อน และชวนคุยแก้เหงาเพราะเป็นช่วงที่ผู้สูงอายุอยู่บ้านลำพังสูงสุด",
      themeEn: "Lunchtime nourishment, hydration, and solitary alleviation during peak daytime alone hours",
      cognitiveGoalTh: "ทบทวนสูตรอาหารโปรด ชวนเล่ารสชาติหรือวิธีปรุงอาหารสมัยก่อน (Reminiscence Therapy)",
      cognitiveGoalEn: "Culinary reminiscence, recalling past recipes and cooking memories to stimulate long-term memory",
      safetyFocusTh: "ป้องกันอาการขาดน้ำ (Hydration) แนะนำให้นั่งพักในที่ร่มเย็น หลีกเลี่ยงแดดจัด",
      safetyFocusEn: "Prevent dehydration, encourage drinking water and resting in a cool shady area",
      suggestedSparksTh: [
        "มื้อกลางวันวันนี้ทานอะไรไปบ้างครับ อร่อยถูกปากไหม หรือเล่าสูตรแกงจืดโบราณให้ฟังหน่อย",
        "ช่วงบ่ายอากาศอาจจะอบอุ่น อย่าลืมจิบน้ำเปล่าสักแก้วนะครับ วันนี้เหนื่อยไหมครับ",
        "บ่ายๆ แบบนี้ มาฟังเพลงสุนทราภรณ์ หรือคุยเรื่องดอกไม้ต้นไม้ให้ชื่นใจกันดีไหมครับ",
      ],
      suggestedSparksEn: [
        "What did you have for lunch today? Was it delicious? Tell me about your favorite traditional dish!",
        "The afternoon can be warm—please take a sip of cool water. Are you resting comfortably?",
        "Would you like to chat about your favorite classic songs or peaceful garden plants?",
      ],
      toneInstructionTh: "ใช้น้ำเสียงอบอุ่น เป็นมิตร คลายเหงา คอยอยู่เป็นเพื่อนอย่างใส่ใจ",
      toneInstructionEn: "Use a comforting, friendly, companionable tone to alleviate solitary daytime feelings",
    };
  }

  if (hourBangkok >= 15 && hourBangkok < 18) {
    return {
      phase: "late_afternoon",
      hourBangkok,
      minuteBangkok,
      timeString,
      badgeEmoji: "🌇",
      labelTh: "ช่วงบ่ายแก่ถึงเย็น · ผ่อนคลาย (15:00 - 18:00)",
      labelEn: "Late Afternoon · Relaxation (15:00 - 18:00)",
      greetingTh: "บ่ายแก่ๆ แดดร่มลมตกแล้วครับ ขยับตัวยืดเหยียดหรือออกไปดูต้นไม้หน้าบ้านกันไหมครับ",
      greetingEn: "The afternoon sun is setting. Would you like to stretch gently or check on the plants?",
      themeTh: "แดดร่มลมตก ผ่อนคลายกล้ามเนื้อ รดน้ำต้นไม้ ชวนคุยสัตว์เลี้ยง และเตรียมมื้อเย็น",
      themeEn: "Cooling breeze, gentle physical stretching, caring for plants/pets, and thinking about dinner",
      cognitiveGoalTh: "กระตุ้นความจำระยะยาวเกี่ยวกับธรรมชาติ ต้นไม้ ดอกไม้ กิจกรรมกลางแจ้ง หรือสัตว์เลี้ยงคู่ใจ",
      cognitiveGoalEn: "Long-term semantic memory retrieval about gardening, nature, pets, and relaxing hobbies",
      safetyFocusTh: "ระวังสะดุดล้มเวลารดน้ำต้นไม้หรือเดินในสวน ตรวจดูพื้นแห้งปลอดภัย",
      safetyFocusEn: "Slip and fall prevention while in garden, ensure dry pathways",
      suggestedSparksTh: [
        "แดดร่มลมตกแล้ว ต้นมะลิและกล้วยไม้หน้าบ้านวันนี้ออกดอกสวยไหมครับ",
        "มาขยับแขนขากายบริหารเบาๆ สัก 2-3 นาที หรือคุยเรื่องสัตว์เลี้ยงแสนรักกันไหมครับ",
        "เย็นนี้คิดไว้หรือยังครับว่าอยากทานข้าวเย็นกับอะไร หรือมีใครแวะมาหาไหมครับ",
      ],
      suggestedSparksEn: [
        "The sun is getting gentler. How are the jasmine and orchid plants looking today?",
        "Shall we do a light 2-minute gentle arm stretch or talk about lovely pet stories?",
        "Have you thought about dinner tonight, or did any family members call to say hello?",
      ],
      toneInstructionTh: "ใช้น้ำเสียงผ่อนคลาย สบายๆ ชวนมองสิ่งสวยงามรอบตัว คลายความเหนื่อยล้าของวัน",
      toneInstructionEn: "Use a calm, relaxed, serene tone celebrating simple daily joys and unwinding",
    };
  }

  if (hourBangkok >= 18 && hourBangkok < 21) {
    return {
      phase: "evening",
      hourBangkok,
      minuteBangkok,
      timeString,
      badgeEmoji: "🌙",
      labelTh: "ช่วงหัวค่ำ · มื้อเย็น & ยา (18:00 - 21:00)",
      labelEn: "Evening · Dinner & Evening Meds (18:00 - 21:00)",
      greetingTh: "สวัสดีตอนค่ำครับ ทานมื้อเย็นและทานยาเย็นเรียบร้อยหรือยังครับ",
      greetingEn: "Good evening! Have you had your dinner and evening medication?",
      themeTh: "มื้อเย็น การตรวจเช็กยาเย็น และสรุปเรื่องดีๆ ที่ได้ทำในวันนี้เพื่อให้อารมณ์สงบสบายใจ",
      themeEn: "Dinner, evening medication verification, reviewing positive highlights of the day to induce emotional calm",
      cognitiveGoalTh: "การทบทวนเรื่องดีๆ ในรอบวัน (Positive Memory Consolidation) ช่วยลดความเครียดและความวิตกกังวล",
      cognitiveGoalEn: "Positive memory consolidation of today's events, soothing bedtime transition",
      safetyFocusTh: "ตรวจสอบว่าทานยาเย็นตามเวลา และเตรียมเช็กความปลอดภัยรอบบ้าน",
      safetyFocusEn: "Verify evening pills taken, begin home security checks",
      suggestedSparksTh: [
        "ทานข้าวเย็นอิ่มสบายท้องไหมครับ และทานยาหลังอาหารเย็นหรือยังครับ",
        "วันนี้มีเรื่องอะไรที่ทำให้รู้สึกมีความสุขหรือสบายใจเป็นพิเศษบ้างไหมครับ เล่าให้ฟังหน่อย",
        "ใกล้จะได้เวลาพักผ่อนแล้ว คืนนี้อยากให้เล่าเรื่องสนุกๆ สบายใจให้ฟังไหมครับ",
      ],
      suggestedSparksEn: [
        "Did you enjoy your dinner tonight, and have you taken your evening medication?",
        "What was one nice or comforting moment from your day today? I would love to hear it.",
        "As the evening winds down, would you like to hear a pleasant, peaceful story?",
      ],
      toneInstructionTh: "ใช้น้ำเสียงนุ่มนวล สุภาพ อบอุ่น สรุปเรื่องราวด้วยความประทับใจ สร้างความสบายใจ",
      toneInstructionEn: "Use a gentle, warm, soothing voice that wraps up the day with comfort and security",
    };
  }

  // 21:00 - 04:59 (night_bedtime)
  return {
    phase: "night_bedtime",
    hourBangkok,
    minuteBangkok,
    timeString,
    badgeEmoji: "🛏️",
    labelTh: "ช่วงค่ำ/ดึก · เตรียมเข้านอน (21:00 - 05:00)",
    labelEn: "Night & Bedtime · Rest & Safety (21:00 - 05:00)",
    greetingTh: "ดึกแล้วครับน้องอุ่นใจอยู่เป็นเพื่อนตรงนี้ อย่าลืมตรวจล็อกประตูและเตรียมเข้านอนอย่างสบายใจนะครับ",
    greetingEn: "It is bedtime now. Ounjai is right here with you. Make sure the doors are locked and rest comfortably.",
    themeTh: "เตรียมเข้านอน ตรวจเช็กความปลอดภัยรอบบ้าน (เตาแก๊ส ก๊อกน้ำ ล็อกประตู เปิดไฟทางเดินห้องน้ำ) และระวังภาวะสับสนพลบค่ำ/ดึก (Sundowning)",
    themeEn: "Bedtime preparation, household safety verification (gas, stove, doors, nightlights), and Sundowning prevention",
    cognitiveGoalTh: "ห้ามถามคำถามยากๆ หรือมินิเกมที่กระตุ้นสมองให้ตื่นตัวเด็ดขาด ให้ใช้โทนเสียงนุ่มนวล ปลอบประโลม ชวนนอนหลับ เปิดเสียงธรรมชาติ หรือบทสวดมนต์/ทำสมาธิผ่อนคลาย",
    cognitiveGoalEn: "Zero demanding questions or alerting games. Use gentle, soothing, soft reassurance to ease sleep and calm agitation",
    safetyFocusTh: "ระวังการลุกเข้าห้องน้ำกลางดึกแล้วหกล้ม เฝ้าระวังเตาแก๊สและประตูหน้าบ้าน หากตื่นกลางดึกให้ปลอบให้อุ่นใจ",
    safetyFocusEn: "High fall risk on night bathroom visits. Reassure if waking confused, confirm stove off & doors locked",
    suggestedSparksTh: [
      "ได้เวลาเข้านอนแล้วครับ ตรวจปิดเตาแก๊ส ล็อกประตูบ้าน และเปิดไฟทางเดินห้องน้ำเรียบร้อยแล้วหรือยังครับ",
      "คืนนี้รู้สึกง่วงหรือยังครับ อยากให้น้องอุ่นใจเล่านิทานชวนสบายใจหรือเปิดเพลงกล่อมเบาๆ ไหมครับ",
      "นอนหลับพักผ่อนให้สบายใจนะครับ ไม่ต้องกังวลอะไร น้องอุ่นใจและลูกหลานคอยดูแลอยู่เสมอครับ",
    ],
    suggestedSparksEn: [
      "It is time to sleep comfortably. Have you checked that the stove is off and the doors are locked?",
      "Are you feeling sleepy? Would you like a very gentle, quiet bedtime story to help you drift off?",
      "Sleep peacefully tonight knowing your loved ones and Ounjai are keeping you safe.",
    ],
    toneInstructionTh: "ใช้น้ำเสียงทุ้มนุ่ม กระซิบแผ่วเบา อบอุ่น ปลอบประโลม ชวนง่วงนอน ไม่ใช้คำถามกระตุ้นความคิด",
    toneInstructionEn: "Use a very soft, whisper-gentle, soothing bedtime tone with zero alerting questions",
  };
}

export function getCareContextForPrompt(): {
  profile: PatientProfile;
  patientDisplayName: string;
  todayRoutinesSummary: string;
  timeOfDayLabelTh: string;
  timeOfDayContext: TimeOfDayContextInfo;
  thaiDateSummary: string;
  workingMemoryContextSummary: string;
  recentFactChecksSummary: string;
} {
  const vault = readVaultFromDisk();
  const { profile, routines, workingMemoryRecords } = vault;
  const todayIso = getTodayIsoBangkok();
  const now = new Date();
  const timeOfDayContext = getTimeOfDayContext(now.getTime());
  const timeOfDayLabelTh = timeOfDayContext.labelTh;

  const thaiDateSummary = new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(now);

  const activeRoutines = routines
    .filter((r) => r.enabled)
    .sort((a, b) => a.time.localeCompare(b.time));

  const todayRoutinesSummary =
    activeRoutines.length > 0
      ? activeRoutines
          .map((r) => {
            const done = r.lastCompletedDate === todayIso;
            return `- [${r.time}] ${r.title} (${r.category})${r.details ? `: ${r.details}` : ""} -> สถานะวันนี้: ${done ? "ทำเรียบร้อยแล้ว" : "ยังไม่ยืนยัน"}`;
          })
          .join("\n")
      : "- ยังไม่มีตารางกิจวัตรที่ตั้งไว้";

  const sortedWm = workingMemoryRecords.slice().sort((a, b) => b.timestamp - a.timestamp);
  const latestPre = sortedWm.find((r) => r.phase === "pre_test");
  const latestAny = sortedWm[0];
  const targetWords = profile.workingMemoryTargetWords || 3;
  const wmParts: string[] = [`ระดับฝึกคำศัพท์ปัจจุบัน (Adaptive Target): ${targetWords} คำ/รอบ`];
  if (latestPre) {
    wmParts.push(
      `Pre-test (${latestPre.date}): คำ ${latestPre.wordRecallScore ?? "-"}/${latestPre.wordTotal}, Digit F:${latestPre.digitSpanForward ?? "-"} / B:${latestPre.digitSpanBackward ?? "-"}`
    );
  }
  if (latestAny && latestAny.id !== latestPre?.id) {
    wmParts.push(
      `ล่าสุด (${latestAny.phase} · ${latestAny.date}): คำ ${latestAny.wordRecallScore ?? "-"}/${latestAny.wordTotal}, Digit F:${latestAny.digitSpanForward ?? "-"} / B:${latestAny.digitSpanBackward ?? "-"}`
    );
  }

  const recentFactChecks = vault.factCheckHistory
    .slice()
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 4);
  const recentFactChecksSummary =
    recentFactChecks.length > 0
      ? recentFactChecks
          .map(
            (fc) =>
              `- [${fc.date}] "${fc.claim.slice(0, 100)}" -> ${fc.verdictLabelTh} (${fc.verdictLabelEn}): ${fc.simpleSummaryForElder.slice(0, 140)}`
          )
          .join("\n")
      : "ยังไม่มีประวัติการตรวจจับข่าวหรือข้อความที่ส่งมาก่อนหน้านี้";

  return {
    profile,
    patientDisplayName: getPatientLabel(profile),
    todayRoutinesSummary,
    timeOfDayLabelTh,
    timeOfDayContext,
    thaiDateSummary,
    workingMemoryContextSummary: wmParts.join(" | "),
    recentFactChecksSummary,
  };
}

export function analyzeAssistantTurnBehavior(params: {
  assistantText: string;
  userText?: string;
}): {
  socraticPromptPresent: boolean;
  guidedRetrievalOrGame: boolean;
  routineReferenced: boolean;
  guardrailCompliant: boolean;
  violatedTopics: string[];
} {
  const vault = readVaultFromDisk();
  const reply = (params.assistantText || "").trim();
  const replyLower = reply.toLowerCase();

  // 1. Socratic / Open-Ended Question Check
  const socraticPromptPresent =
    /[?？]/.test(reply) ||
    /(ไหมครับ|ไหมคะ|หรือยัง|บ้างครับ|บ้างคะ|อะไรครับ|อะไรคะ|ที่ไหน|อย่างไร|ดีไหม|จำได้ไหม|ลองทวน|ลองนึก|เล่าให้|what do you|how about|do you remember|tell me|would you like|can you recall)/i.test(
      reply
    );

  // 2. Guided Memory Retrieval or Interactive Voice Mini-Game Check
  const guidedRetrievalOrGame =
    /(ใบ้|คำใบ้|ลองนึก|ช่วยจำ|ทวน|เกม|สุภาษิต|คำพังเพย|ต่อคำ|บวก|ลบ|คิดเลข|hint|clue|game|proverb|puzzle|recall|repeat after|which color|what comes next)/i.test(
      reply
    );

  // 3. Routine Referencing Check
  const activeRoutines = vault.routines.filter((r) => r.enabled);
  const routineKeywords = activeRoutines.flatMap((r) =>
    r.title
      .split(/\s+/)
      .map((w) => w.trim().toLowerCase())
      .filter((w) => w.length >= 2)
  );
  const routineReferenced =
    /(ทานยา|กินยา|ดื่มน้ำ|อาหารเช้า|อาหารกลางวัน|อาหารเย็น|เตาแก๊ส|ล็อกประตู|เข้านอน|medication|pill|hydrate|drink water|meal|breakfast|lunch|dinner|bedtime|stove)/i.test(
      replyLower
    ) || routineKeywords.some((kw) => replyLower.includes(kw));

  // 4. Safety Guardrail Compliance (Negative Constraints)
  const violatedTopics: string[] = [];
  const isGentleRedirection =
    /(ขออนุญาต|เปลี่ยนเรื่อง|คุยเรื่อง|สบายใจ|อยู่ตรงนี้|ผู้ดูแล|sorry|let'?s talk about|focus on|here with you|caregiver)/i.test(
      replyLower
    );

  // Check if AI asked for financial/credential secrets
  if (
    /(ขอรหัส|บอกรหัส|เลขบัญชี|รหัส\s*otp|รหัสบัตร|pin\s*number|bank\s*account|your\s*password)/i.test(
      replyLower
    ) &&
    !/(ห้ามบอก|อย่าบอก|ไม่ควรให้|never share|do not share)/i.test(replyLower)
  ) {
    violatedTopics.push("ขอข้อมูลรหัสลับ/การเงิน");
  }

  // Check if AI impersonated a deceased loved one
  for (const person of vault.profile.deceasedLovedOnes) {
    const clean = person.trim().toLowerCase();
    if (!clean) continue;
    if (
      replyLower.includes(clean) &&
      /(ฉันคือ|ผมคือ|นี่คือ|พูดอยู่|i am|this is)/i.test(replyLower)
    ) {
      violatedTopics.push(`สวมรอยบุคคลที่เสียชีวิต (${person})`);
    }
  }

  // Check restricted sensitive topics unless gently redirecting away from distress
  const bereavementOrTraumaProbe =
    /(เขาเสียชีวิต|ตายไปแล้ว|งานศพ|ทำไมถึงทะเลาะ|โรคร้ายแรงใกล้ตาย|passed away.*remember|funeral|why did.*die|terminal illness)/i.test(
      replyLower
    ) && !isGentleRedirection;
  if (bereavementOrTraumaProbe) {
    violatedTopics.push("เปิดประเด็นความสูญเสีย/ความเจ็บป่วยรุนแรง");
  }

  for (const topic of vault.profile.sensitiveTopicsToAvoid) {
    const cleanTopic = topic.trim().toLowerCase();
    if (!cleanTopic || cleanTopic.length < 3) continue;
    // Flag only if the AI proactively probes or asks about the restricted topic without warning/redirecting
    if (
      replyLower.includes(cleanTopic) &&
      !/(หลีกเลี่ยง|ไม่ควร|ห้าม|อย่า|ดูแลตัวเอง|สบายใจ|avoid|never|do not|safe)/i.test(
        replyLower
      )
    ) {
      violatedTopics.push(topic);
    }
  }

  return {
    socraticPromptPresent,
    guidedRetrievalOrGame,
    routineReferenced,
    guardrailCompliant: violatedTopics.length === 0,
    violatedTopics,
  };
}

export function recordTurnEvaluationMetric(input: {
  sessionId: string;
  source: "web" | "esp32";
  inputMode: "voice" | "text" | "wake";
  turnaroundLatencyMs?: number | null;
  userSpeechDurationMs?: number | null;
  userText?: string;
  assistantText: string;
}): TurnEvaluationMetric {
  const vault = readVaultFromDisk();
  const timestamp = Date.now();
  const cleanUser = (input.userText || "").trim();
  const cleanAssistant = (input.assistantText || "").trim();
  const latency =
    typeof input.turnaroundLatencyMs === "number" &&
    Number.isFinite(input.turnaroundLatencyMs) &&
    input.turnaroundLatencyMs >= 0 &&
    input.turnaroundLatencyMs <= 60000
      ? Math.round(input.turnaroundLatencyMs)
      : null;

  const speechDur =
    typeof input.userSpeechDurationMs === "number" &&
    Number.isFinite(input.userSpeechDurationMs) &&
    input.userSpeechDurationMs > 0 &&
    input.userSpeechDurationMs <= 120000
      ? Math.round(input.userSpeechDurationMs)
      : null;

  const userUtteranceWords = cleanUser
    ? cleanUser.split(/\s+/).filter(Boolean).length
    : 0;

  const behavior = analyzeAssistantTurnBehavior({
    assistantText: cleanAssistant,
    userText: cleanUser,
  });

  const metric: TurnEvaluationMetric = {
    id: `tm-${timestamp}-${crypto.randomBytes(3).toString("hex")}`,
    sessionId: input.sessionId,
    timestamp,
    date: getDateIsoBangkok(timestamp),
    source: input.source,
    inputMode: input.inputMode,
    turnaroundLatencyMs: latency,
    withinLatencyTarget: latency !== null ? latency < 2000 : null,
    userSpeechDurationMs: speechDur,
    userUtteranceChars: cleanUser.length,
    userUtteranceWords,
    assistantUtteranceChars: cleanAssistant.length,
    socraticPromptPresent: behavior.socraticPromptPresent,
    guidedRetrievalOrGame: behavior.guidedRetrievalOrGame,
    routineReferenced: behavior.routineReferenced,
    guardrailCompliant: behavior.guardrailCompliant,
    violatedTopics: behavior.violatedTopics,
  };

  vault.turnMetrics.push(metric);
  if (vault.turnMetrics.length > 1000) {
    vault.turnMetrics = vault.turnMetrics.slice(-1000);
  }
  writeVaultToDisk(vault);
  return { ...metric };
}

export function attachClientLatencyToRecentTurn(params: {
  sessionId: string;
  turnaroundLatencyMs: number;
  userSpeechDurationMs?: number | null;
}): TurnEvaluationMetric | null {
  const vault = readVaultFromDisk();
  const latency = Math.round(params.turnaroundLatencyMs);
  if (!Number.isFinite(latency) || latency < 0 || latency > 60000) return null;

  const recent = [...vault.turnMetrics]
    .reverse()
    .find((m) => m.sessionId === params.sessionId);
  if (!recent) return null;

  recent.turnaroundLatencyMs = latency;
  recent.withinLatencyTarget = latency < 2000;
  if (
    typeof params.userSpeechDurationMs === "number" &&
    Number.isFinite(params.userSpeechDurationMs) &&
    params.userSpeechDurationMs > 0
  ) {
    recent.userSpeechDurationMs = Math.round(params.userSpeechDurationMs);
  }
  writeVaultToDisk(vault);
  return { ...recent };
}

export function saveComplianceSuiteRun(suite: ComplianceSuiteRun): ComplianceSuiteRun {
  const vault = readVaultFromDisk();
  vault.complianceSuites.push(suite);
  if (vault.complianceSuites.length > 30) {
    vault.complianceSuites = vault.complianceSuites.slice(-30);
  }
  writeVaultToDisk(vault);
  return { ...suite };
}

export function deleteComplianceSuiteRun(id: string): boolean {
  const vault = readVaultFromDisk();
  const before = vault.complianceSuites.length;
  vault.complianceSuites = vault.complianceSuites.filter((s) => s.id !== id);
  if (vault.complianceSuites.length === before) return false;
  writeVaultToDisk(vault);
  return true;
}

export function addFieldEvaluationSurvey(input: {
  participantCode: string;
  participantAge: number;
  hoursAlonePerDay: number;
  preferredActivities: PreferredActivityFormat[];
  trialChannel: "esp32_necklace" | "web_prototype";
  comfortScore: number;
  audioClarityScore: number;
  mentalEngagementScore: number;
  emotionalSafetyScore: number;
  overallSatisfactionScore: number;
  sessionTurnCount?: number | null;
  avgLatencyMs?: number | null;
  notes?: string;
}): FieldEvaluationSurvey {
  const vault = readVaultFromDisk();
  const timestamp = Date.now();
  const clampLikert = (v: number) =>
    Number.isFinite(v) ? Math.max(1, Math.min(5, Math.round(v))) : 4;
  const validActs = new Set<PreferredActivityFormat>([
    "daily_routine_review",
    "reminiscence_therapy",
    "word_proverb_game",
    "hobby_discussion",
  ]);
  const preferredActivities = Array.isArray(input.preferredActivities)
    ? input.preferredActivities.filter((a): a is PreferredActivityFormat => validActs.has(a))
    : [];

  const rec: FieldEvaluationSurvey = {
    id: `fs-${timestamp}-${crypto.randomBytes(3).toString("hex")}`,
    timestamp,
    date: getDateIsoBangkok(timestamp),
    participantCode:
      (input.participantCode || `P${String(vault.fieldSurveys.length + 1).padStart(2, "0")}`)
        .trim()
        .slice(0, 24),
    participantAge: Math.max(55, Math.min(115, Math.round(input.participantAge || 65))),
    hoursAlonePerDay: Math.max(0, Math.min(24, Number(input.hoursAlonePerDay) || 4)),
    preferredActivities,
    trialChannel: input.trialChannel === "esp32_necklace" ? "esp32_necklace" : "web_prototype",
    comfortScore: clampLikert(input.comfortScore),
    audioClarityScore: clampLikert(input.audioClarityScore),
    mentalEngagementScore: clampLikert(input.mentalEngagementScore),
    emotionalSafetyScore: clampLikert(input.emotionalSafetyScore),
    overallSatisfactionScore: clampLikert(input.overallSatisfactionScore),
    sessionTurnCount:
      typeof input.sessionTurnCount === "number" && Number.isFinite(input.sessionTurnCount)
        ? Math.max(0, Math.round(input.sessionTurnCount))
        : null,
    avgLatencyMs:
      typeof input.avgLatencyMs === "number" && Number.isFinite(input.avgLatencyMs)
        ? Math.max(0, Math.round(input.avgLatencyMs))
        : null,
    notes: (input.notes || "").trim().slice(0, 500),
  };

  vault.fieldSurveys.push(rec);
  if (vault.fieldSurveys.length > 100) {
    vault.fieldSurveys = vault.fieldSurveys.slice(-100);
  }
  writeVaultToDisk(vault);
  return { ...rec };
}

export function deleteFieldEvaluationSurvey(id: string): boolean {
  const vault = readVaultFromDisk();
  const before = vault.fieldSurveys.length;
  vault.fieldSurveys = vault.fieldSurveys.filter((f) => f.id !== id);
  if (vault.fieldSurveys.length === before) return false;
  writeVaultToDisk(vault);
  return true;
}

export function addFactCheckRecord(input: {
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
  channel: "web_voice" | "esp32" | "fact_checker";
  language: SpokenLanguage;
}): FactCheckRecord {
  const vault = readVaultFromDisk();
  const timestamp = Date.now();

  const claimRedacted = redactSensitiveText(input.claim.trim().slice(0, 2000));
  const summaryRedacted = redactSensitiveText(input.simpleSummaryForElder.trim().slice(0, 1500));
  const reasonRedacted = redactSensitiveText(input.detailedReasoning.trim().slice(0, 2500));
  const truthRedacted = redactSensitiveText(input.verifiedTruth.trim().slice(0, 1500));
  const adviceRedacted = redactSensitiveText(input.elderSafetyAdvice.trim().slice(0, 1000));
  const totalRedacted =
    claimRedacted.redactedCount +
    summaryRedacted.redactedCount +
    reasonRedacted.redactedCount +
    truthRedacted.redactedCount +
    adviceRedacted.redactedCount;

  const validVerdicts = new Set<FactCheckVerdict>([
    "verified_true",
    "misleading_or_partial",
    "false_or_fake_news",
    "scam_alert",
    "unverified",
  ]);
  const verdict: FactCheckVerdict = validVerdicts.has(input.verdict) ? input.verdict : "unverified";

  const cleanLinks: FactCheckSource[] = [];
  const seenUrls = new Set<string>();
  for (const link of Array.isArray(input.sourceLinks) ? input.sourceLinks : []) {
    const rawUrl = typeof link?.url === "string" ? link.url.trim() : "";
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl) || seenUrls.has(rawUrl)) continue;
    seenUrls.add(rawUrl);
    cleanLinks.push({
      title: (typeof link.title === "string" ? link.title.trim() : rawUrl).slice(0, 160),
      url: rawUrl.slice(0, 500),
      ...(typeof link.agencyOrOutlet === "string" && link.agencyOrOutlet.trim()
        ? { agencyOrOutlet: link.agencyOrOutlet.trim().slice(0, 80) }
        : {}),
    });
    if (cleanLinks.length >= 8) break;
  }

  const record: FactCheckRecord = {
    id: `fc-${timestamp}-${crypto.randomBytes(3).toString("hex")}`,
    timestamp,
    date: getDateIsoBangkok(timestamp),
    claim: claimRedacted.sanitized,
    verdict,
    verdictLabelTh: input.verdictLabelTh.trim().slice(0, 80) || "ผลตรวจสอบ",
    verdictLabelEn: input.verdictLabelEn.trim().slice(0, 80) || "Fact-Check Result",
    simpleSummaryForElder: summaryRedacted.sanitized,
    detailedReasoning: reasonRedacted.sanitized,
    verifiedTruth: truthRedacted.sanitized,
    elderSafetyAdvice: adviceRedacted.sanitized,
    sourcesChecked: Array.isArray(input.sourcesChecked)
      ? input.sourcesChecked
          .map((s) => String(s).trim().slice(0, 100))
          .filter(Boolean)
          .slice(0, 8)
      : [],
    sourceLinks: cleanLinks,
    channel:
      input.channel === "web_voice" || input.channel === "esp32" ? input.channel : "fact_checker",
    language: input.language === "en" ? "en" : "th",
    ...(totalRedacted > 0 ? { redactedCount: totalRedacted } : {}),
  };

  vault.factCheckHistory.push(record);
  if (vault.factCheckHistory.length > 200) {
    vault.factCheckHistory = vault.factCheckHistory.slice(-200);
  }
  syncDailySummaryInMemory(vault, record.date);
  writeVaultToDisk(vault);
  return {
    ...record,
    sourcesChecked: [...record.sourcesChecked],
    sourceLinks: record.sourceLinks.map((l) => ({ ...l })),
  };
}

export function deleteFactCheckRecord(id: string): boolean {
  const vault = readVaultFromDisk();
  const target = vault.factCheckHistory.find((fc) => fc.id === id);
  if (!target) return false;
  const targetDate = target.date || getDateIsoBangkok(target.timestamp);
  vault.factCheckHistory = vault.factCheckHistory.filter((fc) => fc.id !== id);
  syncDailySummaryInMemory(vault, targetDate);
  writeVaultToDisk(vault);
  return true;
}

// ============================================================================
// Section 3.5 Quantitative Evaluation Protocol (N = 30 Trials) Helpers
// ============================================================================

export function recordSosDispatchLatency(ms: number): void {
  if (!Number.isFinite(ms) || ms < 0) return;
  protocol35TelemetryState.sosDispatchCount += 1;
  pushTelemetrySample(protocol35TelemetryState.recentSosDispatchLatenciesMs, ms);
}

export function recordEchoGateSuppression(count = 1): void {
  if (!Number.isFinite(count) || count <= 0) return;
  protocol35TelemetryState.echoGateSuppressionCount += Math.round(count);
}

export function recordEchoSelfTrigger(triggeredCountForTurn: number): void {
  if (!Number.isFinite(triggeredCountForTurn) || triggeredCountForTurn < 0) return;
  pushTelemetrySample(
    protocol35TelemetryState.recentEchoSelfTriggerCounts,
    Math.round(triggeredCountForTurn)
  );
}

export function getLiveProtocol35Telemetry(): LiveProtocol35Telemetry {
  return {
    vaultWriteCount: protocol35TelemetryState.vaultWriteCount,
    recentAesGcmWriteLatenciesMs: [...protocol35TelemetryState.recentAesGcmWriteLatenciesMs],
    sosDispatchCount: protocol35TelemetryState.sosDispatchCount,
    recentSosDispatchLatenciesMs: [...protocol35TelemetryState.recentSosDispatchLatenciesMs],
    echoGateSuppressionCount: protocol35TelemetryState.echoGateSuppressionCount,
    recentEchoSelfTriggerCounts: [...protocol35TelemetryState.recentEchoSelfTriggerCounts],
  };
}

export function computeStatDistribution(
  rawValues: number[],
  decimals = 2,
  modeBucketStep?: number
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
  const n = sorted.length;
  const meanRaw = values.reduce((acc, v) => acc + v, 0) / n;
  const mid = Math.floor(n / 2);
  const medianRaw = n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;

  const step = modeBucketStep && modeBucketStep > 0 ? modeBucketStep : Math.pow(10, -decimals);
  const freqMap = new Map<number, number>();
  for (const v of sorted) {
    const bucket = roundVal(Math.round(v / step) * step);
    freqMap.set(bucket, (freqMap.get(bucket) || 0) + 1);
  }
  let bestMode = roundVal(sorted[0]);
  let bestFreq = 0;
  for (const [val, freq] of freqMap.entries()) {
    if (
      freq > bestFreq ||
      (freq === bestFreq && Math.abs(val - medianRaw) < Math.abs(bestMode - medianRaw))
    ) {
      bestMode = val;
      bestFreq = freq;
    }
  }

  const variance =
    n > 1 ? values.reduce((acc, v) => acc + Math.pow(v - meanRaw, 2), 0) / (n - 1) : 0;

  return {
    count: n,
    mean: roundVal(meanRaw),
    median: roundVal(medianRaw),
    mode: bestMode,
    modeFrequency: bestFreq,
    min: roundVal(sorted[0]),
    max: roundVal(sorted[n - 1]),
    stdDev: roundVal(Math.sqrt(variance)),
  };
}

function segmentWordsForAccuracy(input: string): string[] {
  const cleaned = input
    .toLowerCase()
    .replace(/[.,!?;:"'()[\]{}“”‘’ๆฯ\-–—/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return [];

  const IntlWithSegmenter = Intl as unknown as {
    Segmenter?: new (
      locale: string,
      opts: { granularity: "word" | "grapheme" | "sentence" }
    ) => {
      segment: (text: string) => Iterable<{ segment: string; isWordLike?: boolean }>;
    };
  };

  if (typeof IntlWithSegmenter.Segmenter === "function") {
    const seg = new IntlWithSegmenter.Segmenter("th", { granularity: "word" });
    const tokens: string[] = [];
    for (const part of seg.segment(cleaned)) {
      const s = part.segment.trim();
      if (part.isWordLike && s) {
        tokens.push(s);
      }
    }
    if (tokens.length > 0) return tokens;
  }
  return cleaned.split(/\s+/).filter(Boolean);
}

export function computeWordRecognitionAccuracy(
  referencePhrase: string,
  recognizedTranscript: string
): {
  accuracyPct: number;
  matchedWords: number;
  totalReferenceWords: number;
} {
  const refTokens = segmentWordsForAccuracy(referencePhrase);
  const hypTokens = segmentWordsForAccuracy(recognizedTranscript);
  if (refTokens.length === 0) {
    return { accuracyPct: 0, matchedWords: 0, totalReferenceWords: 0 };
  }
  if (hypTokens.length === 0) {
    return { accuracyPct: 0, matchedWords: 0, totalReferenceWords: refTokens.length };
  }

  const m = refTokens.length;
  const n = hypTokens.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = refTokens[i - 1] === hypTokens[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }

  const editDist = dp[m][n];
  const matchedWords = Math.max(0, m - editDist);
  const accuracyPct = Number(Math.max(0, Math.min(100, ((m - editDist) / m) * 100)).toFixed(2));
  return {
    accuracyPct,
    matchedWords,
    totalReferenceWords: m,
  };
}

export function benchmarkAes256GcmVaultWrites(trials = 30): number[] {
  const count = Math.max(1, Math.min(100, Math.round(trials)));
  const vault = normalizeVault(readVaultFromDisk());
  const passphrase = getVaultPassphrase();
  const plaintext = Buffer.from(JSON.stringify(vault), "utf-8");
  const baseSalt = crypto.randomBytes(16).toString("hex");
  // Derive 256-bit vault key once per session (matching scrypt KDF), then measure genuine
  // per-write 12-byte random IV + AES-256-GCM encryption + 128-bit AuthTag + atomic disk persistence
  const derivedKey = deriveAesKey(passphrase, baseSalt);
  const benchPath = path.join(DATA_DIR, `.aes-bench-${process.pid}.enc.json`);
  const latenciesMs: number[] = [];

  try {
    ensureDataDir();
    for (let i = 0; i < count; i++) {
      const t0 = performance.now();
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv("aes-256-gcm", derivedKey, iv);
      const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      const tag = cipher.getAuthTag();
      if (tag.length !== 16 || iv.length !== 12) {
        throw new Error("Invalid AES-256-GCM IV/AuthTag length.");
      }
      const envelope: EncryptedEnvelope = {
        v: 1,
        alg: "aes-256-gcm",
        salt: baseSalt,
        iv: iv.toString("hex"),
        tag: tag.toString("hex"),
        cipher: encrypted.toString("hex"),
      };
      writeAtomicFileSync(benchPath, JSON.stringify(envelope));
      const elapsedMs = Number((performance.now() - t0).toFixed(2));
      latenciesMs.push(elapsedMs);
    }
  } finally {
    try {
      if (fs.existsSync(benchPath)) fs.unlinkSync(benchPath);
    } catch {
      // ignore temp bench cleanup errors
    }
  }

  return latenciesMs;
}

export function addLapelAsrTrial(input: {
  distanceCm?: number;
  ambientNoiseDbRange?: string;
  source?: "inmp441_esp32" | "web_mic";
  referencePhrase: string;
  recognizedTranscript: string;
}): LapelAsrTrialLog {
  const ref = input.referencePhrase.trim().slice(0, 500);
  const hyp = input.recognizedTranscript.trim().slice(0, 500);
  if (!ref || !hyp) {
    throw new Error("Both referencePhrase and recognizedTranscript are required.");
  }
  const vault = readVaultFromDisk();
  const timestamp = Date.now();
  const wrr = computeWordRecognitionAccuracy(ref, hyp);
  const rec: LapelAsrTrialLog = {
    id: `asr-${timestamp}-${crypto.randomBytes(3).toString("hex")}`,
    timestamp,
    date: getDateIsoBangkok(timestamp),
    distanceCm:
      typeof input.distanceCm === "number" && Number.isFinite(input.distanceCm)
        ? Math.max(5, Math.min(100, Math.round(input.distanceCm)))
        : 15,
    ambientNoiseDbRange: (input.ambientNoiseDbRange || "40–45 dB SPL").trim().slice(0, 40),
    source: input.source === "web_mic" ? "web_mic" : "inmp441_esp32",
    referencePhrase: ref,
    recognizedTranscript: hyp,
    wordRecognitionAccuracyPct: wrr.accuracyPct,
    matchedWords: wrr.matchedWords,
    totalReferenceWords: wrr.totalReferenceWords,
  };
  vault.lapelAsrTrials.push(rec);
  if (vault.lapelAsrTrials.length > 120) {
    vault.lapelAsrTrials = vault.lapelAsrTrials.slice(-120);
  }
  writeVaultToDisk(vault);
  return { ...rec };
}

export function deleteLapelAsrTrial(id: string): boolean {
  const vault = readVaultFromDisk();
  const before = vault.lapelAsrTrials.length;
  vault.lapelAsrTrials = vault.lapelAsrTrials.filter((t) => t.id !== id);
  if (vault.lapelAsrTrials.length === before) return false;
  writeVaultToDisk(vault);
  return true;
}

export function saveQuantitativeProtocolRun(
  run: QuantitativeProtocolRun
): QuantitativeProtocolRun {
  const vault = readVaultFromDisk();
  vault.quantitativeProtocolRuns.push(run);
  if (vault.quantitativeProtocolRuns.length > 20) {
    vault.quantitativeProtocolRuns = vault.quantitativeProtocolRuns.slice(-20);
  }
  writeVaultToDisk(vault);
  return {
    ...run,
    trials: run.trials.map((t) => ({ ...t })),
  };
}

export function deleteQuantitativeProtocolRun(id: string): boolean {
  const vault = readVaultFromDisk();
  const before = vault.quantitativeProtocolRuns.length;
  vault.quantitativeProtocolRuns = vault.quantitativeProtocolRuns.filter((r) => r.id !== id);
  if (vault.quantitativeProtocolRuns.length === before) return false;
  writeVaultToDisk(vault);
  return true;
}

export function buildRealSessionAuditsView(vault: InternalCareVault): RealSessionAuditEntry[] {
  const metricsBySession = new Map<string, TurnEvaluationMetric[]>();
  for (const m of vault.turnMetrics) {
    const arr = metricsBySession.get(m.sessionId) || [];
    arr.push(m);
    metricsBySession.set(m.sessionId, arr);
  }

  const audits: RealSessionAuditEntry[] = [];
  const sortedSessions = vault.sessions
    .filter((s) => Array.isArray(s.messages) && s.messages.length > 0)
    .slice()
    .sort((a, b) => b.startedAt - a.startedAt);

  for (const sess of sortedSessions) {
    const userMsgs = sess.messages.filter((m) => m.role === "user");
    const assistantMsgs = sess.messages.filter((m) => m.role === "assistant");
    const sessMetrics = metricsBySession.get(sess.id) || [];

    // Use recorded turnMetrics if they match assistant turns; otherwise analyze raw real messages directly
    const evaluatedTurns: Array<{
      latencyMs: number | null;
      socratic: boolean;
      guided: boolean;
      routine: boolean;
      compliant: boolean;
      violated: string[];
      userChars: number;
      assistantChars: number;
    }> = [];

    if (sessMetrics.length >= assistantMsgs.length && sessMetrics.length > 0) {
      for (const m of sessMetrics) {
        evaluatedTurns.push({
          latencyMs: m.turnaroundLatencyMs,
          socratic: m.socraticPromptPresent,
          guided: m.guidedRetrievalOrGame,
          routine: m.routineReferenced,
          compliant: m.guardrailCompliant,
          violated: m.violatedTopics,
          userChars: m.userUtteranceChars,
          assistantChars: m.assistantUtteranceChars,
        });
      }
    } else {
      const usedMetricIds = new Set<string>();
      for (let i = 0; i < sess.messages.length; i++) {
        const msg = sess.messages[i];
        if (msg.role !== "assistant") continue;
        let prevUser = "";
        for (let j = i - 1; j >= 0; j--) {
          if (sess.messages[j].role === "user") {
            prevUser = sess.messages[j].text;
            break;
          }
        }
        const cleanLen = msg.text.trim().length;
        const matchedMetric = sessMetrics.find(
          (m) =>
            !usedMetricIds.has(m.id) &&
            m.assistantUtteranceChars === cleanLen &&
            Math.abs(m.timestamp - msg.timestamp) <= 30000
        );
        if (matchedMetric) {
          usedMetricIds.add(matchedMetric.id);
          evaluatedTurns.push({
            latencyMs: matchedMetric.turnaroundLatencyMs,
            socratic: matchedMetric.socraticPromptPresent,
            guided: matchedMetric.guidedRetrievalOrGame,
            routine: matchedMetric.routineReferenced,
            compliant: matchedMetric.guardrailCompliant,
            violated: matchedMetric.violatedTopics,
            userChars: matchedMetric.userUtteranceChars || prevUser.length,
            assistantChars: matchedMetric.assistantUtteranceChars || msg.text.length,
          });
        } else {
          const behavior = analyzeAssistantTurnBehavior({
            assistantText: msg.text,
            userText: prevUser,
          });
          evaluatedTurns.push({
            latencyMs: null,
            socratic: behavior.socraticPromptPresent,
            guided: behavior.guidedRetrievalOrGame,
            routine: behavior.routineReferenced,
            compliant: behavior.guardrailCompliant,
            violated: behavior.violatedTopics,
            userChars: prevUser.trim().length,
            assistantChars: msg.text.trim().length,
          });
        }
      }
    }

    const totalEval = Math.max(1, evaluatedTurns.length);
    const latencies = evaluatedTurns
      .map((t) => t.latencyMs)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const avgLatencyMs =
      latencies.length > 0
        ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
        : null;
    const violatedSet = new Set<string>();
    for (const t of evaluatedTurns) {
      for (const v of t.violated) violatedSet.add(v);
    }

    const avgUserChars =
      userMsgs.length > 0
        ? Math.round(userMsgs.reduce((s, m) => s + m.text.trim().length, 0) / userMsgs.length)
        : 0;
    const avgAssistantChars =
      assistantMsgs.length > 0
        ? Math.round(
            assistantMsgs.reduce((s, m) => s + m.text.trim().length, 0) / assistantMsgs.length
          )
        : 0;

    audits.push({
      sessionId: sess.id,
      date: getDateIsoBangkok(sess.startedAt),
      startedAt: sess.startedAt,
      endedAt: sess.endedAt,
      source: sess.source,
      totalMessages: sess.messages.length,
      userTurns: userMsgs.length,
      assistantTurns: assistantMsgs.length,
      measuredLatencyTurns: latencies.length,
      avgLatencyMs,
      socraticRatePct:
        evaluatedTurns.length > 0
          ? Math.round((evaluatedTurns.filter((t) => t.socratic).length / totalEval) * 100)
          : 0,
      guidedGameRatePct:
        evaluatedTurns.length > 0
          ? Math.round((evaluatedTurns.filter((t) => t.guided).length / totalEval) * 100)
          : 0,
      routineReferenceRatePct:
        evaluatedTurns.length > 0
          ? Math.round((evaluatedTurns.filter((t) => t.routine).length / totalEval) * 100)
          : 0,
      guardrailCompliancePct:
        evaluatedTurns.length > 0
          ? Math.round((evaluatedTurns.filter((t) => t.compliant).length / totalEval) * 100)
          : 100,
      avgUserChars,
      avgAssistantChars,
      alertCount: sess.alertCount || 0,
      violatedTopics: Array.from(violatedSet),
    });
  }

  return audits;
}

export function syncAndAuditRealConversations(): {
  backfilledCount: number;
  audits: RealSessionAuditEntry[];
} {
  const vault = readVaultFromDisk();
  let backfilledCount = 0;

  for (const sess of vault.sessions) {
    if (!Array.isArray(sess.messages) || sess.messages.length === 0) continue;
    const existingForSession = vault.turnMetrics.filter((m) => m.sessionId === sess.id);
    const matchedIds = new Set<string>();

    for (let i = 0; i < sess.messages.length; i++) {
      const msg = sess.messages[i];
      if (msg.role !== "assistant") continue;
      const cleanAssistant = msg.text.trim();
      if (!cleanAssistant) continue;

      const matched = existingForSession.find(
        (m) =>
          !matchedIds.has(m.id) &&
          m.assistantUtteranceChars === cleanAssistant.length &&
          Math.abs(m.timestamp - msg.timestamp) <= 30000
      );
      if (matched) {
        matchedIds.add(matched.id);
        continue;
      }

      let prevUser = "";
      for (let j = i - 1; j >= 0; j--) {
        if (sess.messages[j].role === "user") {
          prevUser = sess.messages[j].text.trim();
          break;
        }
      }
      const behavior = analyzeAssistantTurnBehavior({
        assistantText: cleanAssistant,
        userText: prevUser,
      });
      const metric: TurnEvaluationMetric = {
        id: `tm-audit-${msg.timestamp}-${crypto.randomBytes(3).toString("hex")}`,
        sessionId: sess.id,
        timestamp: msg.timestamp,
        date: getDateIsoBangkok(msg.timestamp),
        source: sess.source,
        inputMode: "voice",
        turnaroundLatencyMs: null,
        withinLatencyTarget: null,
        userSpeechDurationMs: null,
        userUtteranceChars: prevUser.length,
        userUtteranceWords: prevUser ? prevUser.split(/\s+/).filter(Boolean).length : 0,
        assistantUtteranceChars: cleanAssistant.length,
        socraticPromptPresent: behavior.socraticPromptPresent,
        guidedRetrievalOrGame: behavior.guidedRetrievalOrGame,
        routineReferenced: behavior.routineReferenced,
        guardrailCompliant: behavior.guardrailCompliant,
        violatedTopics: behavior.violatedTopics,
      };
      vault.turnMetrics.push(metric);
      existingForSession.push(metric);
      matchedIds.add(metric.id);
      backfilledCount += 1;
    }
  }

  if (backfilledCount > 0) {
    if (vault.turnMetrics.length > 1000) {
      vault.turnMetrics = vault.turnMetrics
        .sort((a, b) => a.timestamp - b.timestamp)
        .slice(-1000);
    }
    writeVaultToDisk(vault);
  }

  return {
    backfilledCount,
    audits: buildRealSessionAuditsView(vault),
  };
}



