"use client";

import { ItemPhoto } from "@/components/item-photo";
import { OutfitPhoto } from "@/components/outfit-photo";
import { FeltGlyph } from "@/components/feedback-glyph";
import { WEEKDAYS, monthOf } from "@/lib/calendar";
import { FELT_COLORS, FELT_LABELS } from "@/lib/feedback";
import type { WearLogWithItems } from "@/lib/types";
import { isSnow, isWet, weatherLabel, type RecordedDay } from "@/lib/weather-codes";

type Props = {
  /** 날짜를 눌렀을 때. 막으면 화면을 옮기지 않고 패널로 연다 */
  onPick: (date: string) => void;
  month: string;
  weeks: string[][];
  logs: Map<string, WearLogWithItems>;
  weather: Map<string, RecordedDay>;
  today: string;
};

/**
 * 뭔가 내린(내릴) 날 표시. 점보다 물방울이 한눈에 읽힌다.
 *
 * **띄울지는 양이 아니라 코드가 정한다** (lib/weather-codes.ts 의 isWet).
 * 예전에는 `0.5mm` 를 넘어야 띄웠는데, 이슬비는 하루치가 0.1~0.4mm 로 끝나는
 * 날이 흔해서 패널은 "이슬비" 라는데 칸은 비어 있었다.
 *
 * 눈 오는 날에는 물방울 대신 눈 표시를 띄운다. 같은 자리, 같은 크기다.
 */
function WetMark({ day }: { day: RecordedDay }) {
  const snow = isSnow(day.code);
  // 양이 0 으로 오는 날도 있다. 그때는 숫자 없이 무엇이 내리는지만 말한다
  const amount = day.rainAmount !== null && day.rainAmount > 0 ? ` ${day.rainAmount}mm` : "";
  const label = `${weatherLabel(day.code)}${amount}`;
  return (
    <svg
      viewBox="0 0 24 24"
      fill={snow ? "none" : "currentColor"}
      stroke={snow ? "currentColor" : "none"}
      strokeWidth={2.4}
      strokeLinecap="round"
      role="img"
      aria-label={label}
      className="h-3 w-3 shrink-0 text-rain"
    >
      <title>{label}</title>
      {snow ? (
        <>
          <line x1="12" y1="3.5" x2="12" y2="20.5" />
          <line x1="4.6" y1="7.8" x2="19.4" y2="16.2" />
          <line x1="4.6" y1="16.2" x2="19.4" y2="7.8" />
        </>
      ) : (
        <path d="M12 2.6c3.4 4.5 5.6 7.3 5.6 10.2a5.6 5.6 0 0 1-11.2 0C6.4 9.9 8.6 7.1 12 2.6Z" />
      )}
    </svg>
  );
}

function Temps({ day }: { day: RecordedDay }) {
  if (day.high === null && day.low === null) return null;
  return (
    <p className="text-[10px] leading-tight sm:text-[11px]">
      {day.high === null ? "―" : `${Math.round(day.high)}°`}
      <span className="text-muted">{day.low === null ? "" : ` ${Math.round(day.low)}°`}</span>
    </p>
  );
}

/** 그날 대표 이미지: 착장 사진 > 입은 옷 (최대 4장, 2×2) */
function Thumb({ log }: { log: WearLogWithItems }) {
  if (log.outfit?.photo_path) {
    return (
      <OutfitPhoto
        path={log.outfit.photo_path}
        alt={`${log.outfit.title} 착장 사진`}
        className="min-h-0 flex-1 rounded"
        sizes="(max-width: 640px) 14vw, 120px"
      />
    );
  }

  const shown = log.items.slice(0, 4);
  if (shown.length === 0) return null;

  if (shown.length === 1) {
    return (
      <ItemPhoto
        path={shown[0].photo_path}
        alt={shown[0].name}
        category={shown[0].category}
        className="min-h-0 flex-1 rounded"
        sizes="(max-width: 640px) 14vw, 120px"
        compact
      />
    );
  }

  // 2장이면 한 줄, 3~4장이면 두 줄로 알아서 쌓인다
  return (
    <div className="grid min-h-0 flex-1 auto-rows-fr grid-cols-2 gap-px">
      {shown.map((item) => (
        <ItemPhoto
          key={item.id}
          path={item.photo_path}
          alt={item.name}
          category={item.category}
          className="min-h-0 rounded-[3px]"
          sizes="(max-width: 640px) 8vw, 60px"
          compact
        />
      ))}
    </div>
  );
}

export function CalendarMonth({ onPick, month, weeks, logs, weather, today }: Props) {
  return (
    <div>
      <div className="grid grid-cols-7 gap-px">
        {WEEKDAYS.map((label) => (
          <p
            key={label}
            className="pb-2 text-center text-[11px] uppercase tracking-[0.12em] text-muted"
          >
            {label}
          </p>
        ))}
      </div>

      {/* 칸 사이 1px 선은 배경색이 비쳐서 만들어진다 (홈 카운트 그리드와 같은 방식) */}
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl bg-line">
        {weeks.flat().map((date) => {
          const day = weather.get(date);
          const log = logs.get(date);
          const outside = monthOf(date) !== month;
          const isToday = date === today;

          return (
            // 주소는 그대로 두어 링크 복사·새 탭 열기가 되게 하고,
            // 그냥 누른 경우에만 가로채 패널로 연다
            <a
              key={date}
              href={`/calendar/${date}`}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                event.preventDefault();
                onPick(date);
              }}
              className={`flex aspect-[3/4] flex-col gap-1 p-1.5 transition-colors sm:aspect-square sm:p-2 ${
                outside ? "bg-mist/60 text-muted" : "bg-paper hover:bg-mist"
              }`}
            >
              <div className="flex items-start justify-between gap-1">
                <span className="flex min-w-0 items-center gap-1">
                  <span
                    className={`text-[11px] font-semibold leading-none sm:text-xs ${
                      isToday
                        ? "-m-0.5 rounded-full bg-ink px-1.5 py-1 text-paper"
                        : outside
                          ? "text-muted"
                          : ""
                    }`}
                  >
                    {Number(date.slice(8))}
                  </span>

                  {/* 그날 체감. 좁은 화면은 자리가 없어 색으로만 */}
                  {log?.felt ? (
                    <>
                      <span
                        className="h-2 w-2 shrink-0 rounded-sm sm:hidden"
                        style={{ backgroundColor: FELT_COLORS[log.felt] }}
                        title={FELT_LABELS[log.felt]}
                        aria-label={FELT_LABELS[log.felt]}
                      />
                      <span className="hidden sm:inline" title={FELT_LABELS[log.felt]}>
                        <FeltGlyph value={log.felt} className="text-xs" />
                        <span className="sr-only">{FELT_LABELS[log.felt]}</span>
                      </span>
                    </>
                  ) : null}
                </span>
                {day && isWet(day.code) ? <WetMark day={day} /> : null}
              </div>

              {log ? <Thumb log={log} /> : <div className="min-h-0 flex-1" />}

              <div className={outside ? "opacity-50" : ""}>
                {day ? <Temps day={day} /> : null}
                {day && isWet(day.code) && day.rainAmount !== null && day.rainAmount > 0 ? (
                  <p className="hidden text-[10px] leading-tight text-rain sm:block">
                    {day.rainAmount < 10 ? day.rainAmount.toFixed(1) : Math.round(day.rainAmount)}mm
                  </p>
                ) : null}
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
}
