"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";

import { useClosetData } from "@/components/closet-data";
import { ItemPhoto } from "@/components/item-photo";
import { FeltPicker } from "@/components/feedback-picker";
import { FELT_LABELS, type Felt } from "@/lib/feedback";
import { SENT, SENT_FIELD } from "@/lib/form-guard";
import { PlacePicker } from "@/components/place-picker";
import { deleteWearLog } from "@/app/actions/wear";
import { ConfirmForm } from "@/components/confirm-form";
import { CATEGORIES, CATEGORY_META, type Category } from "@/lib/categories";
import { clashesAmong, linkedTo } from "@/lib/item-link";
import type { Place } from "@/lib/places";
import { outfitTitle } from "@/lib/outfit-title";
import { dayLabel } from "@/lib/calendar";
import { weatherLabel } from "@/lib/weather-codes";
import type { ActionState, Item, OutfitWithItems, SimilarDay, WearLogWithItems } from "@/lib/types";

type Props = {
  date: string;
  log: WearLogWithItems | null;
  /** 설정에 정해 둔 기본 지역 */
  basePlace: Place;
  /** 이 날만 따로 적어 둔 지역 (없으면 기본 지역을 쓴다) */
  place: Place | null;
  /** 패널 안에서 쓸 때. 주면 '취소'가 화면 이동 대신 이걸 부른다 */
  onCancel?: () => void;
  /** 이 날씨와 비슷했던 날. 있으면 "그날처럼 입기" 를 띄운다 */
  similar?: SimilarDay | null;
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
};

export function WearForm({ date, log, basePlace, place, action, onCancel, similar }: Props) {
  // 어느 날짜든 같은 목록이라 캘린더 레이아웃에서 한 번 받아둔 것을 쓴다
  const { items, outfits, links } = useClosetData();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, null);

  const [outfitId, setOutfitId] = useState<string | null>(log?.outfit_id ?? null);
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(log?.items.map((item) => item.id) ?? []),
  );
  const [filter, setFilter] = useState<Category | "all">("all");
  const [spot, setSpot] = useState<Place | null>(place);

  /** 코디를 고르면 그 구성 옷으로 통째로 바꾼다 */
  function chooseOutfit(outfit: OutfitWithItems) {
    if (outfitId === outfit.id) {
      setOutfitId(null);
      setPicked(new Set());
      return;
    }
    setOutfitId(outfit.id);
    setPicked(
      new Set(
        outfit.items.map((entry) => entry.item?.id).filter((id): id is string => Boolean(id)),
      ),
    );
  }

  /** 옷을 직접 건드리면 더 이상 "그 코디를 입은 날"이 아니다 */
  function toggleItem(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setOutfitId(null);
  }

  /**
   * 고른 옷이 불러내는 옷 — 코디 만들기와 같은 규칙이다
   * (components/outfit-builder.tsx, lib/item-link.ts).
   *
   * 달력에서 그날 입은 걸 적을 때가 **제일 많이 고르는 자리**인데 여기만
   * 아무 도움이 없었다. 바지를 고르면 어울린다고 적어 둔 신발이 앞으로 온다.
   */
  const pickedIds = useMemo(() => [...picked], [picked]);
  const suggested = useMemo(() => linkedTo(links, pickedIds), [links, pickedIds]);
  const avoided = useMemo(() => linkedTo(links, pickedIds, "clash"), [links, pickedIds]);
  /** 고른 것들끼리 안 어울리는 짝. 다 적고 나서 알면 늦다 */
  const clashes = useMemo(() => clashesAmong(links, pickedIds), [links, pickedIds]);

  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  /**
   * 어울리는 게 앞, 안 어울리는 게 맨 뒤, 나머지는 원래 자리.
   * 목록에서 빼지는 않는다 — 적어 둔 건 지난번 감상이고, 그날은 그렇게 입었을 수 있다.
   */
  const visible = useMemo(() => {
    const list = filter === "all" ? items : items.filter((item) => item.category === filter);
    if (suggested.size === 0 && avoided.size === 0) return list;
    const rank = (id: string) =>
      avoided.has(id) ? 1 : suggested.has(id) ? -(suggested.get(id)?.length ?? 1) : 0;
    return [...list].sort((one, other) => rank(one.id) - rank(other.id));
  }, [items, filter, suggested, avoided]);

  /** 지금 보이는 목록에 추천이 몇 벌 있는지. 없으면 안내를 안 띄운다 */
  const suggestedHere = visible.filter((item) => suggested.has(item.id)).length;

  return (
    <>
      <form action={formAction} className="mt-10 space-y-12">
        <input type="hidden" name="worn_on" value={date} />
        {/* 그날 입은 옷 칸이 폼에 있었다는 표 (lib/form-guard.ts).
            표가 없으면 서버는 적어 둔 옷을 안 지운다 */}
        <input type="hidden" name={SENT_FIELD} value={SENT.items} />
        {outfitId ? <input type="hidden" name="outfit_id" value={outfitId} /> : null}
        {[...picked].map((id) => (
          <input key={id} type="hidden" name="item_ids" value={id} />
        ))}

        {/* 비슷한 날씨였던 날에 뭘 입었는지. 아무것도 안 고른 상태에서 제일 쓸모 있다. */}
        {similar ? (
          <SimilarHint
            similar={similar}
            items={items}
            onUse={(ids) => {
              setPicked(new Set(ids));
              setOutfitId(null);
            }}
          />
        ) : null}

        {outfits.length > 0 && (
          <section>
            <h2 className="display text-2xl">저장한 코디에서</h2>
            <p className="mt-2 text-sm text-muted">
              고르면 그 코디의 옷이 그대로 채워집니다. 아래에서 하나씩 고쳐도 됩니다.
            </p>

            <div className="no-scrollbar mt-5 flex gap-4 overflow-x-auto pb-1">
              {outfits.map((outfit) => {
                const active = outfitId === outfit.id;
                const filled = outfit.items.filter((entry) => entry.item);
                return (
                  <button
                    key={outfit.id}
                    type="button"
                    onClick={() => chooseOutfit(outfit)}
                    aria-pressed={active}
                    className={`w-32 shrink-0 rounded-xl border p-2 text-left transition-colors ${
                      active ? "border-ink bg-mist" : "border-line hover:border-ink"
                    }`}
                  >
                    <div className="grid grid-cols-2 gap-1">
                      {filled.slice(0, 4).map((entry) => (
                        <ItemPhoto
                          key={entry.item!.id}
                          path={entry.item!.photo_path}
                          alt={entry.item!.name}
                          category={entry.item!.category}
                          className="aspect-square rounded"
                          sizes="60px"
                          compact
                        />
                      ))}
                    </div>
                    <p className="mt-2 truncate text-xs font-semibold">
                      {outfitTitle(
                        outfit.name,
                        outfit.items
                          .map((entry) => entry.item?.name)
                          .filter((name): name is string => Boolean(name)),
                      )}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="display text-2xl">입은 옷</h2>
            <p className="text-sm text-muted">{picked.size}개 선택</p>
          </div>

          <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`chip ${filter === "all" ? "chip-active" : ""}`}
            >
              전체
            </button>
            {CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setFilter(category)}
                className={`chip ${filter === category ? "chip-active" : ""}`}
              >
                {CATEGORY_META[category].label}
              </button>
            ))}
          </div>

          {/* 왜 순서가 바뀌었는지 안 적으면 그냥 뒤죽박죽인 목록이 된다 */}
          {suggestedHere > 0 ? (
            <p className="mt-4 rounded-lg bg-mist px-3 py-2 text-xs text-muted">
              <span className="font-medium text-ink">어울리는 옷 {suggestedHere}개</span>가 앞에
              있습니다. 옷 상세에서 적어 둔 것입니다.
            </p>
          ) : null}

          {/* 막지는 않는다. 적어 둔 건 지난번 감상이고, 그날은 그렇게 입었을 수 있다 */}
          {clashes.length > 0 ? (
            <p role="status" className="mt-2 rounded-lg bg-mist px-3 py-2 text-xs text-muted">
              <span className="font-medium text-ink">안 어울린다고 적어 두신 짝</span>이 있습니다 —{" "}
              {clashes
                .map(
                  ([one, other]) =>
                    `${byId.get(one)?.name ?? "?"} · ${byId.get(other)?.name ?? "?"}`,
                )
                .join(", ")}
            </p>
          ) : null}

          {visible.length === 0 ? (
            <p className="mt-6 rounded-xl bg-mist px-6 py-12 text-center text-muted">
              고를 옷이 없습니다.{" "}
              <Link href="/closet/new" className="underline underline-offset-4">
                옷 등록하기
              </Link>
            </p>
          ) : (
            <div className="mt-6 grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
              {visible.map((item) => {
                const active = picked.has(item.id);
                // 왜 앞뒤로 갔는지. 이름을 적어 줘야 "아, 그 바지" 하고 납득한다
                const clash = avoided.has(item.id);
                const because = ((clash ? avoided : suggested).get(item.id) ?? [])
                  .map((id) => byId.get(id)?.name)
                  .filter(Boolean) as string[];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleItem(item.id)}
                    aria-pressed={active}
                    className="text-left"
                  >
                    <span className="relative block">
                      <ItemPhoto
                        path={item.photo_path}
                        alt={item.name}
                        category={item.category}
                        className={`aspect-square rounded-xl ${
                          active ? "ring-2 ring-ink ring-offset-2" : ""
                        }`}
                        sizes="(max-width: 640px) 30vw, 160px"
                      />
                      {because.length > 0 ? (
                        <span
                          title={`${because.join(" · ")}에 ${clash ? "안 어울리는" : "어울리는"} 옷`}
                          className={`absolute top-1.5 left-1.5 rounded-full px-2 py-0.5
                            text-[10px] font-medium text-paper
                            ${clash ? "bg-accent/85" : "bg-ink/85"}`}
                        >
                          {clash ? "안 어울림" : "어울림"}
                        </span>
                      ) : null}
                    </span>
                    <p
                      className={`mt-2 truncate text-xs ${active ? "font-semibold" : "text-muted"}`}
                    >
                      {item.name}
                    </p>
                    {because.length > 0 ? (
                      <p className="truncate text-[11px] text-muted">
                        {because.join(" · ")}에 {clash ? "안 어울림" : "어울림"}
                      </p>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section>
          <h2 className="display text-2xl">그날 체감</h2>
          <p className="mt-2 text-sm text-muted">
            기온만으로는 안 남는 것. 다음에 비슷한 날씨일 때 참고가 됩니다.
          </p>
          <div className="mt-5">
            <FeltPicker defaultValue={log?.felt ?? null} />
          </div>
        </section>

        <section>
          <h2 className="display text-2xl">이 날 있던 곳</h2>
          <p className="mt-2 text-sm text-muted">
            여행처럼 다른 지역이었던 날만 골라주세요. 비워두면 기본 지역({basePlace.name}) 날씨로
            봅니다.
          </p>
          <div className="mt-5">
            <PlacePicker
              value={spot}
              onChange={setSpot}
              clearable
              clearLabel={`기본 지역 (${basePlace.name})`}
            />
          </div>
        </section>

        <section>
          <label className="label" htmlFor="memo">
            메모
          </label>
          <textarea
            id="memo"
            name="memo"
            rows={3}
            defaultValue={log?.memo ?? ""}
            placeholder="추웠다, 비 와서 신발이 젖었다 …"
            className="field resize-none"
          />
        </section>

        {state && !state.ok ? <p className="text-sm text-accent">{state.message}</p> : null}

        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={pending} className="btn-dark">
            {pending ? "저장 중…" : "저장"}
          </button>
          {onCancel ? (
            <button type="button" onClick={onCancel} className="btn-light">
              취소
            </button>
          ) : (
            <Link href={`/calendar?m=${date.slice(0, 7)}`} className="btn-light">
              취소
            </Link>
          )}
        </div>
      </form>

      {log ? (
        // 저장 폼 안에 두면 폼이 중첩되므로 따로 뺀다
        <div className="mt-6">
          <ConfirmForm
            action={deleteWearLog}
            hidden={{ worn_on: date }}
            label="이 날 기록 지우기"
            triggerClassName="btn-ghost px-0 text-sm text-muted"
            title="이 날 기록을 지울까요?"
            body="그날 입은 옷과 체감, 지역, 메모가 사라집니다. 되돌릴 수 없습니다."
            confirmLabel="지우기"
          />
        </div>
      ) : null}
    </>
  );
}

/**
 * 그날 몸으로 느낀 것에 따라 달라지는 한 줄.
 *
 * 만족한 날은 그대로 권하고, 추웠거나 더웠던 날은 그 사실을 같이 말해 준다.
 * 안 맞았던 날도 숨기지 않는 게 낫다 — 그 기온에 뭘 입었는지는 여전히 참고가 되고,
 * "그때 추웠다" 를 알면 한 겹 더 챙기게 된다.
 */
const FELT_HINT: Record<Felt, { title: string; note: string }> = {
  ok: { title: "이런 날엔 이렇게 입고 만족했어요", note: "그날은 딱 맞았다고 적어 두셨어요." },
  cold: {
    title: "이런 날엔 이렇게 입었는데 추웠어요",
    note: "한 겹 더 챙기면 좋겠어요.",
  },
  cool: {
    title: "이런 날엔 이렇게 입고 약간 추웠어요",
    note: "입을 만했지만, 얇은 거 하나 더 있으면 좋겠어요.",
  },
  warm: {
    title: "이런 날엔 이렇게 입고 약간 더웠어요",
    note: "입을 만했지만, 벗을 수 있는 걸로 입으면 좋겠어요.",
  },
  hot: {
    title: "이런 날엔 이렇게 입었는데 더웠어요",
    note: "한 겹 덜어도 될 것 같아요.",
  },
};

/**
 * "이런 날엔 이렇게 입었어요".
 *
 * 옷은 이미 받아 둔 목록에서 찾는다 (id 만 건너온다). 그새 지운 옷은 빠진다.
 */
function SimilarHint({
  similar,
  items,
  onUse,
}: {
  similar: SimilarDay;
  items: Item[];
  /** 옷장에 아직 있는 것만 넘긴다 */
  onUse: (ids: string[]) => void;
}) {
  const worn = similar.itemIds
    .map((id) => items.find((item) => item.id === id))
    .filter((item): item is Item => Boolean(item));
  if (worn.length === 0) return null;

  // 안 적어 둔 날은 만족도 얘기를 꺼내지 않는다 (모르는 것과 괜찮았던 것은 다르다)
  const hint = similar.felt ? FELT_HINT[similar.felt] : null;

  return (
    <section className="rounded-2xl bg-mist p-5">
      <h2 className="display text-2xl">{hint ? hint.title : "이런 날엔 이렇게 입었어요"}</h2>
      <p className="mt-2 text-sm text-muted">
        <Link
          href={`/calendar/${similar.date}`}
          className="font-medium text-ink underline underline-offset-4"
        >
          {dayLabel(similar.date)}
        </Link>
        {" · "}
        최고 {Math.round(similar.high)}° 최저 {Math.round(similar.low)}°{" "}
        {weatherLabel(similar.code)}
        {similar.felt ? (
          <>
            {" · "}
            <span className="font-medium text-ink">{FELT_LABELS[similar.felt]}</span>
          </>
        ) : null}
      </p>
      {hint ? <p className="mt-1 text-sm text-muted">{hint.note}</p> : null}

      <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-6">
        {worn.map((item) => (
          <div key={item.id}>
            <ItemPhoto
              path={item.photo_path}
              alt={item.name}
              category={item.category}
              className="aspect-square rounded-lg"
              sizes="80px"
              compact
            />
            <p className="mt-1 truncate text-[11px] text-muted">{item.name}</p>
          </div>
        ))}
      </div>

      {/* 화면에 보이는 것만 담는다. 그새 지운 옷 id 를 폼에 실으면 안 된다 */}
      <button
        type="button"
        onClick={() => onUse(worn.map((item) => item.id))}
        className="btn-dark mt-5"
      >
        그날처럼 입기
      </button>
    </section>
  );
}
