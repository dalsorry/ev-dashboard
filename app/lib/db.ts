import postgres from 'postgres';

// Neon DB 연결 (.env.local / Vercel의 POSTGRES_URL 사용)
export const sql = postgres(process.env.POSTGRES_URL!, { ssl: 'require' });