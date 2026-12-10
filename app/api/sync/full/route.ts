import { sql } from '@/app/lib/db';
import { isAuthorized } from '@/app/lib/auth';
import { ensureTables } from '@/app/lib/schema';
import { fetchInfoPage, PAGE_SIZE } from '@/app/lib/evapi';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Row = Record<string, string | number | boolean | null>;

// 예: /api/sync/full?zcode=41&page=1 → 경기도 1페이지 저장
export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }
  const url = new URL(request.url);
  const zcode = url.searchParams.get('zcode') ?? '';
  const page = Number(url.searchParams.get('page') ?? '1') || 1;
  if (!/^\d{2}$/.test(zcode)) {
    return Response.json({ error: 'zcode(시·도 코드 2자리)가 필요해요' }, { status: 400 });
  }

  await ensureTables();
  const { items, totalCount } = await fetchInfoPage(zcode, page);

  // 같은 충전기가 두 번 나오면 하나만 남기기
  const map = new Map<string, Row>();
  for (const c of items) {
    if (!c.statId || !c.chgerId) continue;
    map.set(`${c.statId}-${c.chgerId}`, {
      stat_id: c.statId,
      chger_id: c.chgerId,
      zscode: c.zscode ?? '',
      stat_nm: c.statNm ?? '',
      addr: c.addr ?? '',
      addr_detail: (c.addrDetail ?? '').trim(),
      location: (c.location ?? '').trim(),
      lat: Number(c.lat) || null,
      lng: Number(c.lng) || null,
      use_time: c.useTime ?? '',
      busi_nm: c.busiNm ?? '',
      output: Number(c.output) || 0,
      chger_type: c.chgerType ?? '',
      parking_free: c.parkingFree === 'Y',
      floor_type: c.floorType ?? '',
      floor_num: c.floorNum ?? '',
      stat: c.stat ?? '',
      stat_upd_dt: c.statUpdDt ?? '',
      del_yn: c.delYn ?? 'N',
    });
  }
  const rows = [...map.values()];

  // 1,000줄씩 나눠서 저장 (이미 있으면 갱신, 상태는 더 최신일 때만 덮어쓰기)
  for (let i = 0; i < rows.length; i += 1000) {
    const chunk = rows.slice(i, i + 1000);
    await sql`
      INSERT INTO chargers ${sql(chunk)}
      ON CONFLICT (stat_id, chger_id) DO UPDATE SET
        zscode = EXCLUDED.zscode,
        stat_nm = EXCLUDED.stat_nm,
        addr = EXCLUDED.addr,
        addr_detail = EXCLUDED.addr_detail,
        location = EXCLUDED.location,
        lat = EXCLUDED.lat,
        lng = EXCLUDED.lng,
        use_time = EXCLUDED.use_time,
        busi_nm = EXCLUDED.busi_nm,
        output = EXCLUDED.output,
        chger_type = EXCLUDED.chger_type,
        parking_free = EXCLUDED.parking_free,
        floor_type = EXCLUDED.floor_type,
        floor_num = EXCLUDED.floor_num,
        del_yn = EXCLUDED.del_yn,
        stat = CASE WHEN EXCLUDED.stat_upd_dt >= chargers.stat_upd_dt
                    THEN EXCLUDED.stat ELSE chargers.stat END,
        stat_upd_dt = GREATEST(EXCLUDED.stat_upd_dt, chargers.stat_upd_dt),
        synced_at = NOW()
    `;
  }

  return Response.json({
    zcode,
    page,
    saved: rows.length,
    totalCount,
    hasMore: page * PAGE_SIZE < totalCount,
  });
}