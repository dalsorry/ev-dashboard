import { sql } from '@/app/lib/db';
import { REGIONS, getFreshSummary, type RegionKey } from '@/app/lib/ev';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// 4개 지역의 현재 상태를 DB에 한 줄씩 저장
export async function GET(request: Request) {
  // 아무나 호출하지 못하게 비밀번호 확인
  const url = new URL(request.url);
  const secret =
    url.searchParams.get('secret') ??
    request.headers.get('authorization')?.replace('Bearer ', '');
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }

  // 테이블이 없으면 만들기 (처음 한 번만 실제로 만들어짐)
  await sql`
    CREATE TABLE IF NOT EXISTS snapshots (
      id SERIAL PRIMARY KEY,
      region TEXT NOT NULL,
      collected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      total INT NOT NULL,
      available INT NOT NULL,
      charging INT NOT NULL,
      unavailable INT NOT NULL,
      fast_total INT NOT NULL,
      fast_available INT NOT NULL
    )
  `;

  const keys = Object.keys(REGIONS) as RegionKey[];
  const results = await Promise.allSettled(keys.map((k) => getFreshSummary(k)));

  const saved: string[] = [];
  const errors: string[] = [];

  for (let i = 0; i < keys.length; i++) {
    const r = results[i];
    if (r.status === 'fulfilled') {
      const s = r.value;
      await sql`
        INSERT INTO snapshots
          (region, total, available, charging, unavailable, fast_total, fast_available)
        VALUES
          (${keys[i]}, ${s.total}, ${s.available}, ${s.charging}, ${s.unavailable},
           ${s.fastTotal}, ${s.fastAvailable})
      `;
      saved.push(`${s.name}: 충전 중 ${s.charging} / 사용 가능 ${s.available}`);
    } else {
      errors.push(`${keys[i]}: ${String(r.reason)}`);
    }
  }

  return Response.json({ time: new Date().toISOString(), saved, errors });
}