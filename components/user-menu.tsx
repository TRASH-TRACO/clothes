"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { signOut } from "@/app/actions/auth";
import { photoUrl } from "@/lib/supabase/env";

type Props = {
  /** 보여줄 이름. 안 정했으면 이메일 앞부분이 들어온다 */
  name: string;
  email: string | null;
  avatarPath: string | null;
};

/**
 * 헤더 오른쪽 위 사람 단추.
 *
 * 설정과 로그아웃이 헤더에 따로 나와 있었다. 자주 누르는 것도 아닌데 자리를
 * 둘이나 먹고, 좁은 화면에서는 이메일이 잘려서 뭔지도 모를 글자가 떠 있었다.
 * 하나로 묶어 **누르면 아래로 열리게** 한다.
 *
 * 열고 닫는 규칙은 셋이다 — 바깥을 누르면 닫히고, Esc 로 닫히고, 안에서 뭘
 * 고르면 닫힌다. 셋 다 없으면 한 번 연 판이 계속 따라다닌다.
 */
/**
 * 로그아웃할 때 담아 둔 화면·사진을 비운다.
 *
 * 서비스 워커가 끊겼을 때 쓰려고 화면을 담아 두는데 (public/sw.js), 거기엔
 * **그 사람 옷장이 그대로 들어 있다.** 안 비우면 다음 사람이 비행기 모드로
 * 열었을 때 남의 옷이 뜬다.
 *
 * 로그아웃을 막지는 않는다 — 워커가 없거나 메시지가 안 가도 로그아웃은 된다.
 */
function forgetCached() {
  try {
    navigator.serviceWorker?.controller?.postMessage("clear-cache");
  } catch {
    // 사파리 비공개 탭처럼 워커가 아예 없는 곳이 있다
  }
}

export function UserMenu({ name, email, avatarPath }: Props) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;

    function onDown(event: PointerEvent) {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      // 닫고 나면 눌렀던 자리로 돌아가야 키보드로 계속 쓸 수 있다
      buttonRef.current?.focus();
    }

    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const avatar = photoUrl(avatarPath);

  return (
    <div ref={boxRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((was) => !was)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        /* 좁은 화면에서는 이름이 숨으므로 (아래 sm:inline) 읽어 줄 말이 없어진다 */
        aria-label={`${name} 메뉴`}
        /* 좁은 화면에서는 동그라미만 둔다. 헤더에 '옷 등록' 단추가 같이 있어서
           이름까지 펴면 로고를 밀어낸다 */
        className="flex items-center gap-2 rounded-full border border-line p-1 transition-colors
          hover:border-ink sm:pr-3"
      >
        <span
          aria-hidden
          className="relative grid h-8 w-8 shrink-0 place-items-center overflow-hidden
            rounded-full bg-mist text-sm font-semibold uppercase"
        >
          {avatar ? (
            <Image src={avatar} alt="" fill sizes="32px" unoptimized className="object-cover" />
          ) : (
            // 사진이 없으면 첫 글자. 한글도 이모지도 한 글자면 된다
            [...name][0]
          )}
        </span>
        <span className="hidden max-w-[120px] truncate text-sm font-medium sm:inline">{name}</span>
      </button>

      {open ? (
        <div
          id={id}
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-xl
            border border-line bg-paper shadow-lg"
        >
          {email ? (
            <p className="truncate border-b border-line px-4 py-3 text-xs text-muted" title={email}>
              {email}
            </p>
          ) : null}

          <Link
            href="/settings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="block px-4 py-3 text-sm hover:bg-mist"
          >
            설정
          </Link>

          <form action={signOut} onSubmit={forgetCached}>
            <button
              type="submit"
              role="menuitem"
              className="block w-full border-t border-line px-4 py-3 text-left text-sm
                text-muted hover:bg-mist hover:text-ink"
            >
              로그아웃
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
