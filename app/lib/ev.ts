import { unstable_cache } from 'next/cache';

// API가 돌려주는 충전기 1대 정보 (필요한 항목만)
type Charger = {
  statNm: string;
  statId: string;
  chgerType: string;
  addr: string;
  lat: string;
  lng: string;
  useTime: string;
  busiNm: string;
  stat: string;
  output: string;
  parkingFree: string;
  delYn: string;
};

// 충전소 1곳 요약 (충전기 여러 대를 묶음)
export type Station = {
  statId: string;
  statNm: string;
  addr: string;
  lat: number;
  lng: number;
  useTime: string;
  busiNm: string;
  parkingFree: boolean;
  total: number;
  available: number;
  charging: number;
  fastTotal: number;
  fastAvailable: number;
  maxOutput: number;
};

// 지역 전체 요약
export type RegionSummary = {
  name: string;
  fetchedAt: string;
  total: number;
  available: number;
  charging: number;
  unavailable: number;
  unknown: number;
  fastTotal: number;
  fastAvailable: number;
  stations: Station[];
};

// 혼잡도 데이터를 쌓는 4개 지역
export const REGIONS = {
  uiwang: { name: '의왕시', zcode: '41', zscode: '41430' },
  siheung: { name: '시흥시', zcode: '41', zscode: '41390' },
  yeonsu: { name: '인천 연수구(송도)', zcode: '28', zscode: '28185' },
  gangnam: { name: '서울 강남구', zcode: '11', zscode: '11680' },
} as const;
export type RegionKey = keyof typeof REGIONS;

// 완속 충전기 타입 (02: AC완속, 08: DC콤보 완속)
const SLOW_TYPES = ['02', '08'];
const PAGE_SIZE = 9999;

// 강원(51), 전북(52)은 API가 예전 코드(42, 45)를 쓸 수도 있어서 대비
const OLD_SIDO: Record<string, string> = { '51': '42', '52': '45' };

// 공공데이터포털 API 호출 (많으면 여러 페이지로 나눠 받기)
async function fetchChargers(zcode: string, zscode: string): Promise<Charger[]> {
  const all: Charger[] = [];

  for (let page = 1; page <= 5; page++) {
    const params = new URLSearchParams({
      serviceKey: process.env.EV_API_KEY ?? '',
      pageNo: String(page),
      numOfRows: String(PAGE_SIZE),
      zcode,
      zscode,
      dataType: 'JSON',
    });
    const res = await fetch(
      `https://apis.data.go.kr/B552584/EvCharger/getChargerInfo?${params}`,
      { cache: 'no-store' },
    );
    if (!res.ok) throw new Error(`충전소 API 오류 (${res.status})`);
    const json = await res.json();
    if (json.resultCode && json.resultCode !== '00') {
      throw new Error(`충전소 API 오류: ${json.resultMsg}`);
    }

    const items: Charger[] = json.items?.item ?? [];
    all.push(...items);

    const totalCount = Number(json.totalCount) || 0;
    if (items.length < PAGE_SIZE || all.length >= totalCount) break;
  }

  return all;
}

// 충전기 목록 → 충전소별 / 지역 전체 요약
function summarize(name: string, chargers: Charger[]): RegionSummary {
  const stations = new Map<string, Station>();
  const sum = {
    total: 0, available: 0, charging: 0, unavailable: 0, unknown: 0,
    fastTotal: 0, fastAvailable: 0,
  };

  for (const c of chargers) {
    if (c.delYn === 'Y') continue; // 삭제된 충전기 제외

    let st = stations.get(c.statId);
    if (!st) {
      st = {
        statId: c.statId,
        statNm: c.statNm,
        addr: c.addr,
        lat: Number(c.lat),
        lng: Number(c.lng),
        useTime: c.useTime,
        busiNm: c.busiNm,
        parkingFree: c.parkingFree === 'Y',
        total: 0, available: 0, charging: 0,
        fastTotal: 0, fastAvailable: 0, maxOutput: 0,
      };
      stations.set(c.statId, st);
    }

    // 급속 판단: 출력(kW)이 있으면 50kW 이상, 없으면 충전기 타입으로
    const out = Number(c.output) || 0;
    const fast = out > 0 ? out >= 50 : !SLOW_TYPES.includes(c.chgerType);

    st.total++;
    sum.total++;

    if (c.stat === '2') {          // 사용 가능
      st.available++;
      sum.available++;
    } else if (c.stat === '3') {   // 충전 중
      st.charging++;
      sum.charging++;
    } else if (['1', '4', '5'].includes(c.stat)) { // 통신이상·운영중지·점검중
      sum.unavailable++;
    } else {                       // 상태 미확인
      sum.unknown++;
    }

    if (fast) {
      st.fastTotal++;
      sum.fastTotal++;
      if (c.stat === '2') {
        st.fastAvailable++;
        sum.fastAvailable++;
      }
    }
    st.maxOutput = Math.max(st.maxOutput, out);
  }

  return {
    name,
    fetchedAt: new Date().toISOString(),
    ...sum,
    stations: [...stations.values()],
  };
}

// [DB 저장용] 4개 지역 중 하나를 캐시 없이 바로 받아오기
export async function getFreshSummary(key: RegionKey) {
  const r = REGIONS[key];
  const chargers = await fetchChargers(r.zcode, r.zscode);
  return summarize(r.name, chargers);
}

// [지도용] 전국 아무 시·군·구나 조회 (10분 동안 결과 재사용 → 호출 한도 보호)
export const getAreaSummary = unstable_cache(
  async (zscode: string, name: string) => {
    const zcode = zscode.slice(0, 2);
    let chargers = await fetchChargers(zcode, zscode);

    if (chargers.length === 0 && OLD_SIDO[zcode]) {
      const oldZ = OLD_SIDO[zcode];
      chargers = await fetchChargers(oldZ, oldZ + zscode.slice(2));
    }
    return summarize(name, chargers);
  },
  ['area-summary-v1'],
  { revalidate: 600 },
);