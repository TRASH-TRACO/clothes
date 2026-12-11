"use server";

import { revalidatePath } from "next/cache";

import { isMissingColumn } from "@/lib/data";
import { PHOTO_BUCKET } from "@/lib/supabase/env";
import { createClient, getUser } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/types";

/** 닉네임 길이 (schema.sql 의 check 와 같게) */
const NAME_MAX = 20;

/**
 * 헤더 오른쪽 위에 쓸 이름과 사진.
 *
 * 둘 다 비워도 된다 — 그때는 이메일 앞부분과 첫 글자를 쓴다 (lib/data.ts).
 */
export async function saveProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getUser();
  if (!user) return { ok: false, message: "로그인이 필요합니다." };

  const nickname = String(formData.get("nickname") ?? "").trim().slice(0, NAME_MAX) || null;
  const avatar = String(formData.get("avatar_path") ?? "").trim() || null;

  const supabase = await createClient();

  // 예전 사진은 바뀌었을 때만 지운다. 같은 걸 다시 올린 게 아니어야 한다.
  const { data: before } = await supabase
    .from("user_settings")
    .select("avatar_path")
    .eq("user_id", user.id)
    .maybeSingle();
  const old = typeof before?.avatar_path === "string" ? before.avatar_path : null;

  const { error } = await supabase
    .from("user_settings")
    .upsert({ user_id: user.id, nickname, avatar_path: avatar }, { onConflict: "user_id" });

  if (isMissingColumn(error)) {
    return {
      ok: false,
      message: "서버에 프로필 칸이 없습니다 (supabase/schema.sql 22번을 돌려주세요).",
    };
  }
  if (error) return { ok: false, message: error.message };

  if (old && old !== avatar) {
    // 쓸 데가 없어진 사진은 들고 있을 이유가 없다
    await supabase.storage.from(PHOTO_BUCKET).remove([old]);
  }

  revalidatePath("/", "layout");
  return { ok: true, message: "저장했습니다." };
}
