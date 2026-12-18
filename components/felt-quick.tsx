"use client";

import { useOptimistic, useTransition } from "react";

import { setFelt } from "@/app/actions/wear";
import { FeltGlyph } from "@/components/feedback-glyph";
import { FELT_LABELS, FELT_VALUES, type Felt } from "@/lib/feedback";

/**
 * 그날 체감을 **그 자리에서** 고른다.
 *
 * 달력에서 날짜를 누르면 그날 입은 옷이 뜨는데, "추웠다" 하나 적으려고 수정
 * 화면까지 들어가야 했다. 그 화면은 옷·지역·메모를 전부 다시 올리는 자리라
 * 한 칸 적자고 열기엔 과하다. 정작 가장 자주 적는 게 이 한 칸이다.
 *
 * 누르면 바로 저장한다 (app/actions/wear.ts 의 setFelt — 그 칸 하나만 쓴다).
 * **같은 걸 다시 누르면 지운다.** 잘못 누르고 되돌릴 길이 없으면 안 된다.
 *
 * 화면은 서버를 기다리지 않는다 (useOptimistic). 누른 즉시 바뀌고, 실패하면
 * 서버가 돌려준 값으로 되돌아간다.
 */
export function FeltQuick({ date, value }: { date: string; value: Felt | null }) {
  const [pending, startTransition] = useTransition();
  const [shown, show] = useOptimistic(value);

  function pick(next: Felt) {
    const chosen = next === shown ? null : next;
    startTransition(async () => {
      show(chosen);
      const form = new FormData();
      form.set("worn_on", date);
      if (chosen) form.set("felt", chosen);
      await setFelt(form);
    });
  }

  return (
    <div>
      <p className="label mb-2">그날 체감</p>
      {/*
        다섯 칸이 폰 한 줄에 안 들어간다. 수정 화면처럼 3·2 로 접지 않고
        **옆으로 밀어 보게** 둔다 — 여기는 판 안이라 세로를 아껴야 하고,
        순서가 곧 눈금(추움 → 더움)이라 줄바꿈이 들쭉날쭉하면 안 된다.
      */}
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {FELT_VALUES.map((felt) => {
          const active = shown === felt;
          return (
            <button
              key={felt}
              type="button"
              aria-pressed={active}
              disabled={pending}
              onClick={() => pick(felt)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-2
                text-xs font-medium transition-colors disabled:opacity-60
                ${active ? "border-ink bg-ink text-paper" : "border-line text-ink hover:border-ink"}`}
            >
              <FeltGlyph value={felt} className="text-base" />
              {FELT_LABELS[felt]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
