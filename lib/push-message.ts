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
   * 그날의 **최고·최저**.
   *
   * 한 번 아침·낮·밤 체감으로 바꿨다가 되돌렸다. 숫자가 더 정직한 건 그쪽이
   * 맞지만, 알림은 흘깃 보고 마는 자리라 **익숙한 눈금**이 먼저다. 세 토막은
   * 처음 보면 어느 쪽이 높은 값인지 한 번 더 읽게 된다.
   *
   * 아침·낮·밤은 눌러서 들어간 화면이 그대로 들고 있다 (lib/day-parts.ts).
   */
  high: number | null;
  low: number | null;
  /** "흐림" 같은 말. 없으면 null */
  label: string | null;
  /** 일교차가 클 때 한 줄 (lib/day-parts.ts 의 messageTip). 없으면 null */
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

/**
 * 누르면 **그날 달력**이 열린다.
 *
 * 홈으로 보내던 걸 바꿨다. 알림은 특정 하루를 두고 하는 말인데 홈은 그 날짜를
 * 모른다 — 저녁에 받은 내일 것을 눌러도 오늘 화면이 떴다. 달력의 그날 패널은
 * 날씨·추천·그날 기록이 한자리에 있어서, 알림에서 이어서 할 일이 거기 다 있다.
 *
 * `m` 은 어느 달 판을 그릴지, `d` 는 어느 날 패널을 열지다
 * (components/calendar-view.tsx). 달을 안 주면 이번 달 판에 다음 달 날짜를
 * 열어 달라는 꼴이 되므로 둘 다 준다.
 *
 * 날짜에서 달을 떼는 건 lib/calendar.ts 의 monthOf 와 같다. 이 파일은 아무것도
 * 안 물게 두는 게 더 중요해서 (bin/check-push-message.ts 가 바로 돌린다)
 * 한 줄을 옮겨 적었다.
 */
function calendarUrl(date: string) {
  return `/calendar?m=${date.slice(0, 7)}&d=${date}`;
}

const PARTS: [keyof Pick<MessageWeather, "high" | "low">, string][] = [
  ["high", "최고"],
  ["low", "최저"],
];

/**
 * "서울 · 최고 -1° 최저 -7° 흐림"
 *
 * 기온은 반올림한다. 알림은 한 줄이라 소수점까지 볼 자리가 아니다.
 * 일교차가 크면 둘째 줄에 한마디 붙는다 — 최고·최저만으로는 아침에 뭘 걸쳐야
 * 하는지가 안 나와서, 그 한 줄이 그 자리를 메운다.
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
    url: calendarUrl(date),
    // 날짜를 넣어 두면 어제 것이 남아 있어도 덮어쓰지 않는다.
    // 아침·저녁이 서로를 덮지 않게 종류도 같이 넣는다.
    tag: `${kind}-${date}`,
  };
}
