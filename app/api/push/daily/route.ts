import { NextResponse } from "next/server";

import { cronAuthorized } from "@/lib/cron-auth";
import { hasPushKeys } from "@/lib/push";
import { runPush } from "@/lib/push-run";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";

/** 정해진 시각에 도는 일이라 미리 만들어 둘 수 없다 */
export const dynamic = "force-dynamic";
/** 사람이 늘면 지역별로 날씨를 받는 시간이 붙는다 */
export const maxDuration = 60;

/**
 * 저녁 6시에 **내일** 것을 보낸다 (vercel.json 의 crons).
 *
 * "서울 · 아침 -6° 낮 -5° 밤 -7° 흐림" — 앱이 오후 5시부터 내일 예보를
 * 보여주므로, 눌러서 들어가면 알림에 적힌 그 숫자가 그대로 홈에 떠 있다.
 *
 * 아침 것은 app/api/push/morning 이 보낸다.
 */
export async function GET(request: Request) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ ok: false, reason: "unauthorized" }, { status: 401 });
  }
  if (!hasPushKeys() || !hasAdminKey()) {
    // 환경변수를 아직 안 넣었으면 조용히 넘어간다. 매일 500 을 남길 일이 아니다.
    return NextResponse.json({ ok: false, reason: "not_configured" });
  }

  try {
    const run = await runPush(createAdminClient(), "tomorrow");
    return NextResponse.json({ ok: true, ...run });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : "failed";
    return NextResponse.json({ ok: false, reason }, { status: 500 });
  }
}
