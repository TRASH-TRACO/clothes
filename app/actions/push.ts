"use server";

import { revalidatePath } from "next/cache";

import { tryPush } from "@/lib/push";
import { createClient, getUser } from "@/lib/supabase/server";

/** 브라우저가 준 구독 정보 (필요한 것만) */
export type SubscriptionInput = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

/**
 * 이 기기에 알림을 보내도 된다고 등록한다.
 *
 * 구독은 **기기마다** 하나다. 폰과 노트북에서 각각 켜면 두 줄이 된다.
 * 같은 기기에서 다시 켜면 endpoint 가 같아서 덮어쓴다.
 */
export async function subscribePush(
  input: SubscriptionInput,
): Promise<{ ok: boolean; reason?: string }> {
  const user = await getUser();
  if (!user) return { ok: false, reason: "로그인이 풀렸습니다. 다시 로그인한 뒤 눌러주세요." };
  if (!input?.endpoint || !input.p256dh || !input.auth) {
    return { ok: false, reason: "브라우저가 준 구독 정보가 비어 있습니다." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      endpoint: input.endpoint,
      user_id: user.id,
      p256dh: input.p256dh,
      auth: input.auth,
    },
    { onConflict: "endpoint" },
  );
  if (error) {
    // **무엇이 없는지 말해 준다.** 예전에는 전부 "등록하지 못했습니다" 라 끝이라
    // 스키마를 안 올린 것인지 다른 문제인지 알 길이 없었다.
    const missing = error.code === "42P01" || error.code === "PGRST205";
    return {
      ok: false,
      reason: missing
        ? "서버에 push_subscriptions 표가 없습니다 (supabase/schema.sql 12번을 돌려주세요)."
        : error.message,
    };
  }
  revalidatePath("/settings");
  return { ok: true };
}

/** 이 기기에는 그만 보낸다 */
export async function unsubscribePush(endpoint: string): Promise<{ ok: boolean }> {
  const user = await getUser();
  if (!user) return { ok: false };

  const supabase = await createClient();
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) return { ok: false };
  revalidatePath("/settings");
  return { ok: true };
}

/**
 * 지금 이 기기로 **시험 삼아 한 통** 보낸다.
 *
 * 켰다는 말만 보고는 진짜 오는지 알 수가 없다. 한 번 보내 보면 키·구독·
 * 서비스워커·애플 푸시까지 한 줄로 다 확인된다.
 *
 * **매일 도는 알림과 다른 길이다.** 이쪽은 로그인한 사람이 자기 구독을 읽어서
 * 보내므로 CRON_SECRET 도 service_role 도 안 쓴다. 그래서 이게 되는데 저녁
 * 알림이 안 오면 cron 쪽(환경변수)이 문제라는 걸 바로 가를 수 있다.
 */
export async function testPush(endpoint: string): Promise<{ ok: boolean; reason?: string }> {
  const user = await getUser();
  if (!user) return { ok: false, reason: "로그인이 풀렸습니다." };
  if (!endpoint) return { ok: false, reason: "이 기기의 등록을 찾지 못했습니다." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", user.id)
    .eq("endpoint", endpoint)
    .maybeSingle();

  if (error) {
    const missing = error.code === "42P01" || error.code === "PGRST205";
    return {
      ok: false,
      reason: missing
        ? "서버에 push_subscriptions 표가 없습니다 (supabase/schema.sql 12번을 돌려주세요)."
        : error.message,
    };
  }
  if (!data) {
    return { ok: false, reason: "서버에 이 기기 등록이 없습니다. 알림을 껐다 다시 켜주세요." };
  }

  const attempt = await tryPush(data, {
    title: "CLOSET",
    body: "알림이 켜졌습니다. 저녁엔 내일 기온, 아침엔 오늘 기온을 보내드릴게요.",
    url: "/",
    // 매일 오는 알림과 섞이지 않게 다른 이름을 쓴다
    tag: "closet-test",
  });

  if (attempt.result === "sent") return { ok: true };

  if (attempt.result === "gone") {
    // 죽은 구독은 들고 있어 봐야 매번 실패한다
    await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
    return {
      ok: false,
      reason: "이 기기의 등록이 만료됐습니다. 알림을 껐다 다시 켜주세요.",
    };
  }

  if (attempt.status === 403) {
    return {
      ok: false,
      reason:
        "서버 키와 이 기기의 등록이 안 맞습니다 (403). 알림 키를 새로 넣었다면 알림을 껐다 다시 켜주세요.",
    };
  }

  return {
    ok: false,
    reason: `보내지 못했습니다${attempt.status ? ` (${attempt.status})` : ""}. ${attempt.detail ?? ""}`.trim(),
  };
}
