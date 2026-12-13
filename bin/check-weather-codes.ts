/**
 * 날씨 코드 확인.
 *   node --experimental-strip-types bin/check-weather-codes.ts
 *
 * 여기서 보는 건 하나다 — **같은 날을 두고 화면들이 다른 말을 하지 않는가.**
 * 패널은 "이슬비" 라는데 달력 칸은 비어 있던 적이 있다. 칸이 양(0.5mm)으로
 * 가르고 패널은 코드로 갈랐기 때문이다.
 */
import { isSnow, isWet, weatherKind, weatherLabel } from "../lib/weather-codes.ts";

/** open-meteo 가 실제로 주는 코드 전부 (WMO) */
const CODES = [
  0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86,
  95, 96, 99,
];

/** 비·눈이 내리는 코드 */
const WET = CODES.filter((c) => c >= 51);
const DRY = CODES.filter((c) => c < 51);

const checks: [string, boolean][] = [
  // 이번에 고친 것 — 이슬비는 양이 적어도 내리는 날이다
  ["이슬비는 젖은 날이다", [51, 53, 55, 56, 57].every(isWet)],
  ["이슬비라고 부른다", [51, 53, 55, 56, 57].every((c) => weatherLabel(c) === "이슬비")],
  ["이슬비는 눈이 아니다", ![51, 53, 55, 56, 57].some(isSnow)],

  // 내리는 것과 안 내리는 것이 깔끔히 갈린다
  ["맑음·구름·안개는 안 젖는다", !DRY.some(isWet)],
  ["나머지는 전부 젖는다", WET.every(isWet)],
  ["모르는 코드는 안 젖는다", !isWet(4) && !isWet(7) && !isWet(120)],

  // 눈 — 물방울을 띄우면 거짓말이 된다
  ["눈은 눈으로 센다", [71, 73, 75, 77, 85, 86].every(isSnow)],
  ["비는 눈이 아니다", ![61, 63, 65, 80, 81, 82, 95].some(isSnow)],
  ["언 비는 눈이 아니다 (떨어질 때는 비다)", !isSnow(66) && !isSnow(67)],
  ["눈은 젖은 날에 든다", [71, 73, 75, 77, 85, 86].every(isWet)],

  // 세 함수가 같은 날을 두고 다른 말을 하면 안 된다
  [
    "젖는다고 한 날은 아이콘도 비·눈·뇌우다",
    WET.every((c) => ["rain", "snow", "thunder"].includes(weatherKind(c))),
  ],
  [
    "안 젖는다고 한 날은 아이콘도 맑음·구름·안개다",
    DRY.every((c) => ["clear", "cloud", "fog"].includes(weatherKind(c))),
  ],
  ["눈이라고 한 날은 아이콘도 눈이다", CODES.filter(isSnow).every((c) => weatherKind(c) === "snow")],
  ["이름이 없는 코드는 젖지도 않는다", CODES.every((c) => weatherLabel(c) !== "―")],
];

let failed = 0;
for (const [label, ok] of checks) {
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${label}`);
}
console.log(failed === 0 ? `\n${checks.length}개 모두 통과` : `\n${failed}개 실패`);
process.exit(failed === 0 ? 0 : 1);
