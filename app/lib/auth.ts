// 자동 실행 주소를 아무나 부르지 못하게 비밀번호 확인
export function isAuthorized(request: Request) {
  const url = new URL(request.url);
  const secret =
    url.searchParams.get('secret') ??
    request.headers.get('authorization')?.replace('Bearer ', '');
  return !!process.env.CRON_SECRET && secret === process.env.CRON_SECRET;
}