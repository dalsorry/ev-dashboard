'use client';

import Script from 'next/script';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AreaSummary, StationDetail } from '@/app/lib/area';
import { FAVORITES, SIDO_LIST, findSigungu } from '@/app/lib/regions';
import InsightPanel from '@/app/components/InsightPanel';
import NearbyPanel, { type NearbyStation } from '@/app/components/NearbyPanel';
import BrokenPanel, { brokenParts, type BrokenInfo } from '@/app/components/BrokenPanel';
import InfraPanel from '@/app/components/InfraPanel';

declare global {
  interface Window {
    kakao: any;
  }
}

type Mode = 'fast' | 'slow' | 'all';
type Fav = { code: string; label: string };
type AreaLatest = {
  zscode: string;
  collected_at: string;
  total: number;
  available: number;
  charging: number;
  unavailable: number;
  fast_total: number;
  fast_available: number;
};

const MODE_LABEL: Record<Mode, string> = { fast: '급속', slow: '완속', all: '전체' };
const FAV_KEY = 'ev-favorites';
const MAX_FAV = 8;

// ───────── 도우미 함수 ─────────

// 선택한 종류(급속/완속/전체)에 맞는 대수
function countsFor(s: StationDetail, mode: Mode) {
  if (mode === 'fast') return { total: s.fastTotal, available: s.fastAvailable };
  if (mode === 'slow') {
    return { total: s.total - s.fastTotal, available: s.available - s.fastAvailable };
  }
  return { total: s.total, available: s.available };
}

// 지상/지하 표시 (floorType: F 지상, B 지하)
function floorLabel(s: StationDetail) {
  const n = Number(s.floorNum) || 0;
  if (s.floorType === 'B') return n ? `지하 ${n}층` : '지하';
  if (s.floorType === 'F') return n > 1 ? `지상 ${n}층` : '지상';
  return '';
}

// 로드뷰 아래 안내 문구
function locationGuide(s: StationDetail) {
  const n = Number(s.floorNum) || 0;
  if (s.floorType === 'B') {
    return `이 충전기는 지하${n ? ` ${n}층` : ''} 주차장에 있어서 거리 사진에는 보이지 않아요. 마커가 가리키는 건물의 지하주차장 입구로 들어가세요.`;
  }
  if (s.floorType === 'F' && n > 1) {
    return `이 충전기는 건물(주차타워) ${n}층에 있어요. 마커가 가리키는 건물로 들어가세요.`;
  }
  return '마커와 ⚡ 이름표가 충전소 위치예요. 주차장 안쪽이나 건물 뒤편에 있으면 거리 사진에서 잘 안 보일 수 있어요.';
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

// 내 위치 마커 (파란 점 + 연한 원)
function myLocationImage() {
  const { kakao } = window;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="15" fill="#2563eb" fill-opacity="0.2"/><circle cx="16" cy="16" r="7" fill="#2563eb" stroke="white" stroke-width="3"/></svg>`;
  return new kakao.maps.MarkerImage(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    new kakao.maps.Size(32, 32),
    { offset: new kakao.maps.Point(16, 16) },
  );
}

function buttonClass(active: boolean) {
  return `rounded-full px-4 py-1.5 text-sm font-medium transition ${
    active ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
  }`;
}

// 즐겨찾기 이름 (중구·서구처럼 겹치는 이름은 시·도를 붙임)
function favLabel(code: string) {
  const found = findSigungu(code);
  if (!found) return code;
  const name = found.sigungu.name;
  const dup = SIDO_LIST.filter((s) => s.sigungu.some((g) => g.name === name)).length > 1;
  return dup ? `${found.sido.name} ${name}` : name;
}

function timeText(iso: string) {
  return new Date(iso).toLocaleTimeString('ko-KR', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ───────── 즐겨찾기 지역 카드 ─────────
function AreaCard({
  label,
  a,
  active,
  onClick,
}: {
  label: string;
  a?: AreaLatest;
  active: boolean;
  onClick: () => void;
}) {
  const busy = a ? a.available + a.charging : 0;
  const usage = a && busy > 0 ? Math.round((a.charging / busy) * 100) : null;

  return (
    <button
      onClick={onClick}
      className={`rounded-2xl bg-white p-4 text-left shadow-sm transition hover:shadow-md ${
        active ? 'ring-2 ring-blue-500' : ''
      }`}
    >
      <div className="flex items-baseline justify-between">
        <p className="font-bold">{label}</p>
        <p className="text-xl font-bold text-orange-500">{usage === null ? '-' : `${usage}%`}</p>
      </div>
      <p className="text-xs text-gray-500">현재 사용률</p>
      {a ? (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg bg-blue-50 p-2">
              <p className="text-xs text-gray-500">충전 중</p>
              <p className="font-bold text-blue-600">{a.charging.toLocaleString()}</p>
            </div>
            <div className="rounded-lg bg-green-50 p-2">
              <p className="text-xs text-gray-500">사용 가능</p>
              <p className="font-bold text-green-600">{a.available.toLocaleString()}</p>
            </div>
          </div>
          <p className="mt-2 text-xs text-gray-600">
            ⚡ 급속 <b className="text-green-600">{a.fast_available}</b> / {a.fast_total}대 사용 가능
          </p>
          <p className="mt-0.5 text-xs text-gray-400">{timeText(a.collected_at)} 기준</p>
        </>
      ) : (
        <p className="mt-2 text-xs text-gray-400">데이터 수집 중…</p>
      )}
    </button>
  );
}

// ───────── 메인 컴포넌트 ─────────
export default function StationExplorer() {
  const [favorites, setFavorites] = useState<Fav[]>(FAVORITES);
  const [cards, setCards] = useState<Record<string, AreaLatest>>({});
  const [code, setCode] = useState(FAVORITES[0].code);
  const [mode, setMode] = useState<Mode>('fast');
  const [data, setData] = useState<AreaSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<StationDetail | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [noRoadview, setNoRoadview] = useState(false);
  const [broken, setBroken] = useState<BrokenInfo | null>(null);
  const [myPos, setMyPos] = useState<{ lat: number; lng: number } | null>(null);

  const mapEl = useRef<HTMLDivElement>(null);
  const rvEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const clustererRef = useRef<any>(null);
  const roadviewRef = useRef<any>(null);
  const rvTargetRef = useRef<{ lat: number; lng: number; label: string } | null>(null);
  const rvItemsRef = useRef<any[]>([]);
  const myMarkerRef = useRef<any>(null);
  const selectedRef = useRef<StationDetail | null>(null);
  const pendingRef = useRef<string | null>(null); // 다른 지역으로 이동한 뒤 선택할 충전소

  const sidoCode = code.slice(0, 2);
  const currentSido = SIDO_LIST.find((s) => s.code === sidoCode) ?? SIDO_LIST[0];
  const isFav = favorites.some((f) => f.code === code);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  // ── 즐겨찾기: 브라우저에 저장된 목록 불러오기 ──
  useEffect(() => {
    try {
      const saved = localStorage.getItem(FAV_KEY);
      if (saved) {
        const parsed: Fav[] = JSON.parse(saved);
        if (Array.isArray(parsed)) setFavorites(parsed.filter((f) => findSigungu(f.code)));
      }
    } catch {
      // 저장소를 못 쓰는 환경이면 기본 즐겨찾기 사용
    }
  }, []);

  function saveFavorites(next: Fav[]) {
    setFavorites(next);
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(next));
    } catch {
      // 저장 실패해도 화면에는 반영
    }
  }

  function toggleFavorite() {
    if (isFav) {
      saveFavorites(favorites.filter((f) => f.code !== code));
    } else if (favorites.length < MAX_FAV) {
      saveFavorites([...favorites, { code, label: favLabel(code) }]);
    }
  }

  // ── 즐겨찾기 카드 데이터 (5분마다 새로고침) ──
  useEffect(() => {
    if (favorites.length === 0) {
      setCards({});
      return;
    }
    let ignore = false;
    const codes = favorites.map((f) => f.code).join(',');
    const load = () =>
      fetch(`/api/areas?codes=${codes}`)
        .then((res) => res.json())
        .then((rows: AreaLatest[]) => {
          if (!ignore && Array.isArray(rows)) {
            setCards(Object.fromEntries(rows.map((r) => [r.zscode, r])));
          }
        })
        .catch(() => {});
    load();
    const timer = setInterval(load, 5 * 60 * 1000);
    return () => {
      ignore = true;
      clearInterval(timer);
    };
  }, [favorites]);

  // ── 지역이 바뀌면 충전소 목록 받아오기 ──
  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setError('');
    setSelected(null);
    fetch(`/api/stations?code=${code}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? '불러오기 실패');
        return json as AreaSummary;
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

  // ── 지역이 바뀌면 고장·점검 정보 받아오기 ──
  useEffect(() => {
    let ignore = false;
    setBroken(null);
    fetch(`/api/broken?code=${code}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!ignore) setBroken(json);
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [code]);

  const brokenMap = useMemo(
    () => new Map((broken?.stations ?? []).map((s) => [s.statId, s])),
    [broken],
  );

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

  // ── ① 지도·로드뷰 처음 만들기 ──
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

    if (!rvEl.current) return;
    const rv = new kakao.maps.Roadview(rvEl.current);
    roadviewRef.current = rv;

    // 로드뷰에 충전소 마커 + 이름표, 카메라를 충전소 쪽으로
    const placeTarget = () => {
      const target = rvTargetRef.current;
      if (!target) return;
      try {
        rvItemsRef.current.forEach((item) => item.setMap(null));
        rvItemsRef.current = [];

        const pos = new kakao.maps.LatLng(target.lat, target.lng);
        const marker = new kakao.maps.Marker({ position: pos });
        marker.setMap(rv);

        const label = new kakao.maps.InfoWindow({
          position: pos,
          content: `<div style="padding:4px 8px;font-size:13px;font-weight:600;white-space:nowrap;">${target.label}</div>`,
        });
        label.open(rv, marker);
        rvItemsRef.current = [marker, label];

        const viewpoint = rv.getProjection().viewpointFromCoords(marker.getPosition(), marker.getAltitude());
        rv.setViewpoint(viewpoint);
      } catch {
        // 로드뷰가 아직 준비 중이면 다음 이벤트에서 다시 시도
      }
    };
    kakao.maps.event.addListener(rv, 'init', placeTarget);
    kakao.maps.event.addListener(rv, 'panoid_changed', () => setTimeout(placeTarget, 300));
    rv._placeTarget = placeTarget;
  }, [mapReady]);

  // ── ② 데이터·종류·고장 정보가 바뀌면 마커 다시 그리기 ──
  useEffect(() => {
    if (!mapRef.current) return;
    const { kakao } = window;
    const green = markerImage('#16a34a');
    const red = markerImage('#dc2626');
    const gray = markerImage('#9ca3af');
    const bounds = new kakao.maps.LatLngBounds();

    const markers = list.map(({ s, available }) => {
      const pos = new kakao.maps.LatLng(s.lat, s.lng);
      bounds.extend(pos);
      const allBroken = brokenMap.get(s.statId)?.allBroken;
      const marker = new kakao.maps.Marker({
        position: pos,
        image: allBroken ? gray : available > 0 ? green : red,
        title: s.statNm,
      });
      kakao.maps.event.addListener(marker, 'click', () => setSelected(s));
      return marker;
    });

    clustererRef.current.clear();
    clustererRef.current.addMarkers(markers);
    // 충전소를 보고 있는 중이면 지도 범위를 바꾸지 않음
    if (markers.length > 0 && !selectedRef.current) mapRef.current.setBounds(bounds);
  }, [list, mapReady, brokenMap]);

  // ── 다른 지역으로 이동한 뒤, 기다리던 충전소 선택 ──
  useEffect(() => {
    const id = pendingRef.current;
    if (!id || !data) return;
    pendingRef.current = null;
    const s = data.stations.find((x) => x.statId === id);
    if (s) setSelected(s);
  }, [data]);

  // ── ③ 충전소를 선택하면 지도 확대 + 로드뷰 ──
  useEffect(() => {
    if (!selected || !mapRef.current) return;
    const { kakao } = window;
    const pos = new kakao.maps.LatLng(selected.lat, selected.lng);
    mapRef.current.setLevel(3);
    mapRef.current.panTo(pos);

    setNoRoadview(false);
    const floor = floorLabel(selected);
    rvTargetRef.current = {
      lat: selected.lat,
      lng: selected.lng,
      label: `⚡ ${selected.statNm}${floor ? ` (${floor})` : ''}`,
    };

    new kakao.maps.RoadviewClient().getNearestPanoId(pos, 100, (panoId: number | null) => {
      const rv = roadviewRef.current;
      if (panoId === null || !rv) {
        setNoRoadview(true);
        return;
      }
      rv.setPanoId(panoId, pos);
      rv.relayout();
      setTimeout(() => rv._placeTarget?.(), 800);
    });
  }, [selected]);

  // ── ④ 내 위치 마커 ──
  useEffect(() => {
    if (!myPos || !mapRef.current) return;
    const { kakao } = window;
    const pos = new kakao.maps.LatLng(myPos.lat, myPos.lng);
    if (!myMarkerRef.current) {
      myMarkerRef.current = new kakao.maps.Marker({ position: pos, image: myLocationImage(), zIndex: 10 });
      myMarkerRef.current.setMap(mapRef.current);
    } else {
      myMarkerRef.current.setPosition(pos);
    }
  }, [myPos, mapReady]);

  // 지도로 화면 이동
  function scrollToMap() {
    mapEl.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // 내 주변 충전소를 누르면: 다른 지역이면 그 지역으로 이동한 뒤 선택
  function pickNearby(s: NearbyStation) {
    if (s.zscode !== code && findSigungu(s.zscode)) {
      pendingRef.current = s.statId;
      setCode(s.zscode);
    } else {
      const found = data?.stations.find((x) => x.statId === s.statId);
      if (found) {
        setSelected(found);
      } else if (mapRef.current) {
        const { kakao } = window;
        mapRef.current.setLevel(3);
        mapRef.current.panTo(new kakao.maps.LatLng(s.lat, s.lng));
      }
    }
    scrollToMap();
  }

  // 고장 목록에서 누르면 그 충전소 선택
  function pickBroken(statId: string) {
    const found = data?.stations.find((x) => x.statId === statId);
    if (found) {
      setSelected(found);
      scrollToMap();
    }
  }

  const sel = selected ? countsFor(selected, mode) : null;
  const selFloor = selected ? floorLabel(selected) : '';
  const selDetail = selected ? [selected.addrDetail, selected.location].filter(Boolean).join(' · ') : '';
  const selBroken = selected ? brokenMap.get(selected.statId) : undefined;

  return (
    <>
      <Script
        src={`https://dapi.kakao.com/v2/maps/sdk.js?appkey=${process.env.NEXT_PUBLIC_KAKAO_MAP_KEY}&autoload=false&libraries=clusterer`}
        strategy="afterInteractive"
        onReady={() => window.kakao.maps.load(() => setMapReady(true))}
      />

      {/* ── 즐겨찾기 지역 카드 ── */}
      <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">⭐ 내 즐겨찾기 지역</h2>
          <span className="text-xs text-gray-500">카드를 누르면 지도가 그 지역으로 이동해요</span>
          <button
            onClick={() => saveFavorites(FAVORITES)}
            className="ml-auto text-xs text-gray-400 underline hover:text-gray-600"
          >
            기본값으로
          </button>
        </div>
        {favorites.length === 0 ? (
          <p className="rounded-2xl bg-white p-5 text-sm text-gray-500 shadow-sm">
            즐겨찾기가 비어 있어요. 아래 지도에서 지역을 고르고 ☆ 즐겨찾기 추가를 눌러보세요.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {favorites.map((f) => (
              <AreaCard
                key={f.code}
                label={f.label}
                a={cards[f.code]}
                active={code === f.code}
                onClick={() => setCode(f.code)}
              />
            ))}
          </div>
        )}
      </section>

      {/* ── 지도 ── */}
      <section className="mt-8 rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="text-xl font-bold">🗺️ 전국 충전소 지도</h2>

        {/* 즐겨찾기 바로가기 (× 로 삭제) */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm text-gray-500">⭐ 즐겨찾기</span>
          {favorites.map((f) => (
            <span
              key={f.code}
              className={`flex items-center rounded-full text-sm font-medium ${
                code === f.code ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'
              }`}
            >
              <button onClick={() => setCode(f.code)} className="py-1.5 pr-1 pl-4">
                {f.label}
              </button>
              <button
                onClick={() => saveFavorites(favorites.filter((x) => x.code !== f.code))}
                className="py-1.5 pr-3 pl-1 opacity-60 hover:opacity-100"
                aria-label={`${f.label} 즐겨찾기 삭제`}
              >
                ×
              </button>
            </span>
          ))}
        </div>

        {/* 전국 지역 선택 + 즐겨찾기 추가 */}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-sm text-gray-500">📍 지역 선택</span>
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
          <button
            onClick={toggleFavorite}
            disabled={!isFav && favorites.length >= MAX_FAV}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition disabled:opacity-40 ${
              isFav
                ? 'border-yellow-400 bg-yellow-50 text-yellow-700'
                : 'border-gray-300 text-gray-700 hover:bg-gray-50'
            }`}
          >
            {isFav ? '★ 즐겨찾기됨 (해제)' : '☆ 즐겨찾기 추가'}
          </button>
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

        {/* 📍 내 위치 기반 추천 */}
        <NearbyPanel onLocate={setMyPos} onPick={pickNearby} />

        <p className="mt-3 text-sm text-gray-600">
          {error ? (
            <span className="text-red-600">⚠️ {error}</span>
          ) : data ? (
            <>
              <b>{data.name}</b> {MODE_LABEL[mode]} 충전기 {totalSum}대 중{' '}
              <b className="text-green-600">{availableSum}대</b> 사용 가능 · 충전소 {list.length}곳
              <span className="ml-2 text-xs text-gray-400">({timeText(data.fetchedAt)} 기준)</span>
              <span className="ml-3">🟢 빈자리 있음 🔴 빈자리 없음 ⚪ 전체 사용 불가</span>
            </>
          ) : (
            '불러오는 중…'
          )}
        </p>

        {/* 🧠 지능 분석: 혼잡도 패턴 · 예측 · 추천 */}
        <InsightPanel
          code={code}
          data={data}
          onSelect={(s) => {
            setSelected(s);
            scrollToMap();
          }}
        />

        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {/* 지도 */}
          <div className="relative lg:col-span-2">
            <div ref={mapEl} className="h-[480px] rounded-xl bg-gray-100" />
            {loading && (
              <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/70 text-sm font-medium text-gray-700">
                충전소 정보를 불러오는 중…
              </div>
            )}
          </div>

          {/* 로드뷰 + 상세 정보 */}
          <div className="flex flex-col gap-3">
            <div>
              <div className="relative h-60 overflow-hidden rounded-xl bg-gray-100">
                <div ref={rvEl} className="h-full w-full" />
                {(!selected || noRoadview) && (
                  <div className="absolute inset-0 flex items-center justify-center bg-gray-100 p-4 text-center text-sm text-gray-500">
                    {!selected
                      ? '지도나 목록에서 충전소를 누르면 거리 사진(로드뷰)이 나와요'
                      : '이 위치는 로드뷰 사진이 없어요'}
                  </div>
                )}
              </div>
              {selected && (
                <p
                  className={`mt-2 rounded-lg p-2 text-xs ${
                    selected.floorType === 'B'
                      ? 'bg-purple-50 text-purple-800'
                      : 'bg-gray-50 text-gray-600'
                  }`}
                >
                  📍 {locationGuide(selected)}
                </p>
              )}
            </div>

            {selected && sel ? (
              <div className="rounded-xl border border-gray-200 p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-lg font-bold">{selected.statNm}</p>
                  {selFloor && (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                        selected.floorType === 'B'
                          ? 'bg-purple-100 text-purple-700'
                          : 'bg-sky-100 text-sky-700'
                      }`}
                    >
                      {selected.floorType === 'B' ? '🅿️ ' : '🏢 '}
                      {selFloor}
                    </span>
                  )}
                </div>
                <p className="text-sm text-gray-500">{selected.addr}</p>
                {selDetail && <p className="mt-1 text-sm text-gray-700">↳ 상세 위치: {selDetail}</p>}

                {selBroken && (
                  <p className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">
                    ⚠️ {selBroken.broken}대 사용 불가 ({brokenParts(selBroken)})
                    {selBroken.allBroken ? ' · 지금은 이 충전소 전체를 쓸 수 없어요' : ''}
                    {selBroken.longTerm ? ' · 장기 고장 의심' : ''}
                  </p>
                )}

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

        {/* 🔧 고장·점검 의심 충전기 */}
        <BrokenPanel name={data?.name} info={broken} onSelect={pickBroken} />

        {/* 목록 */}
        <h3 className="mt-6 mb-2 font-semibold">{MODE_LABEL[mode]} 빈자리 많은 충전소 TOP 20</h3>
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
          {list.slice(0, 20).map(({ s, total, available }) => {
            const floor = floorLabel(s);
            return (
              <li key={s.statId}>
                <button
                  onClick={() => {
                    setSelected(s);
                    scrollToMap();
                  }}
                  className="flex w-full items-center justify-between p-3 text-left hover:bg-gray-50"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {s.statNm}
                      {floor && (
                        <span
                          className={`ml-2 rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                            s.floorType === 'B'
                              ? 'bg-purple-100 text-purple-700'
                              : 'bg-sky-100 text-sky-700'
                          }`}
                        >
                          {floor}
                        </span>
                      )}
                    </p>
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
            );
          })}
          {!loading && list.length === 0 && (
            <li className="p-3 text-sm text-gray-500">이 지역에는 해당 종류의 충전기 정보가 없어요.</li>
          )}
        </ul>
      </section>

      {/* ── 📊 전국 충전 인프라 분석 ── */}
      <InfraPanel />
    </>
  );
}