"use server";

import { revalidatePath } from "next/cache";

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
