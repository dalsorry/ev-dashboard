import { getAreaFromDb } from '@/app/lib/area';
import { findSigungu } from '@/app/lib/regions';

export const dynamic = 'force-dynamic';

// 예: /api/stations?code=41430 → 의왕시 충전소 목록 (DB에서)
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code') ?? '';
  const found = findSigungu(code);
  if (!found) {
    return Response.json({ error: '알 수 없는 지역 코드예요.' }, { status: 400 });
  }

  try {
    const data = await getAreaFromDb(code, `${found.sido.name} ${found.sigungu.name}`);
    return Response.json(data);
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502 });
  }
}