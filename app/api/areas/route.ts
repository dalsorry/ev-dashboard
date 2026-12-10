import { sql } from '@/app/lib/db';
import { findSigungu } from '@/app/lib/regions';

export const dynamic = 'force-dynamic';

// 예: /api/areas?codes=41430,41390 → 지역별 최신 사용률
export async function GET(request: Request) {
  const param = new URL(request.url).searchParams.get('codes') ?? '';
  const codes = param
    .split(',')
    .filter((c) => findSigungu(c))
    .slice(0, 12);
  if (codes.length === 0) return Response.json([]);

  try {
    const rows = await sql`
      SELECT DISTINCT ON (zscode) *
      FROM area_snapshots
      WHERE zscode IN ${sql(codes)}
      ORDER BY zscode, collected_at DESC
    `;
    return Response.json(rows);
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502 });
  }
}