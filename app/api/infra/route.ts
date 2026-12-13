import { unstable_cache } from 'next/cache';
import { sql } from '@/app/lib/db';

export const dynamic = 'force-dynamic';

const OUTPUT_LABELS = ['완속 (30kW 미만)', '30~99kW', '100~199kW', '200kW 이상'];
const DURATION_LABELS = ['1일 미만', '1~7일', '7~30일', '30일 이상'];
const TOP_OPERATORS = 12;

type GroupRow = {
  op: string | null;
  b: number | null;
  total: number;
  bad_count: number;
  g_op: number;
  g_b: number;
};

// 상태가 바뀐 시각부터 지금까지 몇 시간 지났는지 (API 형식 "20261213153000" = 한국 시간)
function hoursSince(v: string | null) {
  if (!v) return null;
  const s = String(v);
  let t: number;
  if (/^\d{14}$/.test(s)) {
    t = Date.UTC(
      +s.slice(0, 4),
      +s.slice(4, 6) - 1,
      +s.slice(6, 8),
      +s.slice(8, 10) - 9,
      +s.slice(10, 12),
      +s.slice(12, 14),
    );
  } else {
    t = new Date(s).getTime();
  }
  if (Number.isNaN(t)) return null;
  return Math.max(0, (Date.now() - t) / 3_600_000);
}

// 시간 → 기간 구간 번호 (0: 1일 미만, 1: 1~7일, 2: 7~30일, 3: 30일 이상)
function durationIndex(h: number) {
  return h < 24 ? 0 : h < 168 ? 1 : h < 720 ? 2 : 3;
}

// 비율 → 퍼센트 글자 (1% 미만은 소수 둘째 자리까지)
function p(v: number) {
  const x = v * 100;
  return x > 0 && x < 1 ? x.toFixed(2) : x.toFixed(1);
}

async function analyze() {
  // ① 전체 / 운영기관별 / 출력별 사용 불가 대수 (한 번에 집계)
  const groups = await sql<GroupRow[]>`
    WITH raw AS (
      SELECT busi_nm::text AS busi_nm, chger_type::text AS t, stat::text AS s,
             CASE WHEN output::text ~ '^[0-9]+([.][0-9]+)?$' THEN output::text::float8 END AS kw
      FROM chargers
      WHERE COALESCE(del_yn::text, 'N') <> 'Y'
    ),
    c AS (
      SELECT COALESCE(NULLIF(TRIM(busi_nm), ''), '미상') AS op,
             CASE
               WHEN kw IS NULL THEN CASE WHEN t IN ('02', '08') THEN 0 ELSE 9 END
               WHEN kw < 30 THEN 0
               WHEN kw < 100 THEN 1
               WHEN kw < 200 THEN 2
               ELSE 3
             END AS b,
             s IN ('1', '4', '5') AS bad
      FROM raw
    )
    SELECT op, b,
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE bad)::int AS bad_count,
           GROUPING(op)::int AS g_op,
           GROUPING(b)::int AS g_b
    FROM c
    GROUP BY GROUPING SETS ((op), (b), ())
  `;

  // ② 사용 불가 충전기의 상태 지속 시간
  const brokenRows = await sql<{ op: string; upd: string | null }[]>`
    SELECT COALESCE(NULLIF(TRIM(busi_nm::text), ''), '미상') AS op,
           stat_upd_dt::text AS upd
    FROM chargers
    WHERE COALESCE(del_yn::text, 'N') <> 'Y'
      AND stat::text IN ('1', '4', '5')
  `;

  // ③ 충전기 전부가 사용 불가인 충전소 수
  const [{ n: allBrokenStations }] = await sql<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM (
      SELECT stat_id
      FROM chargers
      WHERE COALESCE(del_yn::text, 'N') <> 'Y'
      GROUP BY stat_id
      HAVING BOOL_AND(stat::text IN ('1', '4', '5'))
    ) t
  `;

  // ── 집계 정리 ──
  let total = 0;
  let bad = 0;
  const outputs = OUTPUT_LABELS.map((label) => ({ label, total: 0, bad: 0, rate: 0 }));
  const opMap = new Map<string, { total: number; bad: number }>();

  for (const g of groups) {
    if (g.g_op === 1 && g.g_b === 1) {
      total = g.total;
      bad = g.bad_count;
    } else if (g.g_op === 0) {
      opMap.set(g.op ?? '미상', { total: g.total, bad: g.bad_count });
    } else if (g.g_b === 0) {
      const b = Number(g.b);
      if (b >= 0 && b <= 3) {
        outputs[b].total = g.total;
        outputs[b].bad = g.bad_count;
      }
    }
  }
  outputs.forEach((o) => (o.rate = o.total ? o.bad / o.total : 0));

  // 지속 기간 분포
  const durations = DURATION_LABELS.map((label) => ({ label, count: 0 }));
  let unknownDuration = 0;
  const opLong = new Map<string, number>(); // 운영기관별 7일 넘게 방치된 대수
  for (const r of brokenRows) {
    const h = hoursSince(r.upd);
    if (h === null) {
      unknownDuration++;
      continue;
    }
    const i = durationIndex(h);
    durations[i].count++;
    if (i >= 2) opLong.set(r.op, (opLong.get(r.op) ?? 0) + 1);
  }
  const long7 = durations[2].count + durations[3].count;

  // 규모 큰 운영기관 12곳 → 사용 불가율 높은 순
  const operators = [...opMap.entries()]
    .filter(([name]) => name !== '미상')
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, TOP_OPERATORS)
    .map(([name, v]) => ({
      name,
      total: v.total,
      bad: v.bad,
      rate: v.total ? v.bad / v.total : 0,
      long7Share: v.bad ? (opLong.get(name) ?? 0) / v.bad : 0,
    }))
    .sort((a, b) => b.rate - a.rate);

  // ── 🧠 분석 결과 문장 (데이터로 자동 생성) ──
  const insights: string[] = [];

  // 전체
  if (total > 0) {
    insights.push(
      `전국 충전기 ${total.toLocaleString()}대 중 ${bad.toLocaleString()}대(${p(bad / total)}%)를 지금 사용할 수 없어요.`,
    );
  }

  // 급속 vs 완속
  const slow = outputs[0];
  const fastTotal = outputs.slice(1).reduce((n, o) => n + o.total, 0);
  const fastBad = outputs.slice(1).reduce((n, o) => n + o.bad, 0);
  const fastRate = fastTotal ? fastBad / fastTotal : 0;
  if (slow.rate > 0 && fastTotal > 0) {
    insights.push(
      `급속(30kW 이상) 충전기의 사용 불가율은 ${p(fastRate)}%로, 완속(${p(slow.rate)}%)의 약 ${(fastRate / slow.rate).toFixed(1)}배예요.`,
    );
  }

  // 출력 구간 중 가장 높은 곳
  const valid = outputs.filter((o) => o.total >= 100);
  if (valid.length >= 2) {
    const hi = valid.reduce((a, b) => (b.rate > a.rate ? b : a));
    insights.push(`출력 구간별로는 ${hi.label} 충전기가 ${p(hi.rate)}%로 사용 불가율이 가장 높아요.`);
  }

  // 장기 방치
  if (bad > 0) {
    insights.push(
      `사용 불가 충전기 중 ${p(long7 / bad)}%(${long7.toLocaleString()}대)는 7일 넘게 같은 상태로, 수리가 늦어지고 있어요.`,
    );
  }

  // 운영기관: 가장 높은 곳 vs 12곳 평균
  if (operators.length >= 2) {
    const hi = operators[0];
    const sumTotal = operators.reduce((n, o) => n + o.total, 0);
    const sumBad = operators.reduce((n, o) => n + o.bad, 0);
    const avg = sumTotal ? sumBad / sumTotal : 0;
    if (avg > 0) {
      insights.push(
        `규모가 큰 운영기관 ${operators.length}곳 중 ${hi.name}의 사용 불가율이 ${p(hi.rate)}%로 가장 높고, ${operators.length}곳 평균(${p(avg)}%)의 약 ${(hi.rate / avg).toFixed(1)}배예요.`,
      );
    }
  }

  // 전체 사용 불가 충전소
  if (allBrokenStations > 0) {
    insights.push(`충전기 전부를 쓸 수 없는 충전소도 전국에 ${allBrokenStations.toLocaleString()}곳 있어요.`);
  }

  return {
    updatedAt: new Date().toISOString(),
    total,
    bad,
    rate: total ? bad / total : 0,
    allBrokenStations,
    long7,
    outputs,
    durations,
    unknownDuration,
    operators,
    insights,
  };
}

// 전국 53만 대 집계는 무거우니 10분 동안 결과를 저장해 두고 재사용
const getInfra = unstable_cache(analyze, ['infra-v2'], { revalidate: 600 });

// 예: /api/infra → 전국 충전 인프라 분석
export async function GET() {
  try {
    return Response.json(await getInfra());
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502 });
  }
}