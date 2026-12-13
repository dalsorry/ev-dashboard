'use client';

import { useState } from 'react';

export type BrokenStation = {
  statId: string;
  statNm: string;
  addr: string;
  lat: number;
  lng: number;
  total: number;
  broken: number;
  comm: number;
  stop: number;
  check: number;
  hours: number | null;
  allBroken: boolean;
  longTerm: boolean;
};

export type BrokenInfo = {
  totalChargers: number;
  brokenTotal: number;
  counts: { comm: number; stop: number; check: number };
  longTermChargers: number;
  allBrokenStations: number;
  stations: BrokenStation[];
};

// "통신이상 2 · 점검중 1"
export function brokenParts(s: { comm: number; stop: number; check: number }) {
  return [
    s.comm ? `통신이상 ${s.comm}` : '',
    s.stop ? `운영중지 ${s.stop}` : '',
    s.check ? `점검중 ${s.check}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function durationText(h: number) {
  if (h < 1) return '1시간 이내';
  if (h < 24) return `약 ${Math.round(h)}시간째`;
  if (h < 24 * 30) return `약 ${Math.round(h / 24)}일째`;
  return '30일 넘게';
}

export default function BrokenPanel({
  name,
  info,
  onSelect,
}: {
  name?: string;
  info: BrokenInfo | null;
  onSelect: (statId: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  if (!info) return null;

  const rate = info.totalChargers > 0 ? Math.round((info.brokenTotal / info.totalChargers) * 100) : 0;
  const shown = showAll ? info.stations : info.stations.slice(0, 6);

  return (
    <div className="mt-6 rounded-xl border border-red-100 bg-red-50/40 p-4">
      <h3 className="text-lg font-bold">🔧 고장·점검 의심 충전기 {name ? `· ${name}` : ''}</h3>

      {info.brokenTotal === 0 ? (
        <p className="mt-2 text-sm text-green-700">✅ 지금 이 지역에는 고장·점검 중인 충전기가 없어요.</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-gray-700">
            충전기 {info.totalChargers.toLocaleString()}대 중{' '}
            <b className="text-red-600">
              {info.brokenTotal}대({rate}%)
            </b>
            를 지금 사용할 수 없어요.
            {info.allBrokenStations > 0 && (
              <>
                {' '}
                충전소 <b className="text-red-600">{info.allBrokenStations}곳</b>은 전부 사용 불가라 가지 않는
                게 좋아요.
              </>
            )}
            {info.longTermChargers > 0 && (
              <>
                {' '}
                그중 <b className="text-orange-600">{info.longTermChargers}대</b>는 24시간 넘게 이상 상태가
                이어져 고장이 의심돼요.
              </>
            )}
          </p>

          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-white px-2 py-1 shadow-sm">📡 통신이상 {info.counts.comm}</span>
            <span className="rounded-full bg-white px-2 py-1 shadow-sm">⛔ 운영중지 {info.counts.stop}</span>
            <span className="rounded-full bg-white px-2 py-1 shadow-sm">🛠️ 점검중 {info.counts.check}</span>
          </div>

          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {shown.map((s) => (
              <li key={s.statId}>
                <button
                  onClick={() => onSelect(s.statId)}
                  className="w-full rounded-lg bg-white p-3 text-left shadow-sm transition hover:shadow-md"
                >
                  <div className="flex items-center gap-1.5">
                    <p className="truncate font-semibold">{s.statNm}</p>
                    {s.allBroken && (
                      <span className="shrink-0 rounded-full bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">
                        전체 사용 불가
                      </span>
                    )}
                    {s.longTerm && (
                      <span className="shrink-0 rounded-full bg-orange-100 px-1.5 py-0.5 text-[11px] font-semibold text-orange-700">
                        장기 고장 의심
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500">
                    사용 불가 {s.broken}/{s.total}대 · {brokenParts(s)}
                  </p>
                  {s.hours !== null && (
                    <p className="text-xs text-gray-400">이상 상태 {durationText(s.hours)}</p>
                  )}
                </button>
              </li>
            ))}
          </ul>

          {info.stations.length > 6 && (
            <button
              onClick={() => setShowAll(!showAll)}
              className="mt-2 text-xs text-gray-500 underline hover:text-gray-700"
            >
              {showAll ? '접기' : `전체 ${info.stations.length}곳 보기`}
            </button>
          )}

          <p className="mt-3 text-[11px] text-gray-400">
            판단 기준: 통신이상·운영중지·점검중 상태인 충전기 · 24시간 넘게 그 상태가 이어지면 장기 고장 의심 ·
            통신이상은 실제로는 사용 가능할 수도 있어요
          </p>
        </>
      )}
    </div>
  );
}