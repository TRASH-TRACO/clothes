/**
 * 자리 옮기기 확인.
 *   node --experimental-strip-types bin/check-reorder.ts
 */
import { moveTo, stepTo } from "../lib/reorder.ts";

const L = ["a", "b", "c", "d"] as const;
const at = (from: number, to: number) => moveTo(L, from, to).join("");

const checks: [string, boolean][] = [
  // 맞바꾸기가 아니라 끼워 넣기다 — 지나간 것들이 한 칸씩 밀린다
  ["앞에서 뒤로", at(0, 2) === "bcad"],
  ["뒤에서 앞으로", at(3, 1) === "adbc"],
  ["한 칸 뒤로", at(1, 2) === "acbd"],
  ["한 칸 앞으로", at(2, 1) === "acbd"],
  ["맨 앞으로 (대표 만들기)", at(2, 0) === "cabd"],
  ["맨 뒤로", at(0, 3) === "bcda"],
  ["끝에서 끝으로", at(0, 3) === "bcda" && at(3, 0) === "dabc"],

  // 길이는 안 변하고 내용도 안 샌다
  ["장수는 그대로", moveTo(L, 0, 3).length === L.length],
  ["받은 건 안 건드린다", (moveTo(L, 0, 3), L.join("") === "abcd")],
  [
    "빠지는 것도 늘어나는 것도 없다",
    [...moveTo(L, 1, 3)].sort().join("") === [...L].sort().join(""),
  ],

  // 안 움직일 때는 **받은 그대로** 돌려준다 (부르는 쪽이 다시 안 그리게)
  ["제자리면 그대로", moveTo(L, 2, 2) === L],
  ["범위를 넘으면 그대로", moveTo(L, 0, 4) === L && moveTo(L, -1, 0) === L],
  ["빈 목록도 터지지 않는다", moveTo([], 0, 0).length === 0],
  ["한 장뿐이면 옮길 데가 없다", moveTo(["a"], 0, 0).join("") === "a"],
  ["정수가 아니면 그대로", moveTo(L, 0.5, 2) === L && moveTo(L, 0, NaN) === L],

  // 한 칸씩 (키보드)
  ["오른쪽으로 한 칸", stepTo(4, 1, 1) === 2],
  ["왼쪽으로 한 칸", stepTo(4, 1, -1) === 0],
  ["맨 앞에서 더 왼쪽은 제자리", stepTo(4, 0, -1) === 0],
  ["맨 뒤에서 더 오른쪽은 제자리", stepTo(4, 3, 1) === 3],
  ["감기지 않는다", stepTo(4, 3, 1) !== 0 && stepTo(4, 0, -1) !== 3],
];

let failed = 0;
for (const [label, ok] of checks) {
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${label}`);
}
console.log(failed === 0 ? `\n${checks.length}개 모두 통과` : `\n${failed}개 실패`);
process.exit(failed === 0 ? 0 : 1);
