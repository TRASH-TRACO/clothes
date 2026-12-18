import { WarmLink } from "@/components/warm-link";

import { ColorDot } from "@/components/color-dot";
import { ItemPhotos } from "@/components/item-photos";
import { CATEGORY_META, formatMeasurements, measurementFields } from "@/lib/categories";
import { FIT_SHORT, PART_FIT_SHORT, readPartFits } from "@/lib/feedback";
import { itemPhotos } from "@/lib/photos";
import type { Item } from "@/lib/types";

/** 목록 한 칸에 부위별 사이즈감을 몇 개까지 적을지. 넘으면 "+N" */
const PART_LIMIT = 3;

export function ItemCard({ item, priority }: { item: Item; priority?: boolean }) {
  const measurements = formatMeasurements(item.category, item.measurements);

  // "어깨 크다" 처럼. 실측 항목 순서를 따라가서 옷마다 같은 차례로 보인다.
  const notes = readPartFits(item.fit_notes);
  const parts = measurementFields(item.category)
    .filter((field) => notes[field.key])
    .map((field) => `${field.label} ${PART_FIT_SHORT[notes[field.key]]}`);

  const href = `/closet/${item.id}`;

  return (
    /*
      **칸 전체를 링크로 감싸지 않는다.** 그렇게 하면 가로로 미는 사진 칸이
      링크 **안**에 들어가는데, 아이폰 사파리는 링크 위에서 시작한 끌기를
      링크를 집어 드는 몸짓으로 먼저 봐서 사진이 안 넘어갔다.
      사진 쪽은 밀대가 링크를 품고(components/item-photos.tsx), 글자 줄은
      따로 링크로 감싼다. 밑줄을 같이 긋기 위한 group 만 바깥에 남는다.
    */
    <div className="group block">
      <div className="relative">
        {/* 올려 둔 사진을 **여기서 다 넘겨 본다.** 예전에는 대표 한 장만 보여서
            뒷모습 하나 보려고 한 벌씩 눌러 들어갔다 나와야 했다. */}
        <ItemPhotos
          href={href}
          paths={itemPhotos(item)}
          alt={item.name}
          category={item.category}
          priority={priority}
          className={`aspect-square rounded-xl ${item.archived_at ? "opacity-55" : ""}`}
        />
        {/* 목록에서 숫자를 다 늘어놓아 봐야 안 읽는다. 적어 뒀다는 것만 알면 되고,
            값은 상세나 실측 비교에서 본다 (자세한 값은 title 에 남긴다).
            글자 줄에 두면 이름·색·사이즈에 묻혀서 사진 위로 올렸다. */}
        {measurements ? (
          <span
            title={measurements}
            /* 사진 위에 얹힌 표라 누름을 먹으면 안 된다. 밑의 사진(=링크)으로 보낸다 */
            className="pointer-events-none absolute right-2 top-2 rounded-full bg-paper/90 px-2
              py-1 text-[10px] font-medium text-ink shadow-sm backdrop-blur-sm"
          >
            📏 실측
          </span>
        ) : null}
      </div>

      <WarmLink href={href} className="mt-3 block space-y-1">
        <p className="text-xs uppercase tracking-[0.12em] text-muted">
          {CATEGORY_META[item.category].label}
          {item.subcategory ? ` · ${item.subcategory}` : ""}
          {item.archived_at ? " · 보관" : ""}
        </p>
        <p className="text-sm font-semibold group-hover:underline">{item.name}</p>
        {item.brand ? <p className="text-sm text-muted">{item.brand}</p> : null}
        <p className="flex items-center gap-2 text-sm text-muted">
          <ColorDot hex={item.color_hex} />
          {item.color_name}
          {item.size_label ? <span className="text-line">|</span> : null}
          {item.size_label}
          {item.fit ? <span className="text-line">|</span> : null}
          {item.fit ? FIT_SHORT[item.fit] : null}
        </p>
        {/* 다음에 살 때 참고하는 값이라 옷장에서 바로 보여야 한다.
            칸이 좁아 몇 개만 적고 나머지는 개수로 (전부는 title 에). */}
        {parts.length > 0 ? (
          <p className="flex flex-wrap gap-1 pt-0.5" title={parts.join(" · ")}>
            {parts.slice(0, PART_LIMIT).map((part) => (
              <span key={part} className="rounded-full bg-mist px-2 py-0.5 text-[11px] text-ink">
                {part}
              </span>
            ))}
            {parts.length > PART_LIMIT ? (
              <span className="px-1 py-0.5 text-[11px] text-muted">
                +{parts.length - PART_LIMIT}
              </span>
            ) : null}
          </p>
        ) : null}
      </WarmLink>
    </div>
  );
}
