import { NextResponse } from "next/server";

import { KEEP_DAYS } from "@/lib/backup-store";
import { runBackup } from "@/lib/backup-run";
import { cronAuthorized } from "@/lib/cron-auth";
import { createAdminClient, hasAdminKey } from "@/lib/supabase/admin";

/** 사람마다 사진을 받아 묶는다. 수가 늘면 그만큼 걸린다 */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * 백업을 한 덩어리로 묶어 Storage 에 둔다.
 *
 * **사람이 아무것도 안 해도 쌓인다.** 폰을 잃어버려도, 실수로 다 지워도
 * 어제 것이 남아 있다.
 *
 * 지금 cron 은 이 주소를 안 부른다 — 칸이 두 개뿐이라 아침 알림
 * (app/api/push/morning)이 알림을 보낸 뒤 백업까지 이어서 돈다. 이 주소는
 * 손으로 한 번 더 돌리고 싶을 때(또는 cron 칸이 늘었을 때) 쓴다.
 *
 * 다만 이것만으로는 부족하다 — 같은 Supabase 프로젝트 안이라 프로젝트가 통째로
 * 날아가면 백업도 같이 날아간다. 그래서 설정 화면에서 손으로 내려받는 길
 * (`/api/backup`)을 같이 둔다. 한 달에 한 번쯤은 밖에 두는 게 맞다.
 *
 * 로그인한 사람이 없는 일이라 CRON_SECRET 으로 막는다 (알림과 같은 방식).
 */
export async function GET(request: Request) {
  if (!cronAuthorized(request)) {
    return NextResponse.json({ ok: false, reason: "unauthorized" }, { status: 401 });
  }
  if (!hasAdminKey()) {
    // 환경변수를 아직 안 넣었으면 조용히 넘어간다. 매일 500 을 남길 일이 아니다.
    return NextResponse.json({ ok: false, reason: "not_configured" });
  }

  try {
    const run = await runBackup(createAdminClient());
    return NextResponse.json({ ok: true, ...run, keep: KEEP_DAYS });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : "failed";
    return NextResponse.json({ ok: false, reason }, { status: 500 });
  }
}
