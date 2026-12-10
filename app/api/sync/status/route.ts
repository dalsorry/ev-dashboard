import { sql } from '@/app/lib/db';
import { isAuthorized } from '@/app/lib/auth';
import { ensureTables } from '@/app/lib/schema';
import { fetchStatusPage, PAGE_SIZE, type ApiStatus } from '@/app/lib/evapi';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  await ensureTables();

  // ① 최근 10분간 상태가 바뀐 전국 충전기 받기 (보통 2페이지)
  const all: ApiStatus[] = [];
  for (let page = 1; page <= 5; page++) {
    const { items, totalCount } = await fetchStatusPage(10, page);
    all.push(...items);
    if (items.length < PAGE_SIZE || all.length >= totalCount) break;
  }

  // 같은 충전기가 여러 번 나오면 가장 최신 것만
  const latest = new Map<string, string[]>();
  for (const s of all) {
    if (!s.statId || !s.chgerId) continue;
    const key = `${s.statId}-${s.chgerId}`;
    const prev = latest.get(key);
    const upd = s.statUpdDt ?? '';
    if (!prev || upd >= prev[3]) latest.set(key, [s.statId, s.chgerId, s.stat ?? '', upd]);
  }
  const values = [...latest.values()];

  // ② DB의 충전기 상태 갱신 (더 최신일 때만)
  let updated = 0;
  for (let i = 0; i < values.length; i += 2000) {
    const chunk = values.slice(i, i + 2000);
    const result = await sql`
      UPDATE chargers AS c
      SET stat = v.stat, stat_upd_dt = v.upd, synced_at = NOW()
      FROM (VALUES ${sql(chunk as any)}) AS v(stat_id, chger_id, stat, upd)
      WHERE c.stat_id = v.stat_id
        AND c.chger_id = v.chger_id
        AND c.stat_upd_dt <= v.upd
    `;
    updated += result.count;
  }

  // ③ 전국 시·군·구별 사용률 기록 (API 호출 없이 DB에서 계산)
  const snap = await sql`
    INSERT INTO area_snapshots
      (zscode, collected_at, total, available, charging, unavailable, fast_total, fast_available)
    SELECT
      zscode,
      date_trunc('minute', NOW()),
      COUNT(*),
      COUNT(*) FILTER (WHERE stat = '2'),
      COUNT(*) FILTER (WHERE stat = '3'),
      COUNT(*) FILTER (WHERE stat IN ('1', '4', '5')),
      COUNT(*) FILTER (WHERE output >= 50 OR (output = 0 AND chger_type NOT IN ('02', '08'))),
      COUNT(*) FILTER (WHERE stat = '2'
        AND (output >= 50 OR (output = 0 AND chger_type NOT IN ('02', '08'))))
    FROM chargers
    WHERE del_yn IS DISTINCT FROM 'Y' AND zscode <> ''
    GROUP BY zscode
    ON CONFLICT DO NOTHING
  `;

  return Response.json({
    time: new Date().toISOString(),
    received: all.length,
    updated,
    areas: snap.count,
  });
}