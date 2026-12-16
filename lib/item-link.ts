/**
 * 잘 어울리는 옷 잇기.
 *
 * **짝이지 방향이 아니다.** A 에서 B 를 이으면 B 에서도 A 가 보여야 한다.
 * 줄을 두 개 넣어 그걸 흉내 내면 언젠가 한쪽만 지워진다 — 그래서 **한 줄만**
 * 넣고, 늘 작은 id 를 왼쪽에 둔다. 그러면 (A,B) 로 넣든 (B,A) 로 넣든 같은
 * 줄이 되어 한쪽에서 이어도 양쪽에서 보인다 (supabase/schema.sql 21).
 *
 * 아무것도 안 문다 (bin/check-item-link.ts 에서 바로 돌린다).
 */

/**
 * 무슨 사이인지. **한 짝은 둘 중 하나지 둘 다일 수 없다** (schema.sql 23).
 *
 * 'match' 는 같이 입으면 좋은 짝, 'clash' 는 같이 입으면 안 되는 짝이다.
 * 23번을 안 돌린 서버에서 온 줄에는 이 칸이 없다 — 그때는 전부 'match' 다.
 */
export const LINK_KINDS = ["match", "clash"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export type LinkRow = { item_a: string; item_b: string; kind?: LinkKind | null };

export function isLinkKind(value: unknown): value is LinkKind {
  return typeof value === "string" && (LINK_KINDS as readonly string[]).includes(value);
}

/** 이 줄이 무슨 사이인지. 안 적혀 있으면 'match' */
export function rowKind(row: LinkRow): LinkKind {
  return row.kind === "clash" ? "clash" : "match";
}

/**
 * 넣을 한 줄. 같은 옷끼리거나 빈 값이면 null 이다.
 * 글자 순서로 세운다 — uuid 는 글자로 비교해도 늘 같은 쪽이 앞선다.
 */
export function orderedPair(one: string, other: string): LinkRow | null {
  const a = one.trim();
  const b = other.trim();
  if (!a || !b || a === b) return null;
  return a < b ? { item_a: a, item_b: b } : { item_a: b, item_b: a };
}

/** 이 줄에서 **내가 아닌 쪽**. 내 것이 아니면 null */
export function otherSide(row: LinkRow, id: string): string | null {
  if (row.item_a === id) return row.item_b;
  if (row.item_b === id) return row.item_a;
  return null;
}

/** 이 옷에 **그 사이로** 이어진 옷들. 중복은 한 번만, 받은 순서를 지킨다 */
export function linkedIds(
  rows: readonly LinkRow[],
  id: string,
  kind: LinkKind = "match",
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (rowKind(row) !== kind) continue;
    const other = otherSide(row, id);
    if (!other || seen.has(other)) continue;
    seen.add(other);
    out.push(other);
  }
  return out;
}

/**
 * **고른 옷들이 불러내는 옷.** 코디 만들 때 쓴다.
 *
 * 돌려주는 건 `추천할 옷 id → 그 옷을 불러낸 고른 옷 id 들` 이다. 왜 떴는지를
 * 같이 들고 다녀야 "청바지와 어울림" 이라고 적어 줄 수 있다. 이유 없이 위로
 * 올라온 옷은 그냥 순서가 이상한 목록이다.
 *
 * **이미 고른 옷도 빼지 않는다.** 처음엔 뺐는데, 권한 옷을 누르는 순간 그
 * 옷이 목록에서 제자리를 잃고 손가락 밑에서 튀었다. 그대로 두면 자리도
 * 안 바뀌고, 고르고 나서도 "이 둘은 어울리는 조합" 이라고 남아 있다.
 */
export function linkedTo(
  rows: readonly LinkRow[],
  picked: readonly string[],
  kind: LinkKind = "match",
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const chosen = new Set(picked.filter(Boolean));
  if (chosen.size === 0) return out;

  for (const row of rows) {
    if (rowKind(row) !== kind) continue;
    // 짝이지 방향이 아니다. 양쪽에서 다 본다
    for (const [one, other] of [
      [row.item_a, row.item_b],
      [row.item_b, row.item_a],
    ] as const) {
      if (!chosen.has(one)) continue;
      const reasons = out.get(other);
      if (!reasons) out.set(other, [one]);
      else if (!reasons.includes(one)) reasons.push(one);
    }
  }
  return out;
}

/**
 * **고른 것들 안에서** 안 어울린다고 적어 둔 짝.
 *
 * 코디를 다 짜 놓고 저장하려는데 그제서야 "이 둘은 아니었지" 하면 늦다.
 * 고르는 동안 알려주려고 쓴다. 한 짝이 한 번만 나오게 세운다.
 */
export function clashesAmong(
  rows: readonly LinkRow[],
  picked: readonly string[],
): [string, string][] {
  const chosen = new Set(picked.filter(Boolean));
  const out: [string, string][] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    if (rowKind(row) !== "clash") continue;
    if (!chosen.has(row.item_a) || !chosen.has(row.item_b)) continue;
    const key = `${row.item_a}|${row.item_b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push([row.item_a, row.item_b]);
  }
  return out;
}

/**
 * 두 옷 사이에 적혀 있는 것. 아무것도 안 적혀 있으면 null.
 *
 * 한 짝은 **둘 중 하나**라서, 잘 어울린다고 적어 둔 짝을 안 어울린다고 다시
 * 적으면 덮어쓴다 (반대도 같다). 고를 수 있는 목록에서는 어느 쪽이든 이미
 * 적힌 짝을 뺀다 — 적어 둔 걸 바꾸려면 끊고 다시 잇는다.
 */
export function linkKind(rows: readonly LinkRow[], one: string, other: string): LinkKind | null {
  const pair = orderedPair(one, other);
  if (!pair) return null;
  const found = rows.find((row) => row.item_a === pair.item_a && row.item_b === pair.item_b);
  return found ? rowKind(found) : null;
}

/** 이미 이어져 있는지 (어느 쪽으로든) */
export function isLinked(rows: readonly LinkRow[], one: string, other: string): boolean {
  return linkKind(rows, one, other) !== null;
}
