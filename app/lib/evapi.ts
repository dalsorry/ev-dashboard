const BASE = 'https://apis.data.go.kr/B552584/EvCharger';
export const PAGE_SIZE = 9999;

// 충전기 정보 API 항목
export type ApiCharger = {
  statId: string;
  chgerId: string;
  statNm: string;
  addr: string;
  addrDetail?: string;
  location?: string;
  lat: string;
  lng: string;
  useTime: string;
  busiNm: string;
  stat: string;
  statUpdDt: string;
  output: string;
  chgerType: string;
  parkingFree: string;
  floorType?: string;
  floorNum?: string;
  zscode: string;
  delYn: string;
};

// 충전기 상태 API 항목
export type ApiStatus = {
  statId: string;
  chgerId: string;
  stat: string;
  statUpdDt: string;
};

async function callApi<T>(path: string, params: Record<string, string>) {
  const p = new URLSearchParams({
    serviceKey: process.env.EV_API_KEY ?? '',
    numOfRows: String(PAGE_SIZE),
    dataType: 'JSON',
    ...params,
  });
  const res = await fetch(`${BASE}/${path}?${p}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`충전소 API 오류 (${res.status})`);
  const json = await res.json();
  if (json.resultCode && json.resultCode !== '00') {
    throw new Error(`충전소 API 오류: ${json.resultMsg}`);
  }
  const raw = json.items?.item;
  const items: T[] = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return { items, totalCount: Number(json.totalCount) || 0 };
}

// 시·도 단위 충전기 정보 (한 페이지 = 최대 9,999대)
export function fetchInfoPage(zcode: string, page: number) {
  return callApi<ApiCharger>('getChargerInfo', { zcode, pageNo: String(page) });
}

// 최근 period분 동안 상태가 바뀐 전국 충전기
export function fetchStatusPage(period: number, page: number) {
  return callApi<ApiStatus>('getChargerStatus', { period: String(period), pageNo: String(page) });
}