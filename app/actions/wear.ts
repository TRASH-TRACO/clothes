"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isValidDate, monthOf } from "@/lib/calendar";
import { isFelt } from "@/lib/feedback";
import { SENT, SENT_FIELD, wasSent } from "@/lib/form-guard";
import { isCheckViolation } from "@/lib/data";
import { isPlace, roundPlace } from "@/lib/places";
import { getBasePlace } from "@/lib/data";
import { freezeDay, resetStoredDay, storeDay } from "@/lib/weather-store";
import { createClient, getUser } from "@/lib/supabase/server";
import type { ActionState } from "@/lib/types";

function fail(message: string): ActionState {
  return { ok: false, message };
}

/**
 * 그날 입은 옷을 저장한다. 하루에 한 줄이라 같은 날짜면 덮어쓴다.
 * 코디를 골랐어도 구성 옷을 복사해 두므로, 나중에 코디를 고쳐도 지난 기록은 그대로다.
 */
/**
 * 체감 다섯 칸을 아직 못 받는 DB 에서 대신 넣을 값 (supabase/schema.sql 19번).
 * '약간' 은 가까운 쪽으로 눕힌다.
 */
const FELT_FALLBACK = { cool: "cold", warm: "hot" } as const;

export async function saveWearLog(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const date = String(formData.get("worn_on") ?? "");
  if (!isValidDate(date)) return fail("날짜가 올바르지 않습니다.");

  const itemIds = [...new Set(formData.getAll("item_ids").map(String).filter(Boolean))];

  // 그날 있던 곳. 안 고르면 기본 지역을 쓴다는 뜻이라 null로 둔다.
  const candidate = {
    name: String(formData.get("place_name") ?? "").trim(),
    lat: Number(formData.get("place_lat")),
    lon: Number(formData.get("place_lon")),
  };
  const place = isPlace(candidate) ? roundPlace(candidate) : null;

  // 옷을 안 골라도 "이 날은 부산에 있었다"만 남길 수 있어야 한다
  if (itemIds.length === 0 && !place) {
    return fail("입은 옷을 고르거나, 그날 있던 지역을 남겨주세요.");
  }

  const memo = String(formData.get("memo") ?? "").trim() || null;
  const feltInput = formData.get("felt");
  const felt = isFelt(feltInput) ? feltInput : null;
  const requestedOutfit = String(formData.get("outfit_id") ?? "").trim() || null;

  const supabase = await createClient();
  const user = await getUser();
  if (!user) return fail("로그인이 필요합니다.");

  // 남의 코디 id가 들어오면 그냥 연결을 끊는다 (기록 자체는 살린다)
  let outfitId: string | null = null;
  if (requestedOutfit) {
    const { data } = await supabase
      .from("outfits")
      .select("id")
      .eq("id", requestedOutfit)
      .eq("user_id", user.id)
      .maybeSingle();
    outfitId = data?.id ?? null;
  }

  // 지역 지정을 지운 건지 알아야 한다. 지웠을 때만 날씨를 되돌린다.
  const { data: before } = await supabase
    .from("wear_logs")
    .select("place_name")
    .eq("user_id", user.id)
    .eq("worn_on", date)
    .maybeSingle();
  const hadPlace = Boolean(before?.place_name);

  const save = (value: string | null) =>
    supabase
      .from("wear_logs")
      .upsert(
        {
          user_id: user.id,
          worn_on: date,
          outfit_id: outfitId,
          memo,
          felt: value,
          place_name: place?.name ?? null,
          place_lat: place?.lat ?? null,
          place_lon: place?.lon ?? null,
        },
        { onConflict: "user_id,worn_on" },
      )
      .select("id")
      .single();

  let { data: log, error } = await save(felt);

  // 체감이 다섯 칸으로 늘기 전의 DB 는 '약간' 을 못 받는다 (schema.sql 19번).
  // 그때는 가까운 옛 값으로 바꿔 넣는다 — 기록이 통째로 안 남는 것보다 낫다.
  if (error && isCheckViolation(error) && felt && felt in FELT_FALLBACK) {
    ({ data: log, error } = await save(FELT_FALLBACK[felt as keyof typeof FELT_FALLBACK]));
  }
  if (error || !log) return fail(error?.message ?? "기록을 저장하지 못했습니다.");

  /**
   * **옷 칸이 폼에 없었으면 적어 둔 옷을 안 지운다** (lib/form-guard.ts).
   *
   * 여기는 늘 "지우고 다시 넣는" 식이라, 옷 칸만 빠진 저장이 들어오면 그날 입은
   * 옷이 통째로 사라진다. 지역만 고치려다 그렇게 되면 안 된다.
   */
  if (wasSent(formData.getAll(SENT_FIELD).map(String), SENT.items)) {
    const { error: clearError } = await supabase
      .from("wear_log_items")
      .delete()
      .eq("wear_log_id", log.id);
    if (clearError) return fail(clearError.message);

    if (itemIds.length > 0) {
      const { error: itemsError } = await supabase
        .from("wear_log_items")
        .insert(itemIds.map((itemId) => ({ wear_log_id: log.id, item_id: itemId })));
      if (itemsError) return fail(itemsError.message);
    }
  }

  // 지역을 정했으면 그 지역 날씨를 받아 저장한다.
  // 정해 뒀던 걸 지웠으면 기본 지역 값으로 되돌린다.
  // 둘 다 아니면 지금 기본 지역으로 굳혀만 둔다 — 기록을 남긴 날이므로
  // 나중에 기본 지역을 바꿔도 이 날 날씨는 따라 바뀌면 안 된다.
  if (place) await storeDay(date, place);
  else if (hadPlace) await resetStoredDay(date, await getBasePlace());
  else await freezeDay(date, await getBasePlace());

  // 옷·코디·기록은 홈, 옷장, 코디 만들기, 캘린더에 걸쳐 나온다.
  // 경로를 하나씩 적으면 빠뜨리는 곳이 생기고, 이동 캐시 때문에 옛 값이 남는다.
  // 바꿀 일이 잦지 않으니 통째로 비운다.
  revalidatePath("/", "layout");
  redirect(`/calendar?m=${monthOf(date)}`);
}

/**
 * **그날 체감만** 고친다.
 *
 * 달력에서 날짜를 누르면 그날 입은 옷이 뜨는데, 거기서 "추웠다" 하나 적으려고
 * 수정 화면까지 들어가야 했다. 그 화면은 옷·지역·메모를 전부 다시 올리는
 * 자리라, 한 칸 적자고 열기엔 과하다.
 *
 * 그래서 이 길은 **그 칸 하나만** 건드린다. 이미 있는 줄에만 쓰고, 없으면
 * 아무 일도 안 한다 (옷을 고른 날에만 보여주므로 줄은 반드시 있다).
 * 날씨·옷·지역은 손대지 않는다.
 *
 * 같은 값을 다시 누르면 지운다 (null).
 */
export async function setFelt(formData: FormData): Promise<void> {
  const date = String(formData.get("worn_on") ?? "");
  if (!isValidDate(date)) return;

  const input = formData.get("felt");
  const felt = isFelt(input) ? input : null;

  const supabase = await createClient();
  const user = await getUser();
  if (!user) return;

  const write = (value: string | null) =>
    supabase.from("wear_logs").update({ felt: value }).eq("user_id", user.id).eq("worn_on", date);

  let { error } = await write(felt);
  // 다섯 칸을 아직 못 받는 DB (schema.sql 19번). 가까운 옛 값으로 눕힌다
  if (error && isCheckViolation(error) && felt && felt in FELT_FALLBACK) {
    ({ error } = await write(FELT_FALLBACK[felt as keyof typeof FELT_FALLBACK]));
  }
  if (error) return;

  revalidatePath("/", "layout");
}

export async function deleteWearLog(formData: FormData) {
  const date = String(formData.get("worn_on") ?? "");
  if (!isValidDate(date)) return;

  const supabase = await createClient();
  const user = await getUser();
  if (!user) return;

  // 지역을 적어 둔 날이었는지 먼저 본다. 지우고 나면 알 수 없다.
  const { data: before } = await supabase
    .from("wear_logs")
    .select("place_name")
    .eq("user_id", user.id)
    .eq("worn_on", date)
    .maybeSingle();

  await supabase.from("wear_logs").delete().eq("user_id", user.id).eq("worn_on", date);

  // 지역 기록도 같이 사라졌으니 기본 지역 값으로 되돌린다.
  // 지역을 안 적었던 날이면 날씨는 그대로 둔다 (지난 날씨는 기록이다).
  if (before?.place_name) await resetStoredDay(date, await getBasePlace());

  // 옷·코디·기록은 홈, 옷장, 코디 만들기, 캘린더에 걸쳐 나온다.
  // 경로를 하나씩 적으면 빠뜨리는 곳이 생기고, 이동 캐시 때문에 옛 값이 남는다.
  // 바꿀 일이 잦지 않으니 통째로 비운다.
  revalidatePath("/", "layout");
  redirect(`/calendar?m=${monthOf(date)}`);
}
