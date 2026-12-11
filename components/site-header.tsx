import Link from "next/link";

import { AppRefresh } from "@/components/app-refresh";
import { NavLinks } from "@/components/nav-links";
import { UserMenu } from "@/components/user-menu";
import { getProfile } from "@/lib/data";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function SiteHeader() {
  // 이름·사진까지 한 번에 받아 온다 (설정·로그아웃이 이 단추 안에 들어간다)
  const profile = isSupabaseConfigured() ? await getProfile() : null;

  return (
    <header className="sticky top-0 z-40 bg-paper">
      <div className="flex h-16 items-center justify-between gap-6 border-b border-line px-4 sm:px-6 lg:px-10">
        <Link href="/" className="display text-2xl leading-none">
          Closet
        </Link>

        <NavLinks className="hidden items-center gap-8 md:flex" />

        <div className="flex items-center gap-3">
          {profile ? (
            <>
              <AppRefresh />
              <Link href="/closet/new" className="btn-dark px-5 py-2.5">
                옷 등록
              </Link>
              {/* 설정·로그아웃은 이 안에 있다. 자주 누르는 것도 아닌데 헤더에
                  자리를 둘이나 먹고 있었다 */}
              <UserMenu
                name={profile.name}
                email={profile.email}
                avatarPath={profile.avatarPath}
              />
            </>
          ) : (
            <Link href="/login" className="btn-dark px-5 py-2.5">
              시작하기
            </Link>
          )}
        </div>
      </div>

      <NavLinks className="flex items-center gap-6 overflow-x-auto border-b border-line px-4 py-3 md:hidden no-scrollbar" />
    </header>
  );
}
