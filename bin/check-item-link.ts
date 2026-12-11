/**
 * 잘 어울리는 옷 잇기 규칙 확인.
 *   node --experimental-strip-types bin/check-item-link.ts
 */
import { isLinked, linkedIds, orderedPair, otherSide } from "../lib/item-link.ts";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const C = "33333333-3333-3333-3333-333333333333";

const same = (one: ReturnType<typeof orderedPair>, other: ReturnType<typeof orderedPair>) =>
  one !== null && other !== null && one.item_a === other.item_a && one.item_b === other.item_b;

const rows = [orderedPair(A, B)!, orderedPair(A, C)!];

const checks: [string, boolean][] = [
  // 한 줄이 양쪽을 다 뜻한다 — 이게 이 파일의 전부다
  ["어느 쪽에서 이어도 같은 줄", same(orderedPair(A, B), orderedPair(B, A))],
  ["작은 id 가 왼쪽", orderedPair(B, A)!.item_a === A],
  ["이미 순서가 맞으면 그대로", orderedPair(A, B)!.item_a === A],

  // 못 잇는 것
  ["같은 옷끼리는 못 잇는다", orderedPair(A, A) === null],
  ["빈 값은 못 잇는다", orderedPair(A, "") === null && orderedPair("", B) === null],
  ["공백만 있어도 못 잇는다", orderedPair(A, "   ") === null],
  ["앞뒤 공백은 턴다", orderedPair(` ${A} `, B)!.item_a === A],

  // 줄에서 상대 꺼내기
  ["왼쪽이 나면 오른쪽이 상대", otherSide({ item_a: A, item_b: B }, A) === B],
  ["오른쪽이 나면 왼쪽이 상대", otherSide({ item_a: A, item_b: B }, B) === A],
  ["내 줄이 아니면 null", otherSide({ item_a: A, item_b: B }, C) === null],

  // 목록
  ["이어진 옷을 모은다", linkedIds(rows, A).join(",") === `${B},${C}`],
  ["반대쪽에서도 보인다", linkedIds(rows, B).join(",") === A],
  ["세 번째 옷에서도 보인다", linkedIds(rows, C).join(",") === A],
  ["상관없는 옷은 빈 목록", linkedIds([orderedPair(B, C)!], A).length === 0],
  ["같은 상대는 한 번만", (() => {
    const twice = [orderedPair(A, B)!, orderedPair(B, A)!];
    return linkedIds(twice, A).length === 1;
  })()],
  ["받은 순서를 지킨다", linkedIds([orderedPair(A, C)!, orderedPair(A, B)!], A).join(",") === `${C},${B}`],

  // 이미 이어져 있는지
  ["이어져 있으면 참", isLinked(rows, A, B)],
  ["거꾸로 물어도 참", isLinked(rows, B, A)],
  ["안 이었으면 거짓", !isLinked(rows, B, C)],
  ["같은 옷끼리는 거짓", !isLinked(rows, A, A)],
];

let failed = 0;
for (const [label, ok] of checks) {
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${label}`);
}
console.log(failed === 0 ? `\n${checks.length}개 모두 통과` : `\n${failed}개 실패`);
process.exit(failed === 0 ? 0 : 1);
