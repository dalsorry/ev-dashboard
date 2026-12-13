import { sql } from '@/app/lib/db';
import { findSigungu } from '@/app/lib/regions';

export const dynamic = 'force-dynamic';

const LONG_HOURS = 24; // 24시간 넘게 이상 상태면 "장기 고장 의심"

type Row = {
  stat_id: string;
  stat_nm: string;
  addr: string;
  lat: number;
  lng: number;
  stat: string;
  upd: string | null;
};

type Key = 'comm' | 'stop' | 'check';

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

// 예: /api/broken?code=41430 → 의왕시 고장·점검 의심 충전기
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code') ?? '';
  if (!findSigungu(code)) {
    return Response.json({ error: '알 수 없는 지역 코드예요.' }, { status: 400 });
  }

  try {
    // 통신이상(1) · 운영중지(4) · 점검중(5) 충전기
    const rows = await sql<Row[]>`
      SELECT stat_id, stat_nm, addr, lat::float8 AS lat, lng::float8 AS lng,
             stat::text AS stat, stat_upd_dt::text AS upd
      FROM chargers
      WHERE zscode = ${code}
        AND COALESCE(del_yn::text, 'N') <> 'Y'
        AND stat::text IN ('1', '4', '5')
    `;

    // 충전소별 전체 대수
    const totals = await sql<{ stat_id: string; total: number }[]>`
      SELECT stat_id, COUNT(*)::int AS total
      FROM chargers
      WHERE zscode = ${code} AND COALESCE(del_yn::text, 'N') <> 'Y'
      GROUP BY stat_id
    `;
    const totalMap = new Map(totals.map((t) => [t.stat_id, t.total]));
    const totalChargers = totals.reduce((n, t) => n + t.total, 0);

    const counts: Record<Key, number> = { comm: 0, stop: 0, check: 0 };
    let longTermChargers = 0;

    type St = {
      statId: string;
      statNm: string;
      addr: string;
      lat: number;
      lng: number;
      total: number;
      broken: number;
      comm: number;
      stop: number;
      check: number;
      hours: number | null;
    };
    const map = new Map<string, St>();

    for (const r of rows) {
      const key: Key = r.stat === '1' ? 'comm' : r.stat === '4' ? 'stop' : 'check';
      counts[key]++;

      let st = map.get(r.stat_id);
      if (!st) {
        st = {
          statId: r.stat_id,
          statNm: r.stat_nm,
          addr: r.addr,
          lat: Number(r.lat),
          lng: Number(r.lng),
          total: totalMap.get(r.stat_id) ?? 0,
          broken: 0,
          comm: 0,
          stop: 0,
          check: 0,
          hours: null,
        };
        map.set(r.stat_id, st);
      }
      st.broken++;
      st[key]++;

      const h = hoursSince(r.upd);
      if (h !== null && h >= LONG_HOURS) longTermChargers++;
      if (h !== null && (st.hours === null || h > st.hours)) st.hours = h;
    }

    const stations = [...map.values()]
      .map((s) => ({
        ...s,
        allBroken: s.total > 0 && s.broken >= s.total,
        longTerm: (s.hours ?? 0) >= LONG_HOURS,
      }))
      // 전부 사용 불가 → 장기 고장 → 고장 대수 많은 순
      .sort(
        (a, b) =>
          Number(b.allBroken) - Number(a.allBroken) ||
          Number(b.longTerm) - Number(a.longTerm) ||
          b.broken - a.broken,
      );

    return Response.json({
      totalChargers,
      brokenTotal: rows.length,
      counts,
      longTermChargers,
      allBrokenStations: stations.filter((s) => s.allBroken).length,
      stations,
    });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502 });
  }
}