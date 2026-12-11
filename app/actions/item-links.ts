"use server";

import { revalidatePath } from "next/cache";

import { orderedPair } from "@/lib/item-link";
import { createClient, getUser } from "@/lib/supabase/server";

/**
 * 잘 어울리는 옷 잇기 / 끊기.
 *
 * **한쪽에서만 이어도 양쪽에서 보인다.** 줄을 하나만 넣고 늘 작은 id 를 왼쪽에
 * 두기 때문이다 (lib/item-link.ts). 끊을 때도 같은 줄을 찾아 지운다.
 */
export async function linkItems(formData: FormData) {
  const pair = orderedPair(
    String(formData.get("id") ?? ""),
    String(formData.get("other") ?? ""),
  );
  if (!pair) return;

  const supabase = await createClient();
  const user = await getUser();
  if (!user) return;

  // 이미 이어 뒀으면 그냥 둔다 (두 번 눌러도 터지지 않게)
  await supabase
    .from("item_links")
    .upsert({ ...pair, user_id: user.id }, { onConflict: "user_id,item_a,item_b" });

  revalidatePath("/", "layout");
}

export async function unlinkItems(formData: FormData) {
  const pair = orderedPair(
    String(formData.get("id") ?? ""),
    String(formData.get("other") ?? ""),
  );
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
