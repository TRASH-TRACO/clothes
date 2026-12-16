import "server-only";

import { cache } from "react";

import { SLOT_ORDER, isCategory, type Category } from "./categories";
import { isFelt, type Felt } from "./feedback";
import { linkedIds, type LinkRow } from "./item-link";
import { outfitTitle } from "./outfit-title";
import { DEFAULT_PLACE, isPlace, roundPlace, type Place } from "./places";
import { decryptSecret, hasAppSecret } from "./secret";
import { isSupabaseConfigured } from "./supabase/env";
import { weatherKind } from "./weather-codes";
import { createClient, getUser } from "./supabase/server";
import type {
  CartItem,
  CompareLogWithItems,
  Item,
  Outfit,
  OutfitFolder,
  OutfitWithItems,
  WearLog,
  WearLogWithItems,
} from "./types";

export type ItemQuery = {
  category?: Category;
  color?: string;
  q?: string;
  sort?: "recent" | "name";
  /**
   * 보관함을 어떻게 다룰지. 기본은 지금 입는 옷만.
   * 코디·추천·기록에서 안 입는 옷이 끼면 방해만 된다.
   */
  include?: "active" | "archived" | "all";
};

export const getItems = cache(async (query: ItemQuery = {}): Promise<Item[]> => {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  let builder = supabase.from("items").select("*");

  if (query.include === "archived") builder = builder.not("archived_at", "is", null);
  else if (query.include !== "all") builder = builder.is("archived_at", null);

  if (query.category) builder = builder.eq("category", query.category);
  if (query.color) builder = builder.eq("color_name", query.color);
  if (query.q) {
    // PostgREST 필터 문법을 깨뜨리는 문자는 제거한다
    const term = query.q.replace(/[,()*\\]/g, "").trim();
    if (term)
      builder = builder.or(
        `name.ilike.%${term}%,brand.ilike.%${term}%,subcategory.ilike.%${term}%`,
      );
  }

  builder =
    query.sort === "name"
      ? builder.order("name", { ascending: true })
      : builder.order("created_at", { ascending: false });

  const { data, error } = await builder;
  if (error) throw new Error(error.message);
  return (data ?? []) as Item[];
});

export const getItem = cache(async (id: string): Promise<Item | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("items").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Item) ?? null;
});

/** 옷장에 실제로 등록된 색상 목록 (필터용) */
export async function getColorFacets() {
  const items = await getItems();
  const map = new Map<string, { name: string; hex: string; count: number }>();
  for (const item of items) {
    const found = map.get(item.color_name);
    if (found) found.count += 1;
    else map.set(item.color_name, { name: item.color_name, hex: item.color_hex, count: 1 });
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

/** 이미 등록된 브랜드 목록 (많이 쓴 순). 오타로 중복이 늘지 않게 고르는 용도 */
export async function getBrands() {
  // 보관함까지 센다. 그 브랜드 옷을 다 보관했다고 이름이 사라지면 또 오타가 난다.
  const items = await getItems({ include: "all" });
  const map = new Map<string, { name: string; count: number }>();
  for (const item of items) {
    const brand = item.brand?.trim();
    if (!brand) continue;
    // 표기가 갈려도 한 줄로 모은다 (Carhartt / carhartt)
    const key = brand.toLowerCase();
    const found = map.get(key);
    if (found) found.count += 1;
    else map.set(key, { name: brand, count: 1 });
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export async function getCategoryCounts() {
  const items = await getItems();
  const counts = {} as Record<Category, number>;
  for (const slot of SLOT_ORDER) counts[slot] = 0;
  for (const item of items) counts[item.category] += 1;
  return counts;
}

type OutfitRow = Outfit & {
  outfit_items: { slot: Category; layer?: number | null; items: Item | null }[];
};

const OUTFIT_SELECT = "*, outfit_items(slot, layer, items(*))";
/**
 * schema.sql 16 번(레이어드)을 아직 안 돌렸을 때 쓰는 셀렉트.
 *
 * `layer` 는 **컬럼**이라 없으면 쿼리 자체가 400 이 난다. 테이블이 없을 때와 달리
 * 빈 목록으로 넘길 수도 없다 — 코디는 멀쩡히 있으니까. 그래서 한 번 더 물어본다.
 * 겹쳐 입기만 못 할 뿐 나머지는 그대로 돈다.
 */
const OUTFIT_SELECT_PLAIN = "*, outfit_items(slot, items(*))";

/**
 * 코디 보드와 같은 순서로 세운다 — 분류는 모자 → 아우터 → 상의 …,
 * 같은 분류 안에서는 **안에서 겉으로**(layer 오름차순).
 *
 * 분류당 한 벌이 아니라 여러 벌이 들어올 수 있다 (레이어드).
 */
function toOutfit(row: OutfitRow): OutfitWithItems {
  const rank = new Map(SLOT_ORDER.map((slot, index) => [slot, index]));
  const items = [...row.outfit_items]
    .sort(
      (a, b) =>
        (rank.get(a.slot) ?? 99) - (rank.get(b.slot) ?? 99) || (a.layer ?? 0) - (b.layer ?? 0),
    )
    .map((entry) => ({ slot: entry.slot, layer: entry.layer ?? 0, item: entry.items }));
  return { ...row, items };
}

export const getOutfits = cache(async (): Promise<OutfitWithItems[]> => {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const ask = (select: string) =>
    supabase.from("outfits").select(select).order("created_at", { ascending: false });

  let { data, error } = await ask(OUTFIT_SELECT);
  // layer 컬럼을 아직 안 만들었으면 그것만 빼고 다시 묻는다
  if (isMissingColumn(error)) ({ data, error } = await ask(OUTFIT_SELECT_PLAIN));
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as OutfitRow[]).map(toOutfit);
});

/**
 * 코디 폴더. 기본 폴더가 맨 앞, 그다음 만든 순서.
 *
 * 기본 폴더는 처음 코디를 저장할 때 만들어진다 (app/actions/outfits.ts).
 * 그전에는 빈 목록이라, 화면에서는 "기본" 하나만 있는 것처럼 굴면 된다.
 */
export const getOutfitFolders = cache(async (): Promise<OutfitFolder[]> => {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("outfit_folders")
    .select("*")
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });
  // 스키마를 아직 안 올렸으면 폴더가 없는 것처럼 군다 (코디는 그대로 보인다)
  if (error) {
    if (!isMissingTable(error)) console.error("[outfits] outfit_folders", error.message);
    return [];
  }
  return (data ?? []) as OutfitFolder[];
});

export const getOutfit = cache(async (id: string): Promise<OutfitWithItems | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const ask = (select: string) =>
    supabase.from("outfits").select(select).eq("id", id).maybeSingle();

  let { data, error } = await ask(OUTFIT_SELECT);
  if (isMissingColumn(error)) ({ data, error } = await ask(OUTFIT_SELECT_PLAIN));
  if (error) throw new Error(error.message);
  return data ? toOutfit(data as unknown as OutfitRow) : null;
});

/**
 * schema.sql 의 해당 부분을 아직 안 돌렸으면 테이블이 없다.
 * 그때 화면 전체가 죽는 대신 빈 화면으로 두고, 저장할 때 진짜 이유를 보여준다.
 *
 * 코드가 둘이다. 포스트그레스가 직접 답할 때는 42P01 이고, PostgREST 가 제 스키마
 * 목록에서 못 찾으면 PGRST205 를 준다. 후자를 빼먹으면 스키마를 안 올린 사람에게
 * 페이지가 통째로 500 이 난다.
 */
function isMissingTable(error: { code?: string } | null) {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

/**
 * 테이블은 있는데 **컬럼**이 없다. 나중에 더한 칸을 아직 안 만든 경우다.
 *
 * 테이블이 없을 때와 다르게 빈 목록으로 넘길 수가 없다 — 나머지 칸의 값은 멀쩡히
 * 있으니 그걸 보여줘야 한다. 그래서 부르는 쪽이 그 칸만 빼고 다시 묻는다.
 *
 * 코드가 둘인 건 테이블 때와 같은 이유다. 읽을 때는 포스트그레스가 42703 을 주고,
 * 쓸 때는 PostgREST 가 제 스키마 목록에서 못 찾아 PGRST204 를 준다.
 */
export function isMissingColumn(error: { code?: string } | null) {
  return error?.code === "42703" || error?.code === "PGRST204";
}

/**
 * 칸은 있는데 **그 값을 아직 못 받는다** (check 제약에 걸렸다).
 *
 * 고를 수 있는 값을 늘린 뒤 SQL 을 아직 안 돌린 경우다. 예: 체감을 다섯 칸으로
 * 늘렸는데 wear_logs 의 check 가 아직 셋만 받는다. 부르는 쪽이 옛 값으로 바꿔
 * 다시 넣는다 — 기록 자체가 통째로 안 남는 것보다 낫다.
 */
export function isCheckViolation(error: { code?: string } | null) {
  return error?.code === "23514";
}

type WearLogRow = WearLog & {
  outfits:
    | (Pick<Outfit, "id" | "name" | "photo_path"> & {
        outfit_items: { items: { name: string } | null }[];
      })
    | null;
  wear_log_items: { items: Item | null }[];
};

// 코디 이름은 선택이라, 안 지은 코디를 부르려면 그 코디에 든 옷 이름이 필요하다
const WEAR_SELECT =
  "*, outfits(id, name, photo_path, outfit_items(items(name))), wear_log_items(items(*))";

function toWearLog(row: WearLogRow): WearLogWithItems {
  const outfit = row.outfits;
  return {
    ...row,
    outfit: outfit
      ? {
          id: outfit.id,
          name: outfit.name,
          photo_path: outfit.photo_path,
          title: outfitTitle(
            outfit.name,
            outfit.outfit_items.map((entry) => entry.items?.name ?? "").filter(Boolean),
          ),
        }
      : null,
    // 코디 슬롯 순서대로 세워야 카드가 늘 같은 순서로 보인다
    items: row.wear_log_items
      .map((entry) => entry.items)
      .filter((item): item is Item => item !== null)
      .sort((a, b) => SLOT_ORDER.indexOf(a.category) - SLOT_ORDER.indexOf(b.category)),
  };
}

/** 달력 한 판에 뿌릴 기록. from/to 는 YYYY-MM-DD (양 끝 포함) */
export const getWearLogs = cache(async (from: string, to: string): Promise<WearLogWithItems[]> => {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("wear_logs")
    .select(WEAR_SELECT)
    .gte("worn_on", from)
    .lte("worn_on", to)
    .order("worn_on", { ascending: true });
  if (isMissingTable(error)) return [];
  if (error) throw new Error(error.message);
  return ((data ?? []) as WearLogRow[]).map(toWearLog);
});

/**
 * "이 날씨와 비슷했던 날" 을 고를 때 쓸 후보 전부.
 *
 * **날짜를 누를 때마다 서버를 부르지 않으려고** 달력을 그릴 때 한 번만 받는다.
 * 예전에는 날짜를 누르면 서버 액션(findSimilarDay)이 나갔는데, 서버 액션은
 * 지금 화면의 서버 컴포넌트를 통째로 다시 그려서 돌려준다 — 날짜 하나 눌렀을
 * 뿐인데 그 달의 기록과 날씨를 다시 받아오고 있었다.
 *
 * 고르는 셈 자체는 아무것도 안 묻는 함수라 (lib/similar-day.ts) 받아 온 뒤
 * 서버에서 날짜별로 한 번씩 돌리면 된다.
 *
 * 가벼운 칸만 받는다 — 옷은 id 만, 날씨는 기온과 코드만.
 */
export type WearCandidate = {
  date: string;
  high: number;
  low: number;
  code: number;
  /** 코드를 큰 분류로 묶은 것. 고르는 쪽(lib/similar-day.ts)이 이걸 본다 */
  kind: string;
  itemIds: string[];
  felt: Felt | null;
};

/** 몇 날까지 거슬러 볼지. 하루 한 줄이라 1년을 훌쩍 넘는다 */
const POOL_DAYS = 400;

/**
 * 이 옷과 잘 어울린다고 이어 둔 옷들.
 *
 * 줄은 하나인데 양쪽을 다 뜻하므로 (supabase/schema.sql 21) 두 칸을 다 보고
 * 찾는다. `ready` 는 테이블이 있는지다 — 아직 SQL 을 안 돌렸으면 이 구역을
 * 통째로 숨겨서, 눌러 봐야 안 되는 단추를 안 보여준다.
 */
export const getLinkedItems = cache(
  async (
    itemId: string,
  ): Promise<{ ready: boolean; rows: LinkRow[]; items: Item[]; clashes: Item[] }> => {
    if (!isSupabaseConfigured()) return { ready: false, rows: [], items: [], clashes: [] };
    const supabase = await createClient();

    const { ready, rows } = await readLinks(supabase, itemId);
    if (!ready) return { ready: false, rows: [], items: [], clashes: [] };

    const match = linkedIds(rows, itemId, "match");
    const clash = linkedIds(rows, itemId, "clash");
    const ids = [...match, ...clash];
    if (ids.length === 0) return { ready: true, rows, items: [], clashes: [] };

    const { data: items } = await supabase.from("items").select("*").in("id", ids);
    const byId = new Map(((items ?? []) as Item[]).map((one) => [one.id, one]));
    // 이어 둔 순서가 아니라 이름 순으로 보여준다. 목록이 들쭉날쭉하지 않게
    const pick = (list: string[]) =>
      list
        .map((id) => byId.get(id))
        .filter((one): one is Item => Boolean(one))
        .sort((one, other) => one.name.localeCompare(other.name, "ko"));

    return { ready: true, rows, items: pick(match), clashes: pick(clash) };
  },
);

/**
 * 이어 둔 짝 **전부**. 코디 만들 때 "고른 옷과 어울리는 것" 을 띄우려고 쓴다.
 *
 * 한 벌씩 묻지 않는다 (getLinkedItems). 코디 보드는 고를 때마다 짝이 바뀌는데
 * 그때마다 서버를 부르면 누를 때마다 기다리게 된다. 줄 하나가 uuid 둘이라
 * 수천 벌을 이어 둬도 한 번에 받아 들고 있을 만하다.
 *
 * 표가 아직 없으면 ready:false 로 돌아온다 (schema.sql 21 을 안 돌린 상태).
 * 그때는 코디 화면이 추천 없이 그대로 돈다.
 */
export const getAllLinks = cache(async (): Promise<{ ready: boolean; rows: LinkRow[] }> => {
  if (!isSupabaseConfigured()) return { ready: false, rows: [] };
  return readLinks(await createClient());
});

/**
 * 이어 둔 줄 읽기.
 *
 * `kind` 칸은 schema.sql **23 번을 돌려야** 생긴다. 안 돌린 서버에 그 칸을
 * 달라고 하면 줄이 하나도 안 온다 — 그러면 이어 둔 게 통째로 사라진 것처럼
 * 보인다. 그래서 칸이 없다고 하면 칸 없이 한 번 더 묻는다. 그렇게 받은 줄은
 * 전부 `match` 로 읽힌다 (lib/item-link.ts 의 rowKind).
 */
async function readLinks(
  supabase: Awaited<ReturnType<typeof createClient>>,
  itemId?: string,
): Promise<{ ready: boolean; rows: LinkRow[] }> {
  const ask = (columns: string) => {
    const query = supabase.from("item_links").select(columns);
    return itemId ? query.or(`item_a.eq.${itemId},item_b.eq.${itemId}`) : query;
  };

  let { data, error } = await ask("item_a, item_b, kind");
  if (isMissingColumn(error)) ({ data, error } = await ask("item_a, item_b"));

  if (isMissingTable(error)) return { ready: false, rows: [] };
  if (error) return { ready: true, rows: [] };
  return { ready: true, rows: (data ?? []) as unknown as LinkRow[] };
}

export const getWearPool = cache(async (): Promise<WearCandidate[]> => {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();

  const { data: logs, error } = await supabase
    .from("wear_logs")
    .select("worn_on, felt, wear_log_items(item_id)")
    .order("worn_on", { ascending: false })
    .limit(POOL_DAYS);
  if (error || !logs || logs.length === 0) return [];

  type LogRow = { worn_on: string; felt: string | null; wear_log_items: { item_id: string }[] };
  const rows = logs as LogRow[];

  // 옷을 안 적고 지역만 남긴 날은 권할 게 없다
  const worn = rows.filter((row) => row.wear_log_items.length > 0);
  if (worn.length === 0) return [];

  const oldest = worn[worn.length - 1].worn_on;
  const { data: days } = await supabase
    .from("daily_weather")
    .select("on_date, code, temp_high, temp_low")
    .gte("on_date", oldest)
    .not("temp_high", "is", null)
    .not("temp_low", "is", null);

  type DayRow = { on_date: string; code: number | null; temp_high: number; temp_low: number };
  const byDate = new Map((days ?? []).map((day) => [(day as DayRow).on_date, day as DayRow]));

  const pool: WearCandidate[] = [];
  for (const row of worn) {
    const day = byDate.get(row.worn_on);
    if (!day) continue;
    pool.push({
      date: row.worn_on,
      high: day.temp_high,
      low: day.temp_low,
      code: day.code ?? 0,
      kind: weatherKind(day.code ?? 0),
      itemIds: row.wear_log_items.map((entry) => entry.item_id),
      felt: isFelt(row.felt) ? row.felt : null,
    });
  }
  return pool;
});

export const getWearLog = cache(async (date: string): Promise<WearLogWithItems | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("wear_logs")
    .select(WEAR_SELECT)
    .eq("worn_on", date)
    .maybeSingle();
  if (isMissingTable(error)) return null;
  if (error) throw new Error(error.message);
  return data ? toWearLog(data as WearLogRow) : null;
});

/**
 * 비교 기록을 며칠치 남길지.
 *
 * 살지 말지 고민하는 동안 다시 열어보는 게 목적이라 일주일이면 넉넉하다.
 * 읽을 때 걸러내고, 저장할 때 지난 줄을 지운다 (app/actions/compare.ts).
 */
export const COMPARE_LOG_DAYS = 7;

/** 일주일 안에 견준 것들. 최근 것이 먼저 */
export const getCompareLogs = cache(async (): Promise<CompareLogWithItems[]> => {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const since = new Date(Date.now() - COMPARE_LOG_DAYS * 86_400_000).toISOString();
  // items 로 가는 길이 둘이라 (기준/상대) 어느 쪽인지 제약 이름으로 짚어 준다
  const { data, error } = await supabase
    .from("compare_logs")
    .select(
      "*, base:items!compare_logs_base_item_id_fkey(*), other:items!compare_logs_other_item_id_fkey(*)",
    )
    .gte("created_at", since)
    .order("created_at", { ascending: false });
  // 기록은 곁다리다. 스키마를 안 올렸든 뭐가 잘못됐든, 비교 자체는 돼야 한다.
  if (error) {
    if (!isMissingTable(error)) console.error("[compare] compare_logs", error.message);
    return [];
  }
  return (data ?? []) as CompareLogWithItems[];
});

/** 이 옷이 들어간 코디. 코디 수가 많지 않아 한 번 받아온 목록에서 골라낸다 */
export const getOutfitsWithItem = cache(async (itemId: string): Promise<OutfitWithItems[]> => {
  const outfits = await getOutfits();
  return outfits.filter((outfit) => outfit.items.some((entry) => entry.item?.id === itemId));
});

/** 환경변수로 박아둔 기본 지역 (설정 화면을 아직 안 쓴 경우의 대비책) */
function envPlace(): Place | null {
  const place = {
    name: process.env.WEATHER_CITY || "기본 지역",
    lat: Number(process.env.WEATHER_LAT),
    lon: Number(process.env.WEATHER_LON),
  };
  return isPlace(place) ? roundPlace(place) : null;
}

/**
 * 날씨를 볼 기본 지역.
 * 접속 위치로 추정하지 않는다. 날씨는 그날의 기록이라 추정값이 남으면 곤란하다.
 */
/**
 * 헤더 오른쪽 위 단추에 쓸 것.
 *
 * 이메일/비밀번호로 로그인하므로 이름도 사진도 받아 둔 게 없다. 안 정했으면
 * **이메일 앞부분**을 이름 대신 쓴다 (gm27376@… → gm27376).
 *
 * 칸을 아직 안 만들었어도(schema.sql 22) 헤더는 떠야 하므로, 없으면 조용히
 * 이메일만 들고 돌아간다.
 */
export type Profile = {
  /** 보여줄 이름. 늘 뭔가 들어 있다 */
  name: string;
  /** 직접 정한 이름인지 (설정 화면이 빈 칸으로 둘지 정할 때 쓴다) */
  nickname: string | null;
  avatarPath: string | null;
  email: string | null;
};

/** @ 앞부분. 그것도 없으면 "나" */
function nameFromEmail(email: string | null): string {
  const local = (email ?? "").split("@")[0]?.trim();
  return local && local.length > 0 ? local : "나";
}

export const getProfile = cache(async (): Promise<Profile | null> => {
  const user = await getUser();
  if (!user) return null;

  const fallback: Profile = {
    name: nameFromEmail(user.email),
    nickname: null,
    avatarPath: null,
    email: user.email,
  };
  if (!isSupabaseConfigured()) return fallback;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_settings")
    .select("nickname, avatar_path")
    .maybeSingle();

  // 칸이 없으면(22번을 안 돌렸으면) 이메일만으로 간다
  if (error || !data) return fallback;

  const nickname = typeof data.nickname === "string" ? data.nickname.trim() : "";
  return {
    name: nickname || fallback.name,
    nickname: nickname || null,
    avatarPath: typeof data.avatar_path === "string" && data.avatar_path ? data.avatar_path : null,
    email: user.email,
  };
});

export const getBasePlace = cache(async (): Promise<Place> => {
  const fallback = envPlace() ?? DEFAULT_PLACE;
  if (!isSupabaseConfigured()) return fallback;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_settings")
    .select("place_name, place_lat, place_lon")
    .maybeSingle();

  if (error || !data) return fallback;

  const place = { name: data.place_name, lat: data.place_lat, lon: data.place_lon };
  return isPlace(place) ? roundPlace(place) : fallback;
});

/** 기본 지역을 직접 정해 뒀는지 (안 정했으면 설정하라고 안내한다) */
export const hasBasePlace = cache(async (): Promise<boolean> => {
  if (!isSupabaseConfigured()) return false;
  const supabase = await createClient();
  // 지역은 안 정하고 API 키만 넣어도 한 줄이 생긴다. 줄이 있는지가 아니라
  // 지역이 적혀 있는지를 봐야 한다.
  const { data, error } = await supabase.from("user_settings").select("place_name").maybeSingle();
  return !error && Boolean(data?.place_name);
});

/**
 * 이 사람이 맡겨 둔 Anthropic API 키.
 *
 * 평문은 여기서만 만들어지고 화면으로는 절대 안 나간다.
 * 못 푸는 값이면(APP_SECRET 을 바꿨다거나) 없는 것처럼 군다.
 */
export const getUserClaudeKey = cache(async (): Promise<string | null> => {
  if (!isSupabaseConfigured() || !hasAppSecret()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_settings")
    .select("anthropic_key_cipher")
    .maybeSingle();
  if (error || !data?.anthropic_key_cipher) return null;
  return decryptSecret(data.anthropic_key_cipher);
});

/** 화면에 보여줄 꼬리만 남긴 표시. 없으면 null */
export const getClaudeKeyHint = cache(async (): Promise<string | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_settings")
    .select("anthropic_key_hint")
    .maybeSingle();
  if (error) return null;
  return data?.anthropic_key_hint ?? null;
});

/** 그날 따로 적어 둔 지역 (여행 등). 없으면 null */
export function logPlace(log: WearLog | null | undefined): Place | null {
  if (!log) return null;
  const place = { name: log.place_name, lat: log.place_lat, lon: log.place_lon };
  return isPlace(place) ? roundPlace(place) : null;
}

/**
 * 장바구니. **안 산 것이 먼저**, 그 안에서는 최근에 담은 순.
 *
 * 산 것은 지우지 않고 아래로 내린다 — 또 사지 않으려고 남겨 두는 값이다.
 */
export const getCartItems = cache(async (): Promise<CartItem[]> => {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cart_items")
    .select("*")
    .order("bought_at", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: false });

  // 스키마를 아직 안 올렸으면 빈 장바구니처럼 군다 (다른 화면은 그대로 돈다)
  if (error) {
    if (!isMissingTable(error)) console.error("[cart] cart_items", error.message);
    return [];
  }
  return (data ?? []).map(toCartItem);
});

export const getCartItem = cache(async (id: string): Promise<CartItem | null> => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("cart_items").select("*").eq("id", id).maybeSingle();
  if (error || !data) return null;
  return toCartItem(data);
});

/** DB 의 jsonb·숫자를 믿지 않고 걸러 낸다 */
function toCartItem(row: Record<string, unknown>): CartItem {
  const measurements: Record<string, number> = {};
  const raw = row.measurements;
  if (raw && typeof raw === "object") {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value === "number" && Number.isFinite(value)) measurements[key] = value;
    }
  }
  return {
    ...(row as unknown as CartItem),
    category: isCategory(row.category) ? row.category : null,
    measurements,
  };
}
