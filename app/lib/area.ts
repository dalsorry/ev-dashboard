import { sql } from '@/app/lib/db';

// 충전소 1곳 (충전기 여러 대를 묶음) + 위치 상세
export type StationDetail = {
  statId: string;
  statNm: string;
  addr: string;
  addrDetail: string;
  location: string;
  lat: number;
  lng: number;
  useTime: string;
  busiNm: string;
  parkingFree: boolean;
  floorType: string; // F: 지상, B: 지하
  floorNum: string;
  total: number;
  available: number;
  charging: number;
  fastTotal: number;
  fastAvailable: number;
  maxOutput: number;
};

export type AreaSummary = {
  name: string;
  fetchedAt: string;
  total: number;
  available: number;
  charging: number;
  unavailable: number;
  fastTotal: number;
  fastAvailable: number;
  stations: StationDetail[];
};

type Row = {
  stat_id: string;
  stat_nm: string | null;
  addr: string | null;
  addr_detail: string | null;
  location: string | null;
  lat: number | null;
  lng: number | null;
  use_time: string | null;
  busi_nm: string | null;
  output: number;
  chger_type: string | null;
  parking_free: boolean | null;
  floor_type: string | null;
  floor_num: string | null;
  stat: string | null;
  synced_at: Date;
};

// 완속 충전기 타입 (02: AC완속, 08: DC콤보 완속)
const SLOW_TYPES = ['02', '08'];

export async function getAreaFromDb(zscode: string, name: string): Promise<AreaSummary> {
  const rows = await sql<Row[]>`
    SELECT stat_id, stat_nm, addr, addr_detail, location, lat, lng, use_time, busi_nm,
           output, chger_type, parking_free, floor_type, floor_num, stat, synced_at
    FROM chargers
    WHERE zscode = ${zscode} AND del_yn IS DISTINCT FROM 'Y'
  `;

  const stations = new Map<string, StationDetail>();
  const sum = { total: 0, available: 0, charging: 0, unavailable: 0, fastTotal: 0, fastAvailable: 0 };
  let lastSync = 0;

  for (const r of rows) {
    let st = stations.get(r.stat_id);
    if (!st) {
      st = {
        statId: r.stat_id,
        statNm: r.stat_nm ?? '',
        addr: r.addr ?? '',
        addrDetail: '',
        location: '',
        lat: Number(r.lat) || 0,
        lng: Number(r.lng) || 0,
        useTime: r.use_time ?? '',
        busiNm: r.busi_nm ?? '',
        parkingFree: !!r.parking_free,
        floorType: '',
        floorNum: '',
        total: 0, available: 0, charging: 0,
        fastTotal: 0, fastAvailable: 0, maxOutput: 0,
      };
      stations.set(r.stat_id, st);
    }

    // 위치 상세 정보는 비어 있지 않은 첫 값 사용
    if (!st.floorType && r.floor_type) {
      st.floorType = r.floor_type;
      st.floorNum = r.floor_num ?? '';
    }
    if (!st.addrDetail && r.addr_detail) st.addrDetail = r.addr_detail;
    if (!st.location && r.location) st.location = r.location;

    const out = Number(r.output) || 0;
    const fast = out > 0 ? out >= 50 : !SLOW_TYPES.includes(r.chger_type ?? '');

    st.total++;
    sum.total++;
    if (r.stat === '2') {
      st.available++;
      sum.available++;
    } else if (r.stat === '3') {
      st.charging++;
      sum.charging++;
    } else if (['1', '4', '5'].includes(r.stat ?? '')) {
      sum.unavailable++;
    }

    if (fast) {
      st.fastTotal++;
      sum.fastTotal++;
      if (r.stat === '2') {
        st.fastAvailable++;
        sum.fastAvailable++;
      }
    }
    st.maxOutput = Math.max(st.maxOutput, out);
    lastSync = Math.max(lastSync, new Date(r.synced_at).getTime());
  }

  return {
    name,
    fetchedAt: new Date(lastSync || Date.now()).toISOString(),
    ...sum,
    stations: [...stations.values()],
  };
}