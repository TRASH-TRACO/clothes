/**
 * 잘 어울리는 옷 잇기 규칙 확인.
 *   node --experimental-strip-types bin/check-item-link.ts
 */
import {
  clashesAmong,
  isLinkKind,
  isLinked,
  linkKind,
  linkedIds,
  linkedTo,
  orderedPair,
  otherSide,
  rowKind,
} from "../lib/item-link.ts";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const C = "33333333-3333-3333-3333-333333333333";
const D = "44444444-4444-4444-4444-444444444444";

const same = (one: ReturnType<typeof orderedPair>, other: ReturnType<typeof orderedPair>) =>
  one !== null && other !== null && one.item_a === other.item_a && one.item_b === other.item_b;

const rows = [orderedPair(A, B)!, orderedPair(A, C)!];

/** A-B 는 잘 어울리고, A-C 는 안 어울린다 */
const mixed = [
  { ...orderedPair(A, B)!, kind: "match" as const },
  { ...orderedPair(A, C)!, kind: "clash" as const },
];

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
  [
    "같은 상대는 한 번만",
    (() => {
      const twice = [orderedPair(A, B)!, orderedPair(B, A)!];
      return linkedIds(twice, A).length === 1;
    })(),
  ],
  [
    "받은 순서를 지킨다",
    linkedIds([orderedPair(A, C)!, orderedPair(A, B)!], A).join(",") === `${C},${B}`,
  ],

  // 코디 만들 때 — 고른 옷이 불러내는 옷
  ["아무것도 안 골랐으면 권하지 않는다", linkedTo(rows, []).size === 0],
  [
    "고른 옷의 짝이 뜬다",
    [...linkedTo(rows, [A]).keys()].sort().join(",") === [B, C].sort().join(","),
  ],
  ["왜 떴는지 같이 온다", linkedTo(rows, [A]).get(B)?.join(",") === A],
  ["반대쪽에서 골라도 뜬다", [...linkedTo(rows, [B]).keys()].join(",") === A],
  [
    "이미 고른 옷도 자리를 지킨다 (누르자마자 튀면 안 된다)",
    linkedTo(rows, [A, B]).get(B)?.join(",") === A,
  ],
  ["둘 다 골랐으면 서로를 가리킨다", linkedTo(rows, [A, B]).get(A)?.join(",") === B],
  [
    "둘이 같이 부르면 이유가 둘이다",
    (() => {
      // A-D, C-D 를 이어 두고 A·C 를 골랐으면 D 는 양쪽이 부른 옷이다
      const two = [orderedPair(A, D)!, orderedPair(C, D)!];
      return linkedTo(two, [A, C]).get(D)?.length === 2;
    })(),
  ],
  [
    "같은 줄이 두 번 와도 이유는 한 번",
    (() => {
      const twice = [orderedPair(A, B)!, orderedPair(B, A)!];
      return linkedTo(twice, [A]).get(B)?.length === 1;
    })(),
  ],
  ["아무 짝도 없는 옷을 골랐으면 조용하다", linkedTo([orderedPair(C, D)!], [A]).size === 0],
  ["빈 값은 아무것도 안 부른다", linkedTo(rows, ["", "  "]).size === 0],

  // 이미 이어져 있는지
  ["이어져 있으면 참", isLinked(rows, A, B)],
  ["거꾸로 물어도 참", isLinked(rows, B, A)],
  ["안 이었으면 거짓", !isLinked(rows, B, C)],
  ["같은 옷끼리는 거짓", !isLinked(rows, A, A)],

  // 무슨 사이인지 (schema.sql 23)
  ["안 적힌 줄은 잘 어울리는 쪽이다", rowKind(orderedPair(A, B)!) === "match"],
  [
    "모르는 값도 잘 어울리는 쪽으로 읽는다",
    rowKind({ ...orderedPair(A, B)!, kind: "???" as never }) === "match",
  ],
  ["아는 값만 받는다", isLinkKind("match") && isLinkKind("clash") && !isLinkKind("meh")],

  ["어울리는 것만 모은다", linkedIds(mixed, A, "match").join(",") === B],
  ["안 어울리는 것만 모은다", linkedIds(mixed, A, "clash").join(",") === C],
  ["기본은 어울리는 쪽", linkedIds(mixed, A).join(",") === B],

  ["두 옷 사이에 적힌 걸 읽는다", linkKind(mixed, A, C) === "clash"],
  ["거꾸로 물어도 같다", linkKind(mixed, C, A) === "clash"],
  ["아무것도 안 적혔으면 null", linkKind(mixed, B, C) === null],
  ["어느 쪽이든 적혀 있으면 이어진 것이다", isLinked(mixed, A, C) && isLinked(mixed, A, B)],

  // 코디 만들 때 — 반대쪽
  ["안 어울리는 것도 불러낸다", linkedTo(mixed, [A], "clash").get(C)?.join(",") === A],
  ["어울리는 쪽에는 안 섞인다", !linkedTo(mixed, [A], "match").has(C)],

  // 고른 것들끼리 부딪히는지
  ["둘 다 골랐으면 일러준다", clashesAmong(mixed, [A, C]).length === 1],
  ["한쪽만 골랐으면 조용하다", clashesAmong(mixed, [A]).length === 0],
  ["잘 어울리는 짝은 안 센다", clashesAmong(mixed, [A, B]).length === 0],
  ["같은 짝은 한 번만 센다", clashesAmong([mixed[1], mixed[1]], [A, C]).length === 1],
  ["작은 id 가 왼쪽으로 온다", clashesAmong(mixed, [A, C])[0][0] === A],
];

let failed = 0;
for (const [label, ok] of checks) {
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${label}`);
}
console.log(failed === 0 ? `\n${checks.length}개 모두 통과` : `\n${failed}개 실패`);
process.exit(failed === 0 ? 0 : 1);
