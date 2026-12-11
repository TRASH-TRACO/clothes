"use client";

import { useMemo, useState } from "react";

import { linkItems } from "@/app/actions/item-links";
import { ItemPhoto } from "@/components/item-photo";
import { Picker } from "@/components/picker";
import { CATEGORY_META } from "@/lib/categories";
import type { Item } from "@/lib/types";

/**
 * 잘 어울리는 옷 잇는 칸.
 *
 * 고르는 건 다른 데서 쓰는 그 칸을 그대로 쓴다 (`components/picker.tsx`) —
 * 옷이 늘면 이름을 알아도 한참 찾아 내려가야 하고, 옷은 이름보다 생김새로
 * 기억하기 때문에 그림이 같이 떠야 한다.
 *
 * 이미 이어 둔 옷과 자기 자신은 목록에서 뺀다. 고를 수 없는 걸 보여 주면
 * 눌러 보고 나서야 안 되는 걸 알게 된다.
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
        hint: [item.brand, CATEGORY_META[item.category].label].filter(Boolean).join(" · "),
        keywords: item.subcategory ?? undefined,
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
    return <p className="text-sm text-muted">이을 만한 다른 옷이 없습니다.</p>;
  }

  return (
    <form action={linkItems} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="id" value={itemId} />
      <input type="hidden" name="other" value={picked} />
      <Picker
        id="link-other"
        title="어떤 옷과 어울리나요?"
        value={picked}
        options={options}
        onChange={setPicked}
        placeholder="옷 고르기"
        className="min-w-[200px] flex-1"
      />
      <button type="submit" disabled={!picked} className="btn-dark px-5 py-3">
        잇기
      </button>
    </form>
  );
}
