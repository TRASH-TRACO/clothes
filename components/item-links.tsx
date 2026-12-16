"use client";

import { useMemo, useState } from "react";

import { linkItems } from "@/app/actions/item-links";
import { ItemPhoto } from "@/components/item-photo";
import { Picker } from "@/components/picker";
import { CATEGORY_META } from "@/lib/categories";
import type { Item } from "@/lib/types";

/**
 * 옷끼리 **무슨 사이인지** 적어 두는 칸.
 *
 * 고르는 건 다른 데서 쓰는 그 칸을 그대로 쓴다 (`components/picker.tsx`) —
 * 옷이 늘면 이름을 알아도 한참 찾아 내려가야 하고, 옷은 이름보다 생김새로
 * 기억하기 때문에 그림이 같이 떠야 한다.
 *
 * 한 짝은 **둘 중 하나**다 — 잘 어울리거나, 안 어울리거나. 그래서 어느 쪽으로든
 * 이미 적어 둔 옷과 자기 자신은 목록에서 뺀다. 바꾸려면 끊고 다시 적는다.
 *
 * 목록은 **분류별로 묶여서** 온다 (부르는 쪽이 세운다). 예전에는 이름순이라
 * 신발을 찾으려고 목록 전체를 훑어야 했다 — 옷장은 분류로 기억하는데 목록만
 * 글자순이었다.
 */
export function ItemLinkPicker({
  itemId,
  candidates,
}: {
  itemId: string;
  /** 이미 이어 둔 옷과 자기 자신을 뺀 목록 */
  candidates: Item[];
}) {
  const [picked, setPicked] = useState("");

  const options = useMemo(
    () =>
      candidates.map((item) => ({
        value: item.id,
        label: item.name,
        // 분류는 머리글에 이미 있다. 여기는 그 분류 안에서 가르는 말만 적는다
        hint: [item.brand, item.subcategory].filter(Boolean).join(" · "),
        // 머리글로 옮긴 말도 찾을 때는 걸려야 한다
        keywords: [item.subcategory, CATEGORY_META[item.category].label].filter(Boolean).join(" "),
        group: CATEGORY_META[item.category].label,
        preview: (
          <ItemPhoto
            path={item.photo_path}
            alt={item.name}
            category={item.category}
            className="h-10 w-10 rounded-md"
            sizes="40px"
            compact
          />
        ),
      })),
    [candidates],
  );

  if (candidates.length === 0) {
    return <p className="text-sm text-muted">적어 둘 만한 다른 옷이 없습니다.</p>;
  }

  return (
    <form action={linkItems} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="id" value={itemId} />
      <input type="hidden" name="other" value={picked} />
      <Picker
        id="link-other"
        title="어떤 옷과의 사이인가요?"
        value={picked}
        options={options}
        onChange={setPicked}
        placeholder="옷 고르기"
        className="min-w-[200px] basis-full sm:basis-auto sm:flex-1"
      />
      {/*
        고른 뒤에 **무슨 사이인지** 를 누른다. 칸을 둘로 나누지 않은 이유는,
        어느 쪽이든 고르는 목록이 같고 한 짝은 둘 중 하나이기 때문이다.
        단추 이름이 그대로 저장되는 값이다 (name="kind").
      */}
      <button
        type="submit"
        name="kind"
        value="match"
        disabled={!picked}
        className="btn-dark px-5 py-3"
      >
        잘 어울림
      </button>
      <button
        type="submit"
        name="kind"
        value="clash"
        disabled={!picked}
        className="btn-light px-5 py-3"
      >
        안 어울림
      </button>
    </form>
  );
}
