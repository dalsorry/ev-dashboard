'use client';

import { useEffect, useState } from 'react';
import type { AreaSummary, StationDetail } from '@/app/lib/area';

type Insight = {
  since: string | null;
  points: number;
  nowHour: number;
  current: number | null;
  typicalNow: number | null;
  status: 'busy' | 'quiet' | 'normal' | 'unknown' | 'stale';
  stale: boolean;
  predictions: { hour: number; usage: number | null }[];
  profile: (number | null)[];
  quietNext: { hour: number; usage: number } | null;
  busiest: { hour: number; usage: number } | null;
  collectedAt: string | null;
};

const STATUS = {
  busy: { text: '평소보다 붐벼요', cls: 'bg-red-100 text-red-700' },
  quiet: { text: '평소보다 한가해요', cls: 'bg-green-100 text-green-700' },
  normal: { text: '평소와 비슷해요', cls: 'bg-gray-100 text-gray-700' },
  unknown: { text: '비교할 데이터가 부족해요', cls: 'bg-gray-100 text-gray-500' },
  stale: { text: '⏳ 수집 지연 · 최신 값이 아니에요', cls: 'bg-yellow-100 text-yellow-800' },
};

const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? '-' : `${Math.round(v * 100)}%`;

function timeText(iso: string) {
  return new Date(iso).toLocaleTimeString('ko-KR', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// 지금 가기 좋은 급속충전소 점수: 빈 급속 대수 + 빈자리 비율 + 출력 + 주차 무료
function scoreStation(s: StationDetail) {
  const ratio = s.fastTotal > 0 ? s.fastAvailable / s.fastTotal : 0;
  return (
    Math.min(s.fastAvailable, 5) * 10 +
    ratio * 30 +
    Math.min(s.maxOutput, 200) / 10 +
    (s.parkingFree ? 5 : 0)
  );
}

export default function InsightPanel({
  code,
  data,
  onSelect,
}: {
  code: string;
  data: AreaSummary | null;
  onSelect: (s: StationDetail) => void;
}) {
  const [insight, setInsight] = useState<Insight | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    setInsight(null);
    setError('');
    fetch(`/api/insights?code=${code}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? '분석 실패');
        return json as Insight;
      })
      .then((json) => {
        if (!ignore) setInsight(json);
      })
      .catch((e) => {
        if (!ignore) setError(String(e.message ?? e));
      });
    return () => {
      ignore = true;
    };
  }, [code]);

  // 추천 급속충전소 TOP 3
  const top3 = (data?.stations ?? [])
    .filter((s) => s.fastAvailable > 0 && s.lat && s.lng)
    .map((s) => ({ s, score: scoreStation(s) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const profile = insight?.profile ?? [];
  const maxUsage = Math.max(0.01, ...profile.map((v) => v ?? 0));
  const predHours = new Set((insight?.predictions ?? []).map((p) => p.hour));

  return (
    <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold">🧠 지능 분석 {data ? `· ${data.name}` : ''}</h3>
        {insight?.since && (
          <p className="text-xs text-gray-500">
            {new Date(insight.since).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}부터
            10분마다 수집한 기록 {insight.points.toLocaleString()}개 분석
          </p>
        )}
      </div>

      {error ? (
        <p className="mt-2 text-sm text-red-600">⚠️ {error}</p>
      ) : !insight ? (
        <p className="mt-2 text-sm text-gray-500">분석 중…</p>
      ) : insight.points < 6 ? (
        <p className="mt-2 text-sm text-gray-500">이 지역은 아직 데이터를 쌓는 중이에요.</p>
      ) : (
        <>
          {/* 요약 카드 4개 */}
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg bg-white p-3 shadow-sm">
              <p className="text-xs text-gray-500">지금 상황 ({insight.nowHour}시)</p>
              <p
                className={`mt-1 text-2xl font-bold ${insight.stale ? 'text-gray-400' : 'text-blue-600'}`}
              >
                {pct(insight.current)}
              </p>
              <p className="text-xs text-gray-500">평소 이 시간 {pct(insight.typicalNow)}</p>
              {insight.collectedAt && (
                <p className="text-xs text-gray-400">마지막 수집 {timeText(insight.collectedAt)}</p>
              )}
              <span
                className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[insight.status].cls}`}
              >
                {STATUS[insight.status].text}
              </span>
            </div>

            <div className="rounded-lg bg-white p-3 shadow-sm">
              <p className="text-xs text-gray-500">🔮 사용률 예측</p>
              <ul className="mt-1 space-y-0.5 text-sm">
                {insight.predictions.map((p, i) => (
                  <li key={p.hour} className="flex justify-between">
                    <span className="text-gray-600">
                      {i + 1}시간 뒤 ({p.hour}시)
                    </span>
                    <b className="text-orange-500">{pct(p.usage)}</b>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg bg-white p-3 shadow-sm">
              <p className="text-xs text-gray-500">✅ 추천 방문 시간</p>
              {insight.quietNext ? (
                <>
                  <p className="mt-1 text-2xl font-bold text-green-600">{insight.quietNext.hour}시</p>
                  <p className="text-xs text-gray-500">
                    앞으로 12시간 중 가장 한가해요 (평소 {pct(insight.quietNext.usage)})
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-gray-500">데이터 부족</p>
              )}
            </div>

            <div className="rounded-lg bg-white p-3 shadow-sm">
              <p className="text-xs text-gray-500">⛔ 피하면 좋은 시간</p>
              {insight.busiest ? (
                <>
                  <p className="mt-1 text-2xl font-bold text-red-500">{insight.busiest.hour}시</p>
                  <p className="text-xs text-gray-500">
                    하루 중 가장 붐벼요 (평소 {pct(insight.busiest.usage)})
                  </p>
                </>
              ) : (
                <p className="mt-1 text-sm text-gray-500">데이터 부족</p>
              )}
            </div>
          </div>

          {/* 시간대별 평균 사용률 그래프 */}
          <div className="mt-4 rounded-lg bg-white p-3 shadow-sm">
            <p className="mb-2 text-sm font-semibold">시간대별 평균 사용률</p>
            <div className="flex h-36 items-end gap-[3px]">
              {profile.map((v, h) => {
                const isNow = h === insight.nowHour;
                const isPred = predHours.has(h);
                const color = isNow ? 'bg-blue-600' : isPred ? 'bg-orange-400' : 'bg-blue-200';
                return (
                  <div key={h} className="flex h-full flex-1 flex-col justify-end" title={`${h}시: ${pct(v)}`}>
                    <div
                      className={`w-full rounded-t ${v === null ? 'bg-gray-200' : color}`}
                      style={{ height: v === null ? '2px' : `${Math.max(3, (v / maxUsage) * 100)}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-1 flex gap-[3px] text-[10px] text-gray-400">
              {profile.map((_, h) => (
                <span key={h} className="flex-1 text-center">
                  {h % 3 === 0 ? h : ''}
                </span>
              ))}
            </div>
            <p className="mt-2 text-xs text-gray-500">
              <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-blue-600" />지금
              <span className="mr-1 ml-3 inline-block h-2 w-2 rounded-sm bg-orange-400" />예측 구간
              <span className="mr-1 ml-3 inline-block h-2 w-2 rounded-sm bg-blue-200" />평소
              <span className="mr-1 ml-3 inline-block h-2 w-2 rounded-sm bg-gray-200" />기록 없음
            </p>
          </div>
        </>
      )}

      {/* 지금 가기 좋은 급속충전소 TOP 3 */}
      {top3.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold">⚡ 지금 가기 좋은 급속충전소 TOP 3</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {top3.map(({ s }, i) => (
              <button
                key={s.statId}
                onClick={() => onSelect(s)}
                className="rounded-lg bg-white p-3 text-left shadow-sm transition hover:shadow-md"
              >
                <p className="text-xs font-bold text-indigo-600">{i + 1}위</p>
                <p className="truncate font-semibold">{s.statNm}</p>
                <p className="text-xs text-gray-500">
                  빈 급속 {s.fastAvailable}/{s.fastTotal}대 · 최대 {s.maxOutput}kW
                  {s.parkingFree ? ' · 주차 무료' : ''}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="mt-3 text-[11px] text-gray-400">
        예측 방법: 같은 시간대의 평균 사용률에, 지금이 평소와 다른 만큼을 1시간마다 절반씩 줄여 반영 ·
        추천 점수: 빈 급속 대수 + 빈자리 비율 + 충전 출력 + 주차 무료
      </p>
    </div>
  );
}