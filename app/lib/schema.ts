import { sql } from '@/app/lib/db';

let ready = false;

export async function ensureTables() {
  if (ready) return;

  // 전국 충전기 1대 = 1줄
  await sql`
    CREATE TABLE IF NOT EXISTS chargers (
      stat_id TEXT NOT NULL,
      chger_id TEXT NOT NULL,
      zscode TEXT NOT NULL,
      stat_nm TEXT,
      addr TEXT,
      addr_detail TEXT,
      location TEXT,
      lat DOUBLE PRECISION,
      lng DOUBLE PRECISION,
      use_time TEXT,
      busi_nm TEXT,
      output INT NOT NULL DEFAULT 0,
      chger_type TEXT,
      parking_free BOOLEAN,
      floor_type TEXT,
      floor_num TEXT,
      stat TEXT,
      stat_upd_dt TEXT NOT NULL DEFAULT '',
      del_yn TEXT,
      synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (stat_id, chger_id)
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS chargers_zscode_idx ON chargers (zscode)`;

  // 시·군·구별 사용률 기록 (10분마다 전국 약 250줄)
  await sql`
    CREATE TABLE IF NOT EXISTS area_snapshots (
      zscode TEXT NOT NULL,
      collected_at TIMESTAMPTZ NOT NULL,
      total INT NOT NULL,
      available INT NOT NULL,
      charging INT NOT NULL,
      unavailable INT NOT NULL,
      fast_total INT NOT NULL,
      fast_available INT NOT NULL,
      PRIMARY KEY (zscode, collected_at)
    )
  `;

  ready = true;
}