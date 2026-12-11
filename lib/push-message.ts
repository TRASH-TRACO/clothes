/**
 * 알림에 뭐라고 쓸지.
 *
 * 아무것도 안 물게 해 뒀다 (bin/check-push-message.ts 에서 바로 돌린다).
 * 보내는 쪽은 app/api/push/daily·app/api/push/morning, 받아서 띄우는 쪽은 public/sw.js.
 */

export type PushMessage = {
  title: string;
  body: string;
  /** 눌렀을 때 열 화면 */
  url: string;
  /** 같은 tag 끼리는 덮어쓴다. 하루치가 밀려서 여러 개 쌓이면 안 된다 */
  tag: string;
};

/** 저녁엔 내일 것을, 아침엔 오늘 것을 보낸다 */
export type Kind = "today" | "tomorrow";

export type MessageWeather = {
  placeName: string;
  /**
   * 밖에 있는 시간으로 끊은 **체감** (lib/day-parts.ts).
   *
   * 최고·최저를 쓰다가 바꿨다. 최저는 새벽 값이라 겪지도 않는 시간이고 최고는
   * 오후 2~3시다. 정작 집을 나설 때 기온이 그 사이에 숨어 있어서, 알림만 보고
   * 입으면 틀린다 — 앱 화면이 이미 이 셋으로 말하는데 알림만 딴소리였다.
   */
  morning: number | null;
  day: number | null;
  night: number | null;
  /** "흐림" 같은 말. 없으면 null */
  label: string | null;
  /** 일교차가 클 때 한 줄 (lib/day-parts.ts 의 advice). 없으면 null */
  tip: string | null;
};

const TITLE: Record<Kind, string> = {
  // 홈 화면 문구와 같은 말을 쓴다. 눌러서 들어가면 같은 문장이 보여야 한다
  tomorrow: "내일은 뭐 입을까요?",
  today: "오늘은 뭐 입을까요?",
};

/** 날씨를 못 받았을 때. 알림을 거르는 대신 할 말만 한다 */
const NUDGE: Record<Kind, string> = {
  tomorrow: "내일 입을 옷을 미리 생각해두세요.",
  today: "오늘 입을 옷을 골라보세요.",
};

/** 아침에는 이미 아침이라 "아침" 칸이 지난 값이 되지만, 나설 때 기온이라 그대로 쓴다 */
const PARTS: [keyof Pick<MessageWeather, "morning" | "day" | "night">, string][] = [
  ["morning", "아침"],
  ["day", "낮"],
  ["night", "밤"],
];

/**
 * "서울 · 아침 -6° 낮 -5° 밤 -7° 흐림"
 *
 * 기온은 반올림한다. 알림은 한 줄이라 소수점까지 볼 자리가 아니다.
 * 일교차가 크면 둘째 줄에 한마디 붙는다 — 그게 알림을 보낸 이유다.
 * 받은 게 하나도 없으면 대신 할 말을 한다.
 */
export function dayMessage(kind: Kind, weather: MessageWeather | null, date: string): PushMessage {
  const numbers = weather
    ? PARTS.map(([key, label]) =>
        weather[key] === null ? null : `${label} ${Math.round(weather[key]!)}°`,
      ).filter(Boolean)
    : [];

  let body = NUDGE[kind];
  if (numbers.length > 0) {
    const line = [weather!.placeName, [...numbers, weather!.label].filter(Boolean).join(" ")].join(
      " · ",
    );
    // 일교차 한마디는 줄을 바꿔서 붙인다. 한 줄에 다 넣으면 숫자가 밀려 잘린다
    body = weather!.tip ? `${line}\n${weather!.tip}` : line;
  }

  return {
    title: TITLE[kind],
    body,
    url: "/",
    // 날짜를 넣어 두면 어제 것이 남아 있어도 덮어쓰지 않는다.
    // 아침·저녁이 서로를 덮지 않게 종류도 같이 넣는다.
    tag: `${kind}-${date}`,
  };
}
