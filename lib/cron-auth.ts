import { timingSafeEqual } from "node:crypto";

/**
 * Vercel 의 cron 이 부른 게 맞는지.
 *
 * 로그인한 사람이 없는 일이다. 주소만 알면 남의 폰을 울리거나 남의 사진을
 * 묶게 할 수 있으므로 CRON_SECRET 으로 막는다. Vercel 이 이 값을 Authorization
 * 헤더에 담아 부른다.
 *
 * **값을 안 넣었으면 아무도 못 부른다.** 열어 두는 쪽으로 기울면 안 된다.
 */
export function cronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  if (!secret) return false;
  const sent = request.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  // 글자 길이로 답이 새지 않게 길이를 맞춰 놓고 비교한다
  if (sent.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(sent), Buffer.from(want));
}
