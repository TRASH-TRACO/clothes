import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { archiveItem, deleteItem, unarchiveItem } from "@/app/actions/items";
import { unlinkItems } from "@/app/actions/item-links";
import { ConfirmForm } from "@/components/confirm-form";
import { ColorDot } from "@/components/color-dot";
import { MeasurementGrid } from "@/components/measurement-grid";
import { PhotoCarousel } from "@/components/photo-carousel";
import { CATEGORY_META, byCategory } from "@/lib/categories";
import { FIT_LABELS } from "@/lib/feedback";
import { OutfitCard } from "@/components/outfit-card";
import { ItemLinkPicker } from "@/components/item-links";
import { ItemPhoto } from "@/components/item-photo";
import { getItem, getItems, getLinkedItems, getOutfitsWithItem } from "@/lib/data";
import { itemPhotos } from "@/lib/photos";

export async function generateMetadata({ params }: PageProps<"/closet/[id]">): Promise<Metadata> {
  const { id } = await params;
  const item = await getItem(id);
  return { title: item?.name ?? "옷" };
}

export default async function ItemPage({ params }: PageProps<"/closet/[id]">) {
  const { id } = await params;
  const item = await getItem(id);
  if (!item) notFound();

  const [outfits, linked] = await Promise.all([
    getOutfitsWithItem(item.id),
    getLinkedItems(item.id),
  ]);

  // 이을 수 있는 옷 = 내 옷장 전부 - 나 자신 - 이미 이어 둔 것
  // (보관함도 넣는다. 안 입는 옷이어도 "그 옷엔 이게 어울렸다" 는 기록이다)
  const linkedIdSet = new Set(linked.items.map((one) => one.id));
  //
  // 세우는 순서가 곧 고르는 칸의 순서다. **분류별로 묶고** (모자 → 아우터 → …),
  // 그 안은 받은 순서, 곧 최근에 더한 순이다. 예전에는 이름순이라 "왜 이 순서지"
  // 싶은 목록이 나왔다 — 글자순은 옷장을 기억하는 방식이 아니다.
  const candidates = linked.ready
    ? (await getItems({ include: "all" }))
        .filter((one) => one.id !== item.id && !linkedIdSet.has(one.id))
        .sort(byCategory)
    : [];

  return (
    <div className="mx-auto max-w-7xl px-6 py-12 lg:px-10">
      <Link href="/closet" className="text-sm text-muted underline underline-offset-4">
        ← 옷장으로
      </Link>

      <div className="mt-6 grid gap-12 lg:grid-cols-2">
        <PhotoCarousel paths={itemPhotos(item)} alt={item.name} category={item.category} />

        <div>
          <p className="eyebrow">
            {CATEGORY_META[item.category].label}
            {item.subcategory ? ` · ${item.subcategory}` : ""}
          </p>
          <h1 className="display mt-3 text-5xl">{item.name}</h1>
          {item.archived_at ? (
            <p className="mt-4 inline-block rounded-full bg-mist px-4 py-2 text-sm">
              보관함에 있습니다 · 옷장과 코디에는 안 나옵니다
            </p>
          ) : null}
          {item.brand ? <p className="mt-3 text-lg text-muted">{item.brand}</p> : null}

          <dl className="mt-8 space-y-3 border-t border-line pt-8 text-sm">
            <div className="flex gap-4">
              <dt className="w-24 shrink-0 text-muted">색상</dt>
              <dd className="flex items-center gap-2 font-medium">
                <ColorDot hex={item.color_hex} size={14} />
                {item.color_name}
              </dd>
            </div>
            {item.size_label || item.fit ? (
              <div className="flex gap-4">
                <dt className="w-24 shrink-0 text-muted">사이즈</dt>
                <dd className="font-medium">
                  {item.size_label}
                  {item.size_label && item.fit ? " · " : ""}
                  {item.fit ? `입어보니 ${FIT_LABELS[item.fit]}` : ""}
                </dd>
              </div>
            ) : null}
            <div className="flex gap-4">
              <dt className="w-24 shrink-0 text-muted">등록일</dt>
              <dd className="font-medium">
                {new Date(item.created_at).toLocaleDateString("ko-KR")}
              </dd>
            </div>
          </dl>

          <section className="mt-8 border-t border-line pt-8">
            <div className="mb-4 flex items-center justify-between gap-4">
              <h2 className="eyebrow">실측</h2>
              {/* 살까 말까 할 때 가지고 있는 옷과 견줘 본다 */}
              <Link
                href={`/compare?a=${item.id}`}
                className="text-sm underline underline-offset-4 hover:text-muted"
              >
                다른 옷과 비교 →
              </Link>
            </div>
            <MeasurementGrid item={item} />
          </section>

          {item.notes ? (
            <section className="mt-8 border-t border-line pt-8">
              <h2 className="eyebrow mb-3">메모</h2>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{item.notes}</p>
            </section>
          ) : null}

          <div className="mt-10 flex flex-wrap items-center gap-4 border-t border-line pt-8">
            <Link href={`/closet/${item.id}/edit`} className="btn-dark">
              수정하기
            </Link>
            {item.archived_at ? (
              <form action={unarchiveItem}>
                <input type="hidden" name="id" value={item.id} />
                <button type="submit" className="btn-light">
                  옷장으로 되돌리기
                </button>
              </form>
            ) : (
              <Link href={`/studio?${item.category}=${item.id}`} className="btn-light">
                이 옷으로 코디하기
              </Link>
            )}

            {/* 버리기 전에 한 단계 둔다. 다음에 옷 살 때 참고할 실측이 남아 있다 */}
            {item.archived_at ? null : (
              <form action={archiveItem}>
                <input type="hidden" name="id" value={item.id} />
                <button type="submit" className="btn-ghost">
                  보관함에 넣기
                </button>
              </form>
            )}

            <div className="ml-auto">
              <ConfirmForm
                action={deleteItem}
                hidden={{ id: item.id }}
                label="삭제"
                triggerClassName="text-sm text-muted underline underline-offset-4 hover:text-accent"
                title={`${item.name}, 지울까요?`}
                body="사진과 실측, 이 옷이 들어간 코디 연결까지 사라집니다. 되돌릴 수 없습니다. 이제 안 입는 것뿐이라면 보관함에 넣어두는 편이 낫습니다."
                confirmLabel="삭제"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 잘 어울리는 옷. 한쪽에서만 이어도 양쪽에서 보인다 (schema.sql 21).
          SQL 을 아직 안 돌렸으면 이 구역을 통째로 안 그린다 — 눌러 봐야 안 되는
          단추를 보여줄 이유가 없다. */}
      {linked.ready ? (
        <section className="mt-16 border-t border-line pt-10">
          <div className="mb-6 flex items-end justify-between gap-4">
            <h2 className="display text-3xl sm:text-4xl">잘 어울리는 옷</h2>
            {linked.items.length > 0 ? (
              <p className="shrink-0 text-sm text-muted">{linked.items.length}개</p>
            ) : null}
          </div>

          {linked.items.length > 0 ? (
            <div className="mb-6 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
              {linked.items.map((other) => (
                <div key={other.id}>
                  <Link href={`/closet/${other.id}`} className="group block">
                    <ItemPhoto
                      path={other.photo_path}
                      alt={other.name}
                      category={other.category}
                      className="aspect-square w-full rounded-xl"
                      sizes="(max-width: 768px) 50vw, 20vw"
                    />
                    <p className="mt-2 truncate text-sm font-medium group-hover:underline">
                      {other.name}
                    </p>
                  </Link>
                  <form action={unlinkItems}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="other" value={other.id} />
                    <button
                      type="submit"
                      className="mt-1 text-xs text-muted underline underline-offset-4 hover:text-accent"
                    >
                      끊기
                    </button>
                  </form>
                </div>
              ))}
            </div>
          ) : (
            <p className="mb-6 text-sm text-muted">
              이 옷과 같이 입기 좋은 옷을 이어 두면, 그 옷에서도 이 옷이 보입니다.
            </p>
          )}

          <ItemLinkPicker itemId={item.id} candidates={candidates} />
        </section>
      ) : null}

      {outfits.length > 0 ? (
        <section className="mt-16 border-t border-line pt-10">
          <div className="mb-6 flex items-end justify-between gap-4">
            <h2 className="display text-3xl sm:text-4xl">이 옷이 들어간 코디</h2>
            <p className="shrink-0 text-sm text-muted">{outfits.length}개</p>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
            {outfits.map((outfit) => (
              <OutfitCard key={outfit.id} outfit={outfit} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
