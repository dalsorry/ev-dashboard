'use client';

import Script from 'next/script';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RegionSummary, Station } from '@/app/lib/ev';
import { FAVORITES, SIDO_LIST } from '@/app/lib/regions';

declare global {
  interface Window {
    kakao: any;
  }
}

type Mode = 'fast' | 'slow' | 'all';
const MODE_LABEL: Record<Mode, string> = { fast: '급속', slow: '완속', all: '전체' };

// 선택한 종류(급속/완속/전체)에 맞는 대수 계산
function countsFor(s: Station, mode: Mode) {
  if (mode === 'fast') return { total: s.fastTotal, available: s.fastAvailable };
  if (mode === 'slow') {
    return { total: s.total - s.fastTotal, available: s.available - s.fastAvailable };
  }
  return { total: s.total, available: s.available };
}

// 색깔 동그라미 마커 이미지
function markerImage(color: string) {
  const { kakao } = window;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="9" fill="${color}" stroke="white" stroke-width="3"/></svg>`;
  return new kakao.maps.MarkerImage(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    new kakao.maps.Size(24, 24),
    { offset: new kakao.maps.Point(12, 12) },
  );
}

function buttonClass(active: boolean) {
  return `rounded-full px-4 py-1.5 text-sm font-medium transition ${
    active ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
  }`;
}

export default function StationExplorer() {
  const [code, setCode] = useState(FAVORITES[0].code); // 처음엔 의왕시
  const [mode, setMode] = useState<Mode>('fast');
  const [data, setData] = useState<RegionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Station | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [noRoadview, setNoRoadview] = useState(false);

  const mapEl = useRef<HTMLDivElement>(null);
  const rvEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const clustererRef = useRef<any>(null);
  const roadviewRef = useRef<any>(null);

  const sidoCode = code.slice(0, 2);
  const currentSido = SIDO_LIST.find((s) => s.code === sidoCode) ?? SIDO_LIST[0];

  // 지역이 바뀌면 서버(/api/stations)에서 데이터 받아오기
  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setError('');
    fetch(`/api/stations?code=${code}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? '불러오기 실패');
        return json as RegionSummary;
      })
      .then((json) => {
        if (!ignore) setData(json);
      })
      .catch((e) => {
        if (!ignore) {
          setData(null);
          setError(String(e.message ?? e));
        }
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [code]);

  // 현재 지역 + 종류에 맞는 충전소 목록 (빈자리 많은 순)
  const list = useMemo(
    () =>
      (data?.stations ?? [])
        .map((s) => ({ s, ...countsFor(s, mode) }))
        .filter((x) => x.total > 0 && x.s.lat && x.s.lng)
        .sort((a, b) => b.available - a.available || b.s.maxOutput - a.s.maxOutput),
    [data, mode],
  );
  const totalSum = list.reduce((n, x) => n + x.total, 0);
  const availableSum = list.reduce((n, x) => n + x.available, 0);

  // ① 지도 처음 만들기
  useEffect(() => {
    if (!mapReady || !mapEl.current || mapRef.current) return;
    const { kakao } = window;
    mapRef.current = new kakao.maps.Map(mapEl.current, {
      center: new kakao.maps.LatLng(37.37, 126.95),
      level: 8,
    });
    mapRef.current.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);
    clustererRef.current = new kakao.maps.MarkerClusterer({
      map: mapRef.current,
      averageCenter: true,
      minLevel: 5,
    });
    if (rvEl.current) roadviewRef.current = new kakao.maps.Roadview(rvEl.current);
  }, [mapReady]);

  // ② 데이터·종류가 바뀌면 마커 다시 그리기
  useEffect(() => {
    if (!mapRef.current) return;
    const { kakao } = window;
    const green = markerImage('#16a34a');
    const red = markerImage('#dc2626');
    const bounds = new kakao.maps.LatLngBounds();

    const markers = list.map(({ s, available }) => {
      const pos = new kakao.maps.LatLng(s.lat, s.lng);
      bounds.extend(pos);
      const marker = new kakao.maps.Marker({
        position: pos,
        image: available > 0 ? green : red,
        title: s.statNm,
      });
      kakao.maps.event.addListener(marker, 'click', () => setSelected(s));
      return marker;
    });

    clustererRef.current.clear();
    clustererRef.current.addMarkers(markers);
    if (markers.length > 0) mapRef.current.setBounds(bounds);
    setSelected(null);
  }, [list, mapReady]);

  // ③ 충전소를 선택하면 확대 + 로드뷰(거리 사진)
  useEffect(() => {
    if (!selected || !mapRef.current) return;
    const { kakao } = window;
    const pos = new kakao.maps.LatLng(selected.lat, selected.lng);
    mapRef.current.setLevel(3);
    mapRef.current.panTo(pos);

    setNoRoadview(false);
    new kakao.maps.RoadviewClient().getNearestPanoId(pos, 100, (panoId: number | null) => {
      if (panoId === null) {
        setNoRoadview(true);
        return;
      }
      roadviewRef.current?.setPanoId(panoId, pos);
      roadviewRef.current?.relayout();
    });
  }, [selected]);

  const sel = selected ? countsFor(selected, mode) : null;

  return (
    <section className="mt-8 rounded-2xl bg-white p-5 shadow-sm">
      <Script
        src={`https://dapi.kakao.com/v2/maps/sdk.js?appkey=${process.env.NEXT_PUBLIC_KAKAO_MAP_KEY}&autoload=false&libraries=clusterer`}
        strategy="afterInteractive"
        onReady={() => window.kakao.maps.load(() => setMapReady(true))}
      />

      <h2 className="text-xl font-bold">🗺️ 전국 충전소 지도</h2>

      {/* 즐겨찾기 4곳 */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-gray-500">⭐ 즐겨찾기</span>
        {FAVORITES.map((f) => (
          <button key={f.code} onClick={() => setCode(f.code)} className={buttonClass(code === f.code)}>
            {f.label}
          </button>
        ))}
      </div>

      {/* 전국 지역 선택 */}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-sm text-gray-500">📍 다른 지역</span>
        <select
          value={sidoCode}
          onChange={(e) => {
            const sido = SIDO_LIST.find((s) => s.code === e.target.value);
            if (sido) setCode(sido.sigungu[0].code);
          }}
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
        >
          {SIDO_LIST.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
        >
          {currentSido.sigungu.map((g) => (
            <option key={g.code} value={g.code}>
              {g.name}
            </option>
          ))}
        </select>
      </div>

      {/* 급속 / 완속 / 전체 */}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-sm text-gray-500">🔌 종류</span>
        {(['fast', 'slow', 'all'] as Mode[]).map((m) => (
          <button key={m} onClick={() => setMode(m)} className={buttonClass(m === mode)}>
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>

      <p className="mt-3 text-sm text-gray-600">
        {error ? (
          <span className="text-red-600">⚠️ {error}</span>
        ) : data ? (
          <>
            <b>{data.name}</b> {MODE_LABEL[mode]} 충전기 {totalSum}대 중{' '}
            <b className="text-green-600">{availableSum}대</b> 사용 가능 · 충전소 {list.length}곳
            <span className="ml-3">🟢 빈자리 있음 🔴 빈자리 없음</span>
          </>
        ) : (
          '불러오는 중…'
        )}
      </p>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {/* 지도 */}
        <div className="relative lg:col-span-2">
          <div ref={mapEl} className="h-[480px] rounded-xl bg-gray-100" />
          {loading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/70 text-sm font-medium text-gray-700">
              충전소 정보를 불러오는 중… (지역에 따라 몇 초 걸려요)
            </div>
          )}
        </div>

        {/* 상세 정보 + 로드뷰 */}
        <div className="flex flex-col gap-3">
          <div className="relative h-56 overflow-hidden rounded-xl bg-gray-100">
            <div ref={rvEl} className="h-full w-full" />
            {(!selected || noRoadview) && (
              <div className="absolute inset-0 flex items-center justify-center bg-gray-100 p-4 text-center text-sm text-gray-500">
                {!selected
                  ? '지도나 목록에서 충전소를 누르면 거리 사진(로드뷰)이 나와요'
                  : '이 위치는 로드뷰 사진이 없어요'}
              </div>
            )}
          </div>

          {selected && sel ? (
            <div className="rounded-xl border border-gray-200 p-4">
              <p className="text-lg font-bold">{selected.statNm}</p>
              <p className="text-sm text-gray-500">{selected.addr}</p>
              <dl className="mt-3 grid grid-cols-2 gap-y-1.5 text-sm">
                <dt className="text-gray-500">{MODE_LABEL[mode]} 사용 가능</dt>
                <dd className="text-right font-bold text-green-600">
                  {sel.available} / {sel.total}대
                </dd>
                <dt className="text-gray-500">급속 / 완속</dt>
                <dd className="text-right">
                  {selected.fastTotal}대 / {selected.total - selected.fastTotal}대
                </dd>
                <dt className="text-gray-500">최대 출력</dt>
                <dd className="text-right">{selected.maxOutput}kW</dd>
                <dt className="text-gray-500">운영 시간</dt>
                <dd className="text-right">{selected.useTime}</dd>
                <dt className="text-gray-500">주차</dt>
                <dd className="text-right">{selected.parkingFree ? '무료' : '유료 또는 확인 필요'}</dd>
                <dt className="text-gray-500">운영 기관</dt>
                <dd className="text-right">{selected.busiNm}</dd>
              </dl>
              <a
                href={`https://map.kakao.com/link/to/${encodeURIComponent(selected.statNm)},${selected.lat},${selected.lng}`}
                target="_blank"
                rel="noreferrer"
                className="mt-4 block rounded-lg bg-blue-600 py-2 text-center text-sm font-medium text-white hover:bg-blue-500"
              >
                카카오맵으로 길찾기
              </a>
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-500">
              충전소를 선택하면 상세 정보가 여기에 나와요.
            </p>
          )}
        </div>
      </div>

      {/* 목록 */}
      <h3 className="mt-6 mb-2 font-semibold">{MODE_LABEL[mode]} 빈자리 많은 충전소 TOP 20</h3>
      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
        {list.slice(0, 20).map(({ s, total, available }) => (
          <li key={s.statId}>
            <button
              onClick={() => {
                setSelected(s);
                mapEl.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
              className="flex w-full items-center justify-between p-3 text-left hover:bg-gray-50"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{s.statNm}</p>
                <p className="truncate text-xs text-gray-500">{s.addr}</p>
              </div>
              <div className="ml-3 shrink-0 text-right">
                <p className={`font-bold ${available > 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {available} / {total}대
                </p>
                <p className="text-xs text-gray-500">최대 {s.maxOutput}kW</p>
              </div>
            </button>
          </li>
        ))}
        {!loading && list.length === 0 && (
          <li className="p-3 text-sm text-gray-500">이 지역에는 해당 종류의 충전기 정보가 없어요.</li>
        )}
      </ul>
    </section>
  );
}