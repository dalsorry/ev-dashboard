import { getRegionSummary, type RegionSummary } from '@/app/lib/ev';

export const dynamic = 'force-dynamic';

function StatCard({
  label,
  value,
  color,
}: {
  label: string;
  value: number | string;
  color: string;
}) {
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm">
      <p className="text-sm text-gray-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${color}`}>{value}</p>
    </div>
  );
}

function RegionSection({ data }: { data: RegionSummary }) {
  // 지금 비어 있는 급속충전기가 많은 충전소 TOP 10
  const fastNow = data.stations
    .filter((s) => s.fastAvailable > 0)
    .sort((a, b) => b.fastAvailable - a.fastAvailable || b.maxOutput - a.maxOutput)
    .slice(0, 10);

  const active = data.available + data.charging;
  const usage = active > 0 ? Math.round((data.charging / active) * 100) : 0;

  return (
    <section className="rounded-2xl bg-gray-100 p-5">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-xl font-bold">{data.name}</h2>
        <p className="text-xs text-gray-500">
          갱신:{' '}
          {new Date(data.fetchedAt).toLocaleString('ko-KR', {
            timeZone: 'Asia/Seoul',
          })}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="전체 충전기" value={data.total} color="text-gray-900" />
        <StatCard label="사용 가능" value={data.available} color="text-green-600" />
        <StatCard label="충전 중" value={data.charging} color="text-blue-600" />
        <StatCard label="현재 사용률" value={`${usage}%`} color="text-orange-500" />
      </div>

      <p className="mt-3 text-sm text-gray-600">
        급속충전기 {data.fastTotal}대 중{' '}
        <b className="text-green-600">{data.fastAvailable}대</b> 사용 가능 · 고장/점검{' '}
        {data.unavailable}대
      </p>

      <h3 className="mt-5 mb-2 font-semibold">⚡ 지금 비어 있는 급속충전소</h3>
      <ul className="divide-y rounded-xl bg-white">
        {fastNow.map((s) => (
          <li key={s.statId} className="flex items-center justify-between p-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{s.statNm}</p>
              <p className="truncate text-xs text-gray-500">{s.addr}</p>
            </div>
            <div className="ml-3 shrink-0 text-right">
              <p className="font-bold text-green-600">
                {s.fastAvailable} / {s.fastTotal}대
              </p>
              <p className="text-xs text-gray-500">최대 {s.maxOutput}kW</p>
            </div>
          </li>
        ))}
        {fastNow.length === 0 && (
          <li className="p-3 text-sm text-gray-500">지금 비어 있는 급속충전기가 없어요.</li>
        )}
      </ul>
    </section>
  );
}

export default async function Home() {
  // 두 지역을 동시에(병렬로) 가져오기
  const [uiwang, siheung] = await Promise.all([
    getRegionSummary('uiwang'),
    getRegionSummary('siheung'),
  ]);

  return (
    <main className="min-h-screen bg-gray-50 p-6 text-gray-900 md:p-10">
      <h1 className="text-2xl font-bold md:text-3xl">🔌 전기차 충전소 실시간 현황</h1>
      <p className="mt-1 mb-6 text-sm text-gray-500">
        학교(의왕)와 집(시흥) 주변 충전기 상태 · 공공데이터포털 환경부 API
      </p>
      <div className="grid gap-6 lg:grid-cols-2">
        <RegionSection data={uiwang} />
        <RegionSection data={siheung} />
      </div>
    </main>
  );
}