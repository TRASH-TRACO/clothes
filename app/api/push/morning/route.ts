import { NextResponse } from "next/server";

import { runBackup } from "@/lib/backup-run";
import { cronAuthorized } from "@/lib/cron-auth";
import { hasPushKeys } from "@/lib/push";
import { runPush } from "@/lib/push-run";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
/** 알림을 보낸 뒤에 백업까지 이어서 돈다. 사진이 많으면 그만큼 걸린다 */
export const maxDuration = 300;

/**
 * 아침 7시 20분에 **오늘** 것을 보낸다 (vercel.json 의 crons).
 *
 * 저녁 알림은 내일을 미리 생각해 두라는 말이고, 이건 나서기 직전에 "오늘 아침
 * 몇 도" 를 쥐여 주는 쪽이다. 아침 기온은 07~09시 중 가장 낮은 체감이라,
 * 지금 문을 열면 맞는 값이다.
 *
 * **백업도 여기서 같이 돈다.** Vercel 의 cron 칸이 두 개라 (저녁 알림 + 아침)
 * 백업을 따로 걸 자리가 없었다. 알림을 먼저 보내고 백업으로 넘어가므로
 * 백업이 오래 걸려도 알림이 늦지 않는다. 백업이 엎어져도 알림 결과는 그대로
 * 돌려준다 — 둘은 서로를 막지 않는다.
 */
export async function GET(request: Request) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ ok: false, reason: "unauthorized" }, { status: 401 });
  }
  if (!hasAdminKey()) {
    return NextResponse.json({ ok: false, reason: "not_configured" });
  }

  const supabase = createAdminClient();

  let push: Record<string, unknown> = { ok: false, reason: "no_push_keys" };
  if (hasPushKeys()) {
    try {
      push = { ok: true, ...(await runPush(supabase, "today")) };
    } catch (cause) {
      push = {
        ok: false,
        reason: cause instanceof Error ? cause.message : "failed",
      };
      console.error("[push:morning]", cause);
    }
  }

  let backup: Record<string, unknown>;
  try {
    backup = { ok: true, ...(await runBackup(supabase)) };
  } catch (cause) {
    backup = {
      ok: false,
      reason: cause instanceof Error ? cause.message : "failed",
    };
    console.error("[backup:morning]", cause);
  }

  return NextResponse.json({ ok: true, push, backup });
}
