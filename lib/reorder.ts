/**
 * 목록 안에서 자리 옮기기.
 *
 * 사진 순서를 끌어서 바꾸는 데 쓴다 (components/photo-list-input.tsx).
 * 첫 장이 대표 사진이라 **순서가 곧 뜻**이고, "대표로" 단추 하나로는 두 번째와
 * 세 번째를 맞바꿀 수가 없었다.
 *
 * **맞바꾸기가 아니라 끼워 넣기다.** 맞바꾸면 끌고 지나간 사진들이 제자리에
 * 안 남는다 — 1을 3 자리로 끌면 2는 한 칸 앞으로 와야지 3 자리로 가면 안 된다.
 *
 * 아무것도 안 문다 (bin/check-reorder.ts 에서 바로 돌린다).
 */

/**
 * `from` 에 있던 것을 빼서 `to` 자리에 끼워 넣는다.
 *
 * 범위 밖이거나 제자리면 **받은 배열을 그대로 돌려준다.** 부르는 쪽이
 * `next === list` 로 "안 움직였다" 를 알 수 있어서, 끌고 있는 내내 쓸데없이
 * 다시 그리지 않는다.
 */
export function moveTo<T>(list: readonly T[], from: number, to: number): readonly T[] {
  if (!Number.isInteger(from) || !Number.isInteger(to)) return list;
  if (from < 0 || from >= list.length) return list;
  if (to < 0 || to >= list.length) return list;
  if (from === to) return list;

  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** 한 칸 옮긴 자리. 끝을 넘어가면 그대로 둔다 (목록이 감기면 안 된다) */
export function stepTo(length: number, from: number, by: number): number {
  const to = from + by;
  if (to < 0 || to >= length) return from;
  return to;
}
