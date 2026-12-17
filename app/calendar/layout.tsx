import { ClosetDataProvider } from "@/components/closet-data";
import { getAllLinks, getItems, getOutfits } from "@/lib/data";

/**
 * 캘린더 구역 전체가 같이 쓰는 데이터.
 * 날짜를 옮겨 다녀도 레이아웃은 다시 받지 않으므로, 옷·코디 목록은 한 번만 불러온다.
 */
export default async function CalendarLayout({ children }: LayoutProps<"/calendar">) {
  const [items, outfits, links] = await Promise.all([
    getItems({ sort: "recent" }),
    getOutfits(),
    // 어울리는/안 어울리는 짝. 옷을 고를 때 앞뒤로 세우는 데 쓴다 (schema.sql 21·23)
    getAllLinks(),
  ]);

  return (
    <ClosetDataProvider items={items} outfits={outfits} links={links.rows}>
      {children}
    </ClosetDataProvider>
  );
}
