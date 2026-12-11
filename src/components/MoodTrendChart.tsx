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
import type {
  DailyConversationSummary,
  SpokenLanguage,
} from "../types/assistant";

interface MoodTrendChartProps {
  summaries: DailyConversationSummary[];
  language: SpokenLanguage;
  patientName: string;
}

interface ChartPoint {
  date: string;
  shortDate: string;
  thaiDateLabel: string;
  moodScore: number;
  moodLabel: string;
  moodOrWellbeing: string;
  sessionCount: number;
  messageCount: number;
}

const MOOD_TICK_TH: Record<number, string> = {
  1: "1 · กังวลมาก",
  2: "2 · สับสน/ซึม",
  3: "3 · ปกติ",
  4: "4 · สบายใจ",
  5: "5 · แจ่มใสมาก",
};

const MOOD_TICK_EN: Record<number, string> = {
  1: "1 · Distressed",
  2: "2 · Uneasy",
  3: "3 · Neutral",
  4: "4 · Content",
  5: "5 · Cheerful",
};

function formatShortDate(dateIso: string, language: SpokenLanguage): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  if (!y || !m || !d) return dateIso;
  const noonUtc = new Date(Date.UTC(y, m - 1, d, 5, 0, 0));
  return new Intl.DateTimeFormat(language === "en" ? "en-US" : "th-TH", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
  }).format(noonUtc);
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ChartPoint }>;
  language: SpokenLanguage;
}

function MoodTooltip({ active, payload, language }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0].payload;
  const isEn = language === "en";

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm max-w-[260px] space-y-1">
      <p className="text-xs font-semibold text-slate-900">
        {isEn ? pt.shortDate : pt.thaiDateLabel}
      </p>
      <p className="text-xs font-semibold text-rose-600 tabular-nums">
        {isEn ? "Mood Score" : "ระดับอารมณ์"}: {pt.moodScore}/5 · {pt.moodLabel}
      </p>
      <p className="text-[11px] text-slate-600 leading-relaxed">
        {pt.moodOrWellbeing}
      </p>
      <p className="text-[11px] text-slate-400 tabular-nums">
        {isEn
          ? `${pt.sessionCount} chats · ${pt.messageCount} messages`
          : `สนทนา ${pt.sessionCount} ครั้ง · ${pt.messageCount} ข้อความ`}
      </p>
    </div>
  );
}

export function MoodTrendChart({
  summaries,
  language,
  patientName,
}: MoodTrendChartProps) {
  const isEn = language === "en";

  const chartData: ChartPoint[] = summaries
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14)
    .map((item) => ({
      date: item.date,
      shortDate: formatShortDate(item.date, language),
      thaiDateLabel: item.thaiDateLabel,
      moodScore: item.moodScore ?? 3,
      moodLabel: item.moodLabel || (isEn ? "Steady" : "ปกติ"),
      moodOrWellbeing: item.moodOrWellbeing,
      sessionCount: item.sessionCount,
      messageCount: item.messageCount,
    }));

  const averageScore =
    chartData.length > 0
      ? (
          chartData.reduce((sum, d) => sum + d.moodScore, 0) / chartData.length
        ).toFixed(1)
      : "-";
  const latestPoint = chartData[chartData.length - 1];

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900">
            {isEn
              ? `Daily Emotional Wellbeing Trend · ${patientName}`
              : `แนวโน้มสภาวะทางอารมณ์รายวัน · ${patientName}`}
          </h2>
          <p className="text-xs text-slate-500">
            {isEn
              ? "AI emotional assessment (1 = distressed to 5 = cheerful) across daily conversations"
              : "วิเคราะห์โดย AI จากบทสนทนาแต่ละวัน (ระดับ 1 กังวลมาก ถึง 5 แจ่มใสมาก) เพื่อดูภาพรวมสุขภาพจิตใจ"}
          </p>
        </div>

        <div className="flex items-center gap-6 shrink-0 text-left">
          <div>
            <p className="text-[11px] text-slate-500">
              {isEn ? "Avg Mood" : "คะแนนเฉลี่ย"}
            </p>
            <p className="text-sm font-semibold text-slate-900 tabular-nums">
              {averageScore === "-" ? "-" : `${averageScore}/5`}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">
              {isEn ? "Latest Day" : "วันล่าสุด"}
            </p>
            <p className="text-sm font-semibold text-rose-600 tabular-nums">
              {latestPoint
                ? `${latestPoint.moodScore}/5 · ${latestPoint.moodLabel}`
                : "-"}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">
              {isEn ? "Days Logged" : "จำนวนวัน"}
            </p>
            <p className="text-sm font-semibold text-slate-900 tabular-nums">
              {chartData.length} {isEn ? "days" : "วัน"}
            </p>
          </div>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="h-[200px] flex items-center justify-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500 text-center px-4">
          {isEn
            ? "No daily mood data yet. Start a conversation to view emotional trends over time."
            : "ยังไม่มีข้อมูลกราฟอารมณ์ เมื่อเริ่มสนทนากับน้องอุ่นใจ ระบบจะวิเคราะห์และแสดงแนวโน้มรายวันให้อัตโนมัติ"}
        </div>
      ) : (
        <div className="w-full h-[230px] min-w-0">
          <ResponsiveContainer width="100%" height={230} minWidth={240}>
            <LineChart
              data={chartData}
              margin={{ top: 10, right: 16, left: 6, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#e2e8f0"
              />
              <XAxis
                dataKey="shortDate"
                tick={{ fontSize: 11, fill: "#64748b" }}
                axisLine={{ stroke: "#cbd5e1" }}
                tickLine={false}
              />
              <YAxis
                domain={[1, 5]}
                ticks={[1, 2, 3, 4, 5]}
                width={94}
                tickFormatter={(val: number) =>
                  (isEn ? MOOD_TICK_EN[val] : MOOD_TICK_TH[val]) || String(val)
                }
                tick={{ fontSize: 11, fill: "#64748b" }}
                axisLine={false}
                tickLine={false}
              />
              <ReferenceLine y={3} stroke="#cbd5e1" strokeDasharray="4 4" />
              <Tooltip
                content={<MoodTooltip language={language} />}
              />
              <Line
                type="monotone"
                dataKey="moodScore"
                stroke="#e11d48"
                strokeWidth={2.5}
                dot={{
                  r: 4.5,
                  fill: "#e11d48",
                  stroke: "#ffffff",
                  strokeWidth: 2,
                }}
                activeDot={{
                  r: 6.5,
                  fill: "#be123c",
                  stroke: "#ffffff",
                  strokeWidth: 2,
                }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
