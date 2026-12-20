import { after } from 'next/server';
import { isAuthorized } from '@/app/lib/auth';
import { GET as statusGet } from '../status/route';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // 응답 후 뒤에서 최대 60초까지 수집

// cron-job.org용: 바로 "접수됨"으로 응답하고, 실제 수집은 응답 뒤에 이어서 실행
export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 });
  }

  const copy = new Request(request.url, { headers: request.headers });
  const runStatusSync = statusGet as (req: Request) => Promise<Response>;

  after(async () => {
    try {
      await runStatusSync(copy);
    } catch (e) {
      console.error('status sync failed', e);
    }
  });

  return Response.json({ accepted: true, at: new Date().toISOString() }, { status: 202 });
}