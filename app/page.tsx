import StationExplorer from '@/app/components/StationExplorer';

export default function Home() {
  return (
    <main className="min-h-screen bg-gray-50 p-6 text-gray-900 md:p-10">
      <h1 className="text-2xl font-bold md:text-3xl">🔌 전기차 충전소 실시간 현황</h1>
      <p className="mt-1 mb-6 text-sm text-gray-500">
        전국 약 53만 대 충전기 상태를 10분마다 수집 · 내 지역을 즐겨찾기하고 빈 충전기를 찾아보세요 ·
        공공데이터포털 환경부 API
      </p>
      <StationExplorer />
    </main>
  );
}