'use client';

import { useEffect, useState } from 'react';

type Infra = {
  updatedAt: string;
  total: number;
  bad: number;
  rate: number;
  allBrokenStations: number;
  long7: number;
  outputs: { label: string; total: number; bad: number; rate: number }[];
  durations: { label: string; count: number }[];
  unknownDuration: number;
  operators: { name: string; total: number; bad: number; rate: number; long7Share: number }[];
  insights: string[];
};

// 비율 → 퍼센트 (1% 미만은 소수 둘째 자리까지)
const pct = (v: number, d = 1) => {
  const x = v * 100;
  return `${x > 0 && x < 1 ? x.toFixed(2) : x.toFixed(d)}%`;
};

function timeText(iso: string) {
  return new Date(iso).toLocaleTimeString('ko-KR', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// 가로 막대 한 줄
function BarRow({
  label,
  sub,
  value,
  max,
  text,
  color,
}: {
  label: string;
  sub?: string;
  value: number;
  max: number;
  text: string;
  color: string;
}) {
  const w = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div className="flex items-center gap-2 text-sm">
      <div className="w-32 shrink-0 sm:w-44" title={label}>
        <p className="truncate">{label}</p>
        {sub && <p className="truncate text-[11px] text-gray-400">{sub}</p>}
      </div>
      <div className="h-5 flex-1 rounded bg-gray-100">
        <div className={`h-5 rounded ${color}`} style={{ width: `${w}%` }} />
      </div>
      <div className="w-14 shrink-0 text-right font-semibold">{text}</div>
    </div>
  );
}

export default function InfraPanel() {
  const [info, setInfo] = useState<Infra | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    fetch('/api/infra')
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? '분석 실패');
        return json as Infra;
      })
      .then((json) => {
        if (!ignore) setInfo(json);
      })
      .catch((e) => {
        if (!ignore) setError(String(e.message ?? e));
      });
    return () => {
      ignore = true;
    };
  }, []);

  const maxOutputRate = Math.max(0, ...(info?.outputs ?? []).map((o) => o.rate));
  const maxDuration = Math.max(0, ...(info?.durations ?? []).map((d) => d.count));
  const maxOpRate = Math.max(0, ...(info?.operators ?? []).map((o) => o.rate));
  const durationColors = ['bg-yellow-300', 'bg-orange-300', 'bg-orange-500', 'bg-red-600'];

  return (
    <section className="mt-8 rounded-2xl bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold">📊 전국 충전 인프라 분석</h2>
        {info && (
          <p className="text-xs text-gray-500">{timeText(info.updatedAt)} 기준 · 10분마다 갱신</p>
        )}
      </div>
      <p className="mt-1 text-sm text-gray-500">
        운전자에게 보여주는 실시간 상태를 전국 단위로 모아, 충전 인프라의 품질(고장·방치)을 분석했어요
      </p>

      {error ? (
        <p className="mt-3 text-sm text-red-600">⚠️ {error}</p>
      ) : !info ? (
        <p className="mt-3 text-sm text-gray-500">전국 데이터 분석 중… (처음 한 번은 몇 초 걸려요)</p>
      ) : (
        <>
          {/* 요약 카드 */}
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg bg-gray-50 p-3">
              <p className="text-xs text-gray-500">전국 충전기</p>
              <p className="mt-1 text-xl font-bold">{info.total.toLocaleString()}대</p>
            </div>
            <div className="rounded-lg bg-red-50 p-3">
              <p className="text-xs text-gray-500">지금 사용 불가</p>
              <p className="mt-1 text-xl font-bold text-red-600">{info.bad.toLocaleString()}대</p>
              <p className="text-xs text-gray-500">전체의 {pct(info.rate)}</p>
            </div>
            <div className="rounded-lg bg-orange-50 p-3">
              <p className="text-xs text-gray-500">7일 넘게 방치</p>
              <p className="mt-1 text-xl font-bold text-orange-600">{info.long7.toLocaleString()}대</p>
              <p className="text-xs text-gray-500">
                사용 불가 중 {info.bad ? pct(info.long7 / info.bad, 0) : '-'}
              </p>
            </div>
            <div className="rounded-lg bg-gray-50 p-3">
              <p className="text-xs text-gray-500">전체 사용 불가 충전소</p>
              <p className="mt-1 text-xl font-bold">{info.allBrokenStations.toLocaleString()}곳</p>
            </div>
          </div>

          {/* 🧠 분석 결과 */}
          {info.insights.length > 0 && (
            <div className="mt-4 rounded-lg bg-indigo-50 p-4">
              <p className="mb-2 text-sm font-semibold">🧠 분석 결과</p>
              <ul className="list-disc space-y-1 pl-5 text-sm text-gray-700">
                {info.insights.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {/* 출력별 사용 불가율 */}
            <div className="rounded-lg border border-gray-200 p-4">
              <p className="mb-3 text-sm font-semibold">⚡ 출력별 사용 불가율</p>
              <div className="space-y-2">
                {info.outputs.map((o) => (
                  <BarRow
                    key={o.label}
                    label={o.label}
                    sub={`${o.total.toLocaleString()}대 중 ${o.bad.toLocaleString()}대`}
                    value={o.rate}
                    max={maxOutputRate}
                    text={pct(o.rate)}
                    color="bg-red-400"
                  />
                ))}
              </div>
            </div>

            {/* 고장 지속 기간 */}
            <div className="rounded-lg border border-gray-200 p-4">
              <p className="mb-3 text-sm font-semibold">⏳ 사용 불가 상태가 이어진 기간</p>
              <div className="space-y-2">
                {info.durations.map((d, i) => (
                  <BarRow
                    key={d.label}
                    label={d.label}
                    value={d.count}
                    max={maxDuration}
                    text={`${d.count.toLocaleString()}대`}
                    color={durationColors[i]}
                  />
                ))}
              </div>
              {info.unknownDuration > 0 && (
                <p className="mt-2 text-[11px] text-gray-400">
                  기간을 알 수 없는 {info.unknownDuration.toLocaleString()}대 제외
                </p>
              )}
            </div>
          </div>

          {/* 운영기관별 */}
          <div className="mt-4 rounded-lg border border-gray-200 p-4">
            <p className="mb-1 text-sm font-semibold">🏢 운영기관(충전 사업자)별 사용 불가율</p>
            <p className="mb-3 text-xs text-gray-500">충전기 수가 많은 12곳 · 사용 불가율 높은 순</p>
            <div className="space-y-2">
              {info.operators.map((o) => (
                <BarRow
                  key={o.name}
                  label={o.name}
                  sub={`${o.total.toLocaleString()}대 · 7일+ 방치 ${pct(o.long7Share, 0)}`}
                  value={o.rate}
                  max={maxOpRate}
                  text={pct(o.rate)}
                  color="bg-indigo-400"
                />
              ))}
            </div>
          </div>

          <p className="mt-3 text-[11px] text-gray-400">
            사용 불가 = 통신이상·운영중지·점검중 (통신이상은 실제로는 사용 가능할 수도 있음) · 운영기관은 충전소를
            운영하는 사업자이며 충전기 제조사가 아님 · 기간은 마지막 상태 변경 시각 기준
          </p>
        </>
      )}
    </section>
  );
}