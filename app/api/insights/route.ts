import { sql } from '@/app/lib/db';
import { findSigungu } from '@/app/lib/regions';

export const dynamic = 'force-dynamic';

type HourRow = { hour: number; usage: number | null; n: number };
type Latest = {
  collected_at: Date;
  available: number;
  charging: number;
  fast_total: number;
  fast_available: number;
};

// 시각 → 한국 시간(시)
function kstHour(d: Date) {
  return (new Date(d).getUTCHours() + 9) % 24;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const STALE_MS = 30 * 60 * 1000; // 30분 넘게 수집이 없으면 "수집 지연"

// 예: /api/insights?code=41430 → 의왕시 혼잡도 분석·예측·추천
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code') ?? '';
  if (!findSigungu(code)) {
    return Response.json({ error: '알 수 없는 지역 코드예요.' }, { status: 400 });
  }

  try {
    // ① 시간대(0~23시)별 평균 사용률 = 평소 패턴 (최근 14일)
    const hours = await sql<HourRow[]>`
      SELECT
        EXTRACT(HOUR FROM collected_at AT TIME ZONE 'Asia/Seoul')::int AS hour,
        AVG(charging::float / NULLIF(available + charging, 0)) AS usage,
        COUNT(*)::int AS n
      FROM area_snapshots
      WHERE zscode = ${code} AND collected_at > NOW() - INTERVAL '14 days'
      GROUP BY 1
      ORDER BY 1
    `;

    // ② 가장 최근 기록
    const [latest] = await sql<Latest[]>`
      SELECT collected_at, available, charging, fast_total, fast_available
      FROM area_snapshots
      WHERE zscode = ${code}
      ORDER BY collected_at DESC
      LIMIT 1
    `;

    // ③ 분석에 쓴 데이터 양
    const [{ since, points }] = await sql<{ since: Date | null; points: number }[]>`
      SELECT MIN(collected_at) AS since, COUNT(*)::int AS points
      FROM area_snapshots
      WHERE zscode = ${code}
    `;

    const profile: (number | null)[] = Array(24).fill(null);
    for (const h of hours) profile[h.hour] = h.usage === null ? null : Number(h.usage);

    // 기준 시간은 항상 "실제 현재 시각"
    const now = new Date();
    const nowHour = kstHour(now);
    const typicalNow = profile[nowHour];

    if (!latest) {
      return Response.json({
        since, points, nowHour, current: null, typicalNow, status: 'unknown', stale: true,
        predictions: [], profile, quietNext: null, busiest: null, collectedAt: null,
      });
    }

    // 마지막 수집이 30분보다 오래됐는지
    const stale = now.getTime() - new Date(latest.collected_at).getTime() > STALE_MS;

    const busy = latest.available + latest.charging;
    const current = busy > 0 ? latest.charging / busy : null;

    // ④ 상황 판단: 지금 vs 평소 이 시간 (수집이 지연되면 판단 보류)
    let status: 'busy' | 'quiet' | 'normal' | 'unknown' | 'stale' = 'unknown';
    if (stale) {
      status = 'stale';
    } else if (current !== null && typicalNow) {
      const ratio = current / typicalNow;
      status = ratio > 1.15 ? 'busy' : ratio < 0.85 ? 'quiet' : 'normal';
    }

    // ⑤ 예측: 평소 패턴 + (지금 − 평소) 차이를 1시간마다 절반씩 줄여 반영
    //    수집이 지연됐으면 오래된 값은 쓰지 않고 평소 패턴만 사용
    const diff =
      !stale && current !== null && typicalNow !== null ? current - typicalNow : 0;
    const predictions = [1, 2, 3].map((k) => {
      const hour = (nowHour + k) % 24;
      const base = profile[hour];
      return { hour, usage: base === null ? null : clamp(base + diff * 0.5 ** k) };
    });

    // ⑥ 추천: 앞으로 12시간 중 가장 한가한 시간 / 하루 중 가장 붐비는 시간
    let quietNext: { hour: number; usage: number } | null = null;
    for (let k = 1; k <= 12; k++) {
      const hour = (nowHour + k) % 24;
      const u = profile[hour];
      if (u !== null && (quietNext === null || u < quietNext.usage)) quietNext = { hour, usage: u };
    }
    let busiest: { hour: number; usage: number } | null = null;
    profile.forEach((u, hour) => {
      if (u !== null && (busiest === null || u > busiest.usage)) busiest = { hour, usage: u };
    });

    return Response.json({
      since,
      points,
      nowHour,
      current,
      typicalNow,
      status,
      stale,
      predictions,
      profile,
      quietNext,
      busiest,
      collectedAt: latest.collected_at,
    });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502 });
  }
}