"use client";

import Image from "next/image";
import { useRef, useState } from "react";

import { WarmLink } from "@/components/warm-link";
import { CATEGORY_META, type Category } from "@/lib/categories";
import { photoUrl } from "@/lib/supabase/env";

type Props = {
  paths: string[];
  alt: string;
  category: Category;
  /**
   * 눌렀을 때 갈 곳. **링크가 이 안에 있다** — 바깥에 두면 안 된다 (아래).
   */
  href?: string;
  className?: string;
  /** 첫 화면에 보이는 몇 칸만. 나머지는 스크롤해서 올 때 받는다 */
  priority?: boolean;
};

/**
 * 옷장 칸에서 **사진을 넘겨 본다.**
 *
 * 예전에는 대표 한 장만 보였다. 여러 장 올려 둔 옷도 목록에서는 앞모습뿐이라,
 * 뒷모습이나 디테일을 보려면 한 벌씩 눌러 들어갔다 나와야 했다.
 *
 * **링크를 밀대 안에 둔다. 밀대를 링크 안에 두면 안 된다.**
 *
 * 처음에는 칸 전체를 `<a>` 로 감싸고 그 안에 가로 밀대를 뒀다. 크롬에서는
 * 멀쩡히 밀렸는데 아이폰 사파리에서는 안 넘어갔다 — 링크 위에서 시작한 끌기를
 * 사파리가 링크를 집어 드는 몸짓으로 먼저 보기 때문이다. 뒤집으면 평범한
 * 모양이 된다: 가로로 미는 칸 안에 링크가 여럿 들어 있는 것, 가로 목록이면
 * 어디나 그렇게 생겼다.
 *
 * 그래서 **사진 한 장 한 장이 링크다.** 미는 중에 손을 떼도 브라우저가 그
 * 누름을 삼키므로 엉뚱한 데로 안 간다. 점은 링크 바깥(밀대 위)에 있다.
 *
 * **받는 시점**이 이 파일의 절반이다.
 *
 * 칸마다 **대표 한 장만** 붙여 둔다. 둘째 장부터는 자리만 잡아 두고(빈 칸),
 * 손이 닿거나 마우스가 올라온 뒤에 붙인다. 가로로 밀려난 사진은 화면 밖이라
 * `loading="lazy"` 가 알아서 거를 줄 알았는데, 브라우저는 가로 스크롤 칸 안의
 * 것까지 넉넉히 미리 받는다 — 재 보니 여덟 장짜리가 섞인 60벌에서 104장을
 * 받고 있었다. 지금은 60장이고, 넘겨 보는 칸의 것만 더 받는다.
 *
 * 빈 칸이라도 **자리는 차지한다.** 안 그러면 손을 대는 순간 트랙 길이가
 * 늘어나서 밀던 손가락이 엉킨다.
 *
 * 한 번 받은 사진은 서비스 워커가 들고 있어 다음부터는 안 받는다 (public/sw.js).
 */
export function ItemPhotos({ paths, alt, category, href, className = "", priority }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  /** 둘째 장부터 붙였는지. 손이 닿기 전에는 안 받는다 */
  const [woken, setWoken] = useState(false);

  if (paths.length === 0) {
    const blank = (
      <div className="flex h-full w-full items-center justify-center overflow-hidden px-1">
        <span className="display text-2xl text-line">{CATEGORY_META[category].en}</span>
      </div>
    );
    return (
      <div className={`relative overflow-hidden bg-mist ${className}`}>
        {href ? (
          <WarmLink href={href} className="block h-full w-full">
            {blank}
          </WarmLink>
        ) : (
          blank
        )}
      </div>
    );
  }

  const shown = Math.min(Math.max(current, 0), paths.length - 1);
  const wake = () => setWoken(true);

  return (
    <div className={`relative overflow-hidden bg-mist ${className}`}>
      <div
        ref={trackRef}
        // 손이 닿는 순간(미는 것보다 먼저다) 나머지를 붙인다
        onPointerDown={wake}
        onPointerEnter={wake}
        onScroll={(event) => {
          wake();
          const track = event.currentTarget;
          setCurrent(Math.round(track.scrollLeft / track.clientWidth));
        }}
        className="no-scrollbar flex h-full snap-x snap-mandatory overflow-x-auto"
      >
        {paths.map((path, index) => {
          const picture =
            index === 0 || woken ? (
              <Image
                src={photoUrl(path)!}
                alt={paths.length > 1 ? `${alt} ${index + 1}/${paths.length}` : alt}
                fill
                sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                priority={priority && index === 0}
                loading={priority && index === 0 ? undefined : "lazy"}
                unoptimized
                // 마우스로 끌면 브라우저가 그림을 집어 든다. 옆으로 밀려는 것뿐이다
                draggable={false}
                className="object-cover"
              />
            ) : null;

          return (
            <div key={path} className="relative h-full w-full shrink-0 snap-center">
              {href ? (
                /* 길게 누르면 사파리가 링크 미리보기를 띄우며 끌기를 가로챈다.
                   -webkit-touch-callout 을 끄면 미는 몸짓이 밀대로 간다 */
                <WarmLink href={href} className="block h-full w-full [-webkit-touch-callout:none]">
                  {picture}
                </WarmLink>
              ) : (
                picture
              )}
            </div>
          );
        })}
      </div>

      {paths.length > 1 ? (
        /*
          **점을 깔개 위에 얹는다.** 흰 점만 두면 상품 사진처럼 바탕이 밝은
          사진에서 거의 안 보인다 (옷 사진은 대개 흰 배경이다). 어두운 깔개를
          깔면 밝은 사진에서도 어두운 사진에서도 같은 정도로 읽힌다.
        */
        <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
          <span
            className="pointer-events-auto flex items-center gap-1.5 rounded-full bg-ink/45
              px-2 py-1.5 backdrop-blur-[2px]"
          >
            {paths.map((path, index) => (
              <button
                key={path}
                type="button"
                aria-label={`${index + 1}번째 사진`}
                aria-current={index === shown}
                onClick={() => {
                  wake();
                  const track = trackRef.current;
                  track?.scrollTo({ left: track.clientWidth * index, behavior: "smooth" });
                }}
                /* 보이는 건 점만 하고, 누르는 자리는 손가락만 하게 넓힌다
                   (before 로 넓혀서 깔개 크기는 그대로 둔다) */
                className={`relative block h-1.5 w-1.5 rounded-full transition-colors
                  before:absolute before:-inset-[7px] before:content-['']
                  ${index === shown ? "bg-paper" : "bg-paper/55"}`}
              />
            ))}
          </span>
        </div>
      ) : null}
    </div>
  );
}
