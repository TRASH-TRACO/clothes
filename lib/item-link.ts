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

export type LinkRow = { item_a: string; item_b: string };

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

/** 이 옷에 이어진 옷들. 중복은 한 번만, 받은 순서를 지킨다 */
export function linkedIds(rows: readonly LinkRow[], id: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const other = otherSide(row, id);
    if (!other || seen.has(other)) continue;
    seen.add(other);
    out.push(other);
  }
  return out;
}

/** 이미 이어져 있는지 (고를 수 있는 목록에서 빼려고 쓴다) */
export function isLinked(rows: readonly LinkRow[], one: string, other: string): boolean {
  const pair = orderedPair(one, other);
  if (!pair) return false;
  return rows.some((row) => row.item_a === pair.item_a && row.item_b === pair.item_b);
}
