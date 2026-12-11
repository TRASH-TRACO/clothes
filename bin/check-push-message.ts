/**
 * 알림 문구 확인.
 *   node --experimental-strip-types bin/check-push-message.ts
 */
import { messageTip } from "../lib/day-parts.ts";
import { dayMessage } from "../lib/push-message.ts";

const seoul = {
  placeName: "서울",
  high: -1.4,
  low: -7.2,
  label: "흐림",
  tip: null,
};

const full = dayMessage("tomorrow", seoul, "2026-09-14");
const today = dayMessage("today", seoul, "2026-09-14");
const swing = dayMessage("tomorrow", { ...seoul, tip: "겉옷 꼭 — 아침에 추워요" }, "2026-09-14");
const partial = dayMessage(
  "tomorrow",
  { placeName: "부산", high: 21, low: null, label: null, tip: null },
  "2026-09-14",
);
const none = dayMessage("tomorrow", null, "2026-09-14");
const empty = dayMessage(
  "tomorrow",
  { placeName: "서울", high: null, low: null, label: null, tip: null },
  "2026-09-14",
);

const checks: [string, boolean][] = [
  // 제목 — 아침·저녁이 다르다
  ["저녁은 내일을 묻는다", full.title === "내일은 뭐 입을까요?"],
  ["아침은 오늘을 묻는다", today.title === "오늘은 뭐 입을까요?"],

  // 몸말 — 최고·최저가 아니라 아침·낮·밤 체감이다
  ["지역·최고·최저·날씨가 한 줄에 든다", full.body === "서울 · 최고 -1° 최저 -7° 흐림"],
  ["기온은 반올림한다", full.body.includes("-1°") && full.body.includes("-7°")],
  ["익숙한 눈금을 쓴다", full.body.includes("최고") && full.body.includes("최저")],
  ["아침 것도 같은 모양", today.body === full.body],

  // 일교차 한마디
  [
    "크게 벌어지면 둘째 줄에 붙는다",
    swing.body === "서울 · 최고 -1° 최저 -7° 흐림\n겉옷 꼭 — 아침에 추워요",
  ],
  ["없으면 한 줄로 끝난다", !full.body.includes("\n")],

  // 빠진 값
  ["없는 값은 자리를 안 차지한다", partial.body === "부산 · 최고 21°"],
  ["날씨를 못 받아도 할 말은 한다", none.body === "내일 입을 옷을 미리 생각해두세요."],
  [
    "아침은 아침 말로 한다",
    dayMessage("today", null, "2026-09-14").body === "오늘 입을 옷을 골라보세요.",
  ],
  ["값이 하나도 없으면 지역만 남기지 않는다", empty.body === "내일 입을 옷을 미리 생각해두세요."],

  // 어떤 한마디를 붙일지 (messageTip)
  ["하루 종일 비슷하면 아무 말 안 한다", messageTip({ morning: 3, day: 6, night: 2 }) === null],
  [
    "조금 벌어진 건 알림에 안 붙인다 (추운 날 얇게 입힌다)",
    messageTip({ morning: -7.3, day: -1.1, night: -6.8 }) === null,
  ],
  [
    "10도 넘게 벌어지면 겉옷을 말한다",
    messageTip({ morning: 6, day: 17, night: 10 }) === "겉옷 꼭 — 아침에 추워요",
  ],
  [
    "15도 넘게 벌어지면 더 세게 말한다",
    messageTip({ morning: 4.1, day: 20.6, night: 10.2 }) === "아침과 낮이 다른 계절입니다",
  ],
  ["값이 없으면 할 말도 없다", messageTip({ morning: null, day: null, night: null }) === null],

  // 누르면 가는 곳과 tag
  ["누르면 그날 달력이 열린다", full.url === "/calendar?m=2026-09&d=2026-09-14"],
  [
    "아침 것은 오늘 칸을 연다",
    dayMessage("today", null, "2026-12-11").url === "/calendar?m=2026-12&d=2026-12-11",
  ],
  [
    "달을 넘어가도 그 달 판을 그린다",
    dayMessage("tomorrow", null, "2027-01-01").url === "/calendar?m=2027-01&d=2027-01-01",
  ],
  ["날씨를 못 받아도 갈 곳은 같다", none.url === full.url],
  ["tag 에 날짜가 들어간다", full.tag === "tomorrow-2026-09-14"],
  ["날짜가 다르면 tag 도 다르다", dayMessage("tomorrow", null, "2026-09-15").tag !== none.tag],
  ["아침과 저녁은 서로를 안 덮는다", today.tag !== full.tag],
];

let failed = 0;
for (const [label, ok] of checks) {
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${label}`);
}
console.log(failed === 0 ? `\n${checks.length}개 모두 통과` : `\n${failed}개 실패`);
process.exit(failed === 0 ? 0 : 1);
