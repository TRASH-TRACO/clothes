/**
 * 하루치 알림을 실제로 보내는 일.
 *
 * 저녁(내일 것)과 아침(오늘 것)이 하는 일이 글자 하나 빼고 같아서 여기에 뒀다.
 * 라우트는 "누가 불렀는지" 만 보고 이걸 부른다.
 */
import { addDays, seoulNow } from "./calendar";
import { messageTip } from "./day-parts";
import { DEFAULT_PLACE, isPlace, type Place } from "./places";
import { sendPush, type StoredSubscription } from "./push";
import { dayMessage, type Kind } from "./push-message";
import type { createAdminClient } from "./supabase/admin";
import { getDailyRange, weatherLabel } from "./weather";

type Admin = ReturnType<typeof createAdminClient>;
type Row = StoredSubscription & { user_id: string };

export type PushRun = {
  date: string;
  sent: number;
  gone: number;
  failed: number;
};

/** 아침엔 오늘, 저녁엔 내일 */
export function targetDate(kind: Kind): string {
  const today = seoulNow().date;
  return kind === "today" ? today : addDays(today, 1);
}

/**
 * 켜 둔 사람 모두에게 한 통씩.
 *
 * 사람별로 묶어서 돈다 — 한 사람이 폰과 노트북에서 켰으면 날씨는 한 번만
 * 받으면 되고, 두 기기에 같은 문구가 가야 한다.
 */
export async function runPush(supabase: Admin, kind: Kind): Promise<PushRun> {
  const date = targetDate(kind);
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("endpoint, user_id, p256dh, auth");
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as Row[];
  if (rows.length === 0) return { date, sent: 0, gone: 0, failed: 0 };

  const byUser = new Map<string, Row[]>();
  for (const row of rows) {
    const list = byUser.get(row.user_id);
    if (list) list.push(row);
    else byUser.set(row.user_id, [row]);
  }

  const places = await basePlaces(supabase, [...byUser.keys()]);
  const counts = { sent: 0, gone: 0, failed: 0 };
  const gone: string[] = [];
  const sent: string[] = [];

  for (const [userId, subscriptions] of byUser) {
    const place = places.get(userId) ?? DEFAULT_PLACE;
    const day = (await getDailyRange(place, date, date).catch(() => null))?.get(date) ?? null;
    const message = dayMessage(
      kind,
      day
        ? {
            placeName: place.name,
            // 최고·최저가 아니라 아침·낮·밤 체감이다. 앱 화면이 이미 이 셋으로
            // 말하므로, 눌러서 들어가면 알림에 적힌 숫자가 그대로 보인다.
            morning: day.morning,
            day: day.day,
            night: day.night,
            label: weatherLabel(day.code),
            tip: messageTip(day),
          }
        : null,
      date,
    );

    // 한 사람의 기기들은 같이 보낸다. 서로 기다릴 이유가 없다.
    const results = await Promise.all(
      subscriptions.map(async (row) => [row.endpoint, await sendPush(row, message)] as const),
    );
    for (const [endpoint, result] of results) {
      counts[result] += 1;
      if (result === "gone") gone.push(endpoint);
      if (result === "sent") sent.push(endpoint);
    }
  }

  // 죽은 구독은 지운다. 안 그러면 매일 같은 실패를 되풀이한다.
  if (gone.length > 0) {
    await supabase.from("push_subscriptions").delete().in("endpoint", gone);
  }
  // 보낸 것만 시각을 적는다. 설정 화면에서 "마지막으로 보낸 때" 를 보여준다.
  if (sent.length > 0) {
    await supabase
      .from("push_subscriptions")
      .update({ last_sent_at: new Date().toISOString() })
      .in("endpoint", sent);
  }

  return { date, ...counts };
}

/** 사람마다 정해 둔 기본 지역. 안 정했으면 목록에서 빠진다 (기본값으로 본다) */
async function basePlaces(supabase: Admin, userIds: string[]): Promise<Map<string, Place>> {
  const out = new Map<string, Place>();
  const { data } = await supabase
    .from("user_settings")
    .select("user_id, place_name, place_lat, place_lon")
    .in("user_id", userIds);

  for (const row of data ?? []) {
    const place = {
      name: row.place_name,
      lat: row.place_lat,
      lon: row.place_lon,
    };
    if (isPlace(place)) out.set(row.user_id, place);
  }
  return out;
}
