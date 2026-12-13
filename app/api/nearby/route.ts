import { sql } from '@/app/lib/db';

export const dynamic = 'force-dynamic';

const RADIUS_KM = 10;

type Row = {
  stat_id: string;
  stat_nm: string;
  addr: string;
  zscode: string;
  lat: number;
  lng: number;
  total: number;
  available: number;
  fast_total: number;
  fast_available: number;
  max_output: number;
};

// 두 좌표 사이 거리(km)
function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// 예: /api/nearby?lat=37.34&lng=126.97 → 내 주변 10km 빈 급속충전소 TOP 5
export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const lat = Number(p.get('lat'));
  const lng = Number(p.get('lng'));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 33 || lat > 39 || lng < 124 || lng > 132) {
    return Response.json({ error: '국내 위치에서만 찾을 수 있어요.' }, { status: 400 });
  }

  try {
    // 내 위치 주변 사각형 범위(약 10km) 안의 충전소별 집계
    const rows = await sql<Row[]>`
      WITH c AS (
        SELECT stat_id, stat_nm, addr, zscode::text AS zscode,
               lat::float8 AS lat, lng::float8 AS lng, stat::text AS stat,
               CASE WHEN output::text ~ '^[0-9]+([.][0-9]+)?$' THEN output::text::float8 END AS kw,
               chger_type::text AS chger_type
        FROM chargers
        WHERE COALESCE(del_yn::text, 'N') <> 'Y'
          AND lat::float8 BETWEEN ${lat - 0.09} AND ${lat + 0.09}
          AND lng::float8 BETWEEN ${lng - 0.11} AND ${lng + 0.11}
      ),
      f AS (
        SELECT *,
          CASE WHEN kw IS NOT NULL THEN kw >= 50 ELSE chger_type NOT IN ('02', '08') END AS fast
        FROM c
      )
      SELECT stat_id,
             MAX(stat_nm) AS stat_nm,
             MAX(addr) AS addr,
             MAX(zscode) AS zscode,
             AVG(lat) AS lat,
             AVG(lng) AS lng,
             COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE stat = '2')::int AS available,
             COUNT(*) FILTER (WHERE fast)::int AS fast_total,
             COUNT(*) FILTER (WHERE fast AND stat = '2')::int AS fast_available,
             COALESCE(MAX(kw), 0) AS max_output
      FROM f
      GROUP BY stat_id
    `;

    const stations = rows
      .map((r) => {
        const sLat = Number(r.lat);
        const sLng = Number(r.lng);
        return {
          statId: r.stat_id,
          statNm: r.stat_nm,
          addr: r.addr,
          zscode: r.zscode,
          lat: sLat,
          lng: sLng,
          total: r.total,
          available: r.available,
          fastTotal: r.fast_total,
          fastAvailable: r.fast_available,
          maxOutput: Number(r.max_output),
          distanceKm: distanceKm(lat, lng, sLat, sLng),
        };
      })
      .filter((s) => s.fastAvailable > 0 && s.distanceKm <= RADIUS_KM)
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 5);

    return Response.json({ radiusKm: RADIUS_KM, stations });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502 });
  }
}