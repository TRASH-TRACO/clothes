"use server";

import { revalidatePath } from "next/cache";

import { isLinkKind, orderedPair } from "@/lib/item-link";
import { createClient, getUser } from "@/lib/supabase/server";

/**
 * 옷끼리 잇기 / 끊기.
 *
 * **한쪽에서만 이어도 양쪽에서 보인다.** 줄을 하나만 넣고 늘 작은 id 를 왼쪽에
 * 두기 때문이다 (lib/item-link.ts). 끊을 때도 같은 줄을 찾아 지운다.
 *
 * `kind` 가 무슨 사이인지다 — 잘 어울리거나(match) 안 어울리거나(clash).
 * **한 짝은 둘 중 하나**라서 같은 짝을 다시 이으면 덮어쓴다 (schema.sql 23).
 */
export async function linkItems(formData: FormData) {
  const pair = orderedPair(String(formData.get("id") ?? ""), String(formData.get("other") ?? ""));
  if (!pair) return;

  // 안 적혀 있거나 모르는 값이면 잘 어울리는 쪽으로 본다 (예전 폼과 같은 뜻)
  const raw = formData.get("kind");
  const kind = isLinkKind(raw) ? raw : "match";

  const supabase = await createClient();
  const user = await getUser();
  if (!user) return;

  const { error } = await supabase
    .from("item_links")
    .upsert({ ...pair, kind, user_id: user.id }, { onConflict: "user_id,item_a,item_b" });

  // kind 칸이 아직 없는 서버 (schema.sql 23 미적용). 잘 어울리는 쪽은 그대로 되게 둔다
  if (error?.code === "PGRST204" || error?.code === "42703") {
    if (kind === "match") {
      await supabase
        .from("item_links")
        .upsert({ ...pair, user_id: user.id }, { onConflict: "user_id,item_a,item_b" });
    }
  }

  revalidatePath("/", "layout");
}

export async function unlinkItems(formData: FormData) {
  const pair = orderedPair(String(formData.get("id") ?? ""), String(formData.get("other") ?? ""));
  if (!pair) return;

  const supabase = await createClient();
  const user = await getUser();
  if (!user) return;

  await supabase
    .from("item_links")
    .delete()
    .eq("user_id", user.id)
    .eq("item_a", pair.item_a)
    .eq("item_b", pair.item_b);

  revalidatePath("/", "layout");
}
