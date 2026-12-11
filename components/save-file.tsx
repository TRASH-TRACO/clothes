"use client";

import { useCallback, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

type Props = {
  /** 받아올 주소 */
  url: string;
  /** 저장될 이름 */
  name: string;
  /** 파일 종류 (image/jpeg · application/zip) */
  type: string;
  children: ReactNode;
  className?: string;
  /** 받아오는 동안 보여줄 말. 없으면 children 을 그대로 둔다 */
  busyLabel?: ReactNode;
  /** 한 번 더 눌러 달라고 할 때 보여줄 말 */
  readyLabel?: ReactNode;
  title?: string;
  "aria-label"?: string;
};

/** 공유 창을 띄울 수 있는 기기인가 (아이폰·아이패드·안드로이드) */
function canShareFiles() {
  return typeof navigator !== "undefined" && typeof navigator.canShare === "function";
}

/** 기기 성격은 안 바뀐다. 구독할 게 없어서 빈 함수를 둔다 */
function subscribe() {
  return () => {};
}

/**
 * 파일 저장 단추.
 *
 * **아이폰·아이패드에서 `<a download>` 는 잘 안 먹는다.** 홈 화면 앱으로 띄워 두면
 * 사파리가 "…에서 열기 / 기타" 같은 애매한 창을 띄우고, 거기서는 사진 앱에도
 * 파일 앱에도 바로 못 넣는다.
 *
 * 그래서 그런 기기에서는 **파일을 손에 쥔 채로 공유 창을 띄운다.** 그러면
 * `이미지 저장`·`"파일"에 저장` 이 바로 뜨고, 파일 앱에서는 폴더까지 고를 수 있다.
 * 데스크톱은 공유 창이 없으므로 평범한 내려받기 링크 그대로다 — 그게 제일 빠르다.
 *
 * **웹앱이 특정 폴더에 바로 넣는 건 iOS 에서 아예 안 된다** (파일 저장 위치를
 * 고르는 API 가 사파리에 없다). 공유 창에서 폴더를 고르는 게 지금 할 수 있는
 * 가장 짧은 길이다.
 *
 * 한 가지 더: 받아오는 데 시간이 걸리면 사파리가 "사용자가 누른 김에 하는 일" 로
 * 안 봐서 공유 창을 막는다 (클립보드 때와 같은 이유). 그때는 **받아 둔 파일을 들고
 * 있다가** 한 번 더 누를 때 바로 띄운다.
 */
export function SaveFile({
  url,
  name,
  type,
  children,
  className = "",
  busyLabel,
  readyLabel,
  title,
  "aria-label": ariaLabel,
}: Props) {
  const share = useSyncExternalStore(subscribe, canShareFiles, () => false);
  const [stage, setStage] = useState<"idle" | "loading" | "ready">("idle");
  const held = useRef<File | null>(null);

  const open = useCallback(async (file: File) => {
    // 못 보내는 종류면 공유를 접고 평범하게 내려받는다
    if (!navigator.canShare?.({ files: [file] })) {
      fallback(file, name);
      return "done" as const;
    }
    try {
      await navigator.share({ files: [file] });
      return "done" as const;
    } catch (cause) {
      const error = cause as { name?: string };
      // 사용자가 닫았다 — 아무 일도 안 일어난 게 맞다
      if (error?.name === "AbortError") return "done" as const;
      // 누른 김에 하는 일로 안 봤다 — 파일은 들고 있다가 한 번 더 누를 때 띄운다
      if (error?.name === "NotAllowedError") return "ready" as const;
      fallback(file, name);
      return "done" as const;
    }
  }, [name]);

  const onClick = useCallback(async () => {
    if (stage === "loading") return;

    // 이미 받아 둔 게 있으면 그걸로 바로 연다 (새로 누른 것이라 창이 뜬다)
    const ready = held.current;
    if (ready) {
      const next = await open(ready);
      if (next === "done") held.current = null;
      setStage(next === "done" ? "idle" : "ready");
      return;
    }

    setStage("loading");
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      const file = new File([blob], name, { type: blob.type || type });
      const next = await open(file);
      held.current = next === "ready" ? file : null;
      setStage(next === "done" ? "idle" : "ready");
    } catch {
      // 못 받아왔으면 브라우저에게 맡긴다
      window.location.href = url;
      setStage("idle");
    }
  }, [stage, url, name, type, open]);

  // 공유 창이 없는 기기(데스크톱)는 예전 그대로가 제일 빠르다
  if (!share) {
    return (
      <a href={url} download={name} className={className} title={title} aria-label={ariaLabel}>
        {children}
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void onClick()}
      className={className}
      title={title}
      aria-label={ariaLabel}
    >
      {stage === "loading" ? (busyLabel ?? children) : null}
      {stage === "ready" ? (readyLabel ?? children) : null}
      {stage === "idle" ? children : null}
    </button>
  );
}

/** 공유가 안 되면 받아 둔 파일을 그대로 내려받게 한다 */
function fallback(file: File, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // 누르자마자 지우면 사파리가 못 받는 경우가 있다
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
