'use client';

import { useState } from 'react';

export type NearbyStation = {
  statId: string;
  statNm: string;
  addr: string;
  zscode: string;
  lat: number;
  lng: number;
  total: number;
  available: number;
  fastTotal: number;
  fastAvailable: number;
  maxOutput: number;
  distanceKm: number;
};

type State = 'idle' | 'locating' | 'loading' | 'done' | 'error';

function distText(km: number) {
  return km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)}km`;
}

export default function NearbyPanel({
  onLocate,
  onPick,
}: {
  onLocate: (pos: { lat: number; lng: number }) => void;
  onPick: (s: NearbyStation) => void;
}) {
  const [state, setState] = useState<State>('idle');
  const [message, setMessage] = useState('');
  const [items, setItems] = useState<NearbyStation[]>([]);

  function find() {
    if (!navigator.geolocation) {
      setState('error');
      setMessage('이 브라우저는 위치 기능을 지원하지 않아요.');
      return;
    }
    setState('locating');
    setMessage('');
    navigator.geolocation.getCurrentPosition(
      async (p) => {
        const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
        onLocate(pos);
        setState('loading');
        try {
          const res = await fetch(`/api/nearby?lat=${pos.lat}&lng=${pos.lng}`);
          const json = await res.json();
          if (!res.ok) throw new Error(json.error ?? '검색 실패');
          setItems(json.stations);
          setState('done');
        } catch (e) {
          setState('error');
          setMessage(String((e as Error).message ?? e));
        }
      },
      (err) => {
        setState('error');
        setMessage(
          err.code === 1
            ? '위치 권한이 거부됐어요. 주소창 왼쪽 아이콘을 눌러 위치를 허용해 주세요.'
            : '위치를 가져오지 못했어요. 잠시 후 다시 시도해 주세요.',
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  const busy = state === 'locating' || state === 'loading';

  return (
    <div className="mt-4 rounded-xl border border-green-100 bg-green-50/60 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={find}
          disabled={busy}
          className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-green-500 disabled:opacity-60"
        >
          📍 내 위치에서 빈 급속충전소 찾기
        </button>
        <span className="text-sm text-gray-600">
          {state === 'locating' && '위치 확인 중…'}
          {state === 'loading' && '주변 충전소 찾는 중…'}
          {state === 'idle' && '지금 위치에서 10km 안의 비어 있는 급속충전소를 가까운 순으로 알려드려요'}
        </span>
      </div>

      {state === 'error' && <p className="mt-2 text-sm text-red-600">⚠️ {message}</p>}

      {state === 'done' &&
        (items.length === 0 ? (
          <p className="mt-2 text-sm text-gray-600">
            반경 10km 안에 지금 비어 있는 급속충전기가 없어요. 아래 지도에서 다른 지역을 찾아보세요.
          </p>
        ) : (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {items.map((s, i) => (
              <button
                key={s.statId}
                onClick={() => onPick(s)}
                className="rounded-lg bg-white p-3 text-left shadow-sm transition hover:shadow-md"
              >
                <p className="text-xs font-bold text-green-700">
                  {i + 1}. {distText(s.distanceKm)}
                </p>
                <p className="truncate font-semibold">{s.statNm}</p>
                <p className="text-xs text-gray-500">
                  빈 급속 <b className="text-green-600">{s.fastAvailable}</b>/{s.fastTotal}대 · 최대{' '}
                  {s.maxOutput}kW
                </p>
                <p className="truncate text-xs text-gray-400">{s.addr}</p>
              </button>
            ))}
          </div>
        ))}
    </div>
  );
}