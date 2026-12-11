"use client";

import { useActionState } from "react";

import { saveProfile } from "@/app/actions/profile";
import { PhotoInput } from "@/components/photo-input";
import type { ActionState } from "@/lib/types";

/**
 * 헤더 오른쪽 위에 쓸 이름과 사진.
 *
 * **둘 다 안 정해도 된다.** 그때는 이메일 앞부분과 그 첫 글자를 쓴다.
 * 안 정했다고 빈 동그라미가 뜨면 고장난 것처럼 보인다.
 */
export function ProfileForm({
  userId,
  nickname,
  avatarPath,
  fallbackName,
}: {
  userId: string;
  nickname: string | null;
  avatarPath: string | null;
  /** 안 정했을 때 쓰는 이름 (이메일 앞부분) */
  fallbackName: string;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(saveProfile, null);

  return (
    <form action={formAction} className="flex flex-wrap items-start gap-6">
      <div className="w-28 shrink-0">
        <PhotoInput
          userId={userId}
          defaultPath={avatarPath}
          name="avatar_path"
          emptyLabel="사진"
          alt="프로필 사진"
        />
      </div>

      <div className="min-w-[200px] flex-1">
        <label className="label" htmlFor="nickname">
          이름 (선택)
        </label>
        <input
          id="nickname"
          name="nickname"
          defaultValue={nickname ?? ""}
          maxLength={20}
          placeholder={fallbackName}
          className="field"
        />
        <p className="mt-2 text-xs text-muted">
          안 적으면 <span className="font-medium text-ink">{fallbackName}</span> 으로 보입니다.
        </p>

        <button type="submit" disabled={pending} className="btn-dark mt-4 px-5 py-2.5">
          {pending ? "저장 중…" : "저장"}
        </button>

        {state?.message ? (
          <p className={`mt-3 text-sm ${state.ok ? "text-muted" : "text-accent"}`}>
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
