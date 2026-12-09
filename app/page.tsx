import { sql } from '@/app/lib/db';
import { REGIONS, type RegionKey } from '@/app/lib/ev';
import StationExplorer from '@/app/components/StationExplorer';

export const dynamic = 'force-dynamic';

type Snapshot = {
  region: RegionKey;
  collected_at: Date;
  total: number;
  available: number;
  charging: number;
  unavailable: number;
  fast_total: number;
  fast_available: number;
};

// 지역별로 가장 최근에 저장된 데이터 1줄씩
async function getLatestSnapshots(): Promise<Snapshot[]> {
  try {
    return await sql<Snapshot[]>`
      SELECT DISTINCT ON (region) *
      FROM snapshots
      ORDER BY region, collected_at DESC
    `;
  } catch {
    return [];
  }
}

function RegionCard({ name, s }: { name: string; s?: Snapshot }) {
  if (!s) {
    return (
      <div className="rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold">{name}</h2>
        <p className="mt-2 text-sm text-gray-500">아직 저장된 데이터가 없어요.</p>
      </div>
    );
  }

  const active = s.available + s.charging;
  const usage = active > 0 ? Math.round((s.charging / active) * 100) : 0;

  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm">
      <div className="flex items-baseline justify-between">
        <h2 className="text-lg font-bold">{name}</h2>
        <span className="text-2xl font-bold text-orange-500">{usage}%</span>
      </div>
      <p className="text-xs text-gray-500">현재 사용률</p>

      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-lg bg-blue-50 p-2">
          <p className="text-gray-500">충전 중</p>
          <p className="text-lg font-bold text-blue-600">{s.charging.toLocaleString()}</p>
        </div>
        <div className="rounded-lg bg-green-50 p-2">
          <p className="text-gray-500">사용 가능</p>
          <p className="text-lg font-bold text-green-600">{s.available.toLocaleString()}</p>
        </div>
      </div>

      <p className="mt-3 text-sm text-gray-600">
        ⚡ 급속 <b className="text-green-600">{s.fast_available}</b> / {s.fast_total}대 사용 가능
      </p>
      <p className="mt-1 text-xs text-gray-400">
        전체 {s.total.toLocaleString()}대 · 고장/점검 {s.unavailable}대 · 갱신{' '}
        {new Date(s.collected_at).toLocaleTimeString('ko-KR', {
          timeZone: 'Asia/Seoul',
          hour: '2-digit',
          minute: '2-digit',
        })}
      </p>
    </div>
  );
}

export default async function Home() {
  const snapshots = await getLatestSnapshots();
  const byRegion = new Map(snapshots.map((s) => [s.region, s]));

  return (
    <main className="min-h-screen bg-gray-50 p-6 text-gray-900 md:p-10">
      <h1 className="text-2xl font-bold md:text-3xl">🔌 전기차 충전소 실시간 현황</h1>
      <p className="mt-1 mb-6 text-sm text-gray-500">
        학교(의왕) · 집(시흥) · 송도 · 강남 충전기 상태를 15분마다 수집 · 공공데이터포털 환경부 API
      </p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(Object.keys(REGIONS) as RegionKey[]).map((key) => (
          <RegionCard key={key} name={REGIONS[key].name} s={byRegion.get(key)} />
        ))}
      </div>

      <StationExplorer />
    </main>
  );
}