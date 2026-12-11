import "server-only";

import webpush from "web-push";

import type { PushMessage } from "./push-message";

/**
 * 브라우저에 알림을 밀어 넣는 부분.
 *
 * 열쇠 두 개(VAPID)가 한 쌍이다. 공개 키는 브라우저에 주고 (숨길 값이 아니다),
 * 개인 키는 서버에만 둔다. 이 쌍이 바뀌면 이미 켜 둔 구독은 전부 무효가 되므로
 * 한 번 정하면 안 바꾼다.
 *
 *   npx web-push generate-vapid-keys
 */
const PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY ?? "";
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY ?? "";
/** 보내는 쪽 연락처. 푸시 서비스가 문제 생기면 여기로 연락한다 */
const SUBJECT = process.env.VAPID_SUBJECT ?? "mailto:closet@example.com";

export function hasPushKeys() {
  return PUBLIC_KEY.length > 0 && PRIVATE_KEY.length > 0;
}

/**
 * 키가 **모양부터 틀렸는지** 본다. 틀렸으면 그 이유를 한 줄로 돌려준다.
 *
 * 브라우저는 공개 키를 **65바이트 점**(0x04 로 시작)으로 받는다. 값이 그 모양이
 * 아니면 알림을 켜는 순간에야 알 수 없는 오류로 떨어지는데, 그때는 이유를 알
 * 길이 없다 (개인 키를 공개 키 칸에 넣는 실수가 흔하다 — 43자다).
 *
 * 그래서 화면을 그릴 때 미리 본다. 값 자체는 절대 안 돌려준다.
 */
export function pushKeyProblem(): string | null {
  if (!hasPushKeys()) return null;

  if (PUBLIC_KEY.trim() !== PUBLIC_KEY || PRIVATE_KEY.trim() !== PRIVATE_KEY) {
    return "키 앞뒤에 공백이나 줄바꿈이 섞여 있습니다. 붙여넣을 때 한 줄로 들어갔는지 봐주세요.";
  }

  let bytes: Buffer;
  try {
    bytes = Buffer.from(PUBLIC_KEY, "base64url");
  } catch {
    return "VAPID_PUBLIC_KEY 를 읽지 못했습니다. base64url 글자(A-Z a-z 0-9 - _)만 들어가야 합니다.";
  }

  if (bytes.length !== 65 || bytes[0] !== 4) {
    return `VAPID_PUBLIC_KEY 가 공개 키 모양이 아닙니다 (${PUBLIC_KEY.length}자 · ${bytes.length}바이트). 공개 키는 87자 · 65바이트이고 B 로 시작합니다 — 개인 키(43자)를 넣지 않았는지 봐주세요.`;
  }

  if (Buffer.from(PRIVATE_KEY, "base64url").length !== 32) {
    return `VAPID_PRIVATE_KEY 가 개인 키 모양이 아닙니다 (${PRIVATE_KEY.length}자). 개인 키는 43자 · 32바이트입니다.`;
  }

  return null;
}

/** 브라우저가 구독할 때 필요한 공개 키. 없으면 알림 기능 자체를 숨긴다 */
export function pushPublicKey(): string | null {
  return hasPushKeys() ? PUBLIC_KEY : null;
}

export type StoredSubscription = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

/**
 * 보낸 결과.
 *   sent   — 푸시 서비스가 받았다 (기기에 떴는지까지는 알 수 없다)
 *   gone   — 이 구독은 죽었다. 지워야 한다 (앱을 지웠거나 알림을 껐다)
 *   failed — 이번에만 실패. 다음에 다시 보낸다
 */
export type PushResult = "sent" | "gone" | "failed";

/** 보낸 자리에서 더 알아낸 것. 시험 삼아 보낼 때 이유를 말해 주려고 쓴다 */
export type PushAttempt = {
  result: PushResult;
  /** 푸시 서비스가 준 상태 코드 (403 · 400 …) */
  status?: number;
  /** 푸시 서비스가 준 설명. 사람에게 그대로 보여줘도 되는 말이다 */
  detail?: string;
};

/**
 * 한 번 보내 보고 **왜 안 됐는지까지** 돌려준다.
 *
 * 매일 도는 쪽(app/api/push/daily)은 결과만 있으면 되지만, 사람이 눌러서
 * 시험해 보는 쪽은 이유가 없으면 고칠 수가 없다.
 */
export async function tryPush(
  subscription: StoredSubscription,
  message: PushMessage,
): Promise<PushAttempt> {
  if (!hasPushKeys()) return { result: "failed", detail: "서버에 알림 키가 없습니다." };
  webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY);

  try {
    await webpush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      JSON.stringify(message),
      // 폰이 꺼져 있어도 하루치는 기다려 준다. 그보다 오래된 건 보낼 이유가 없다.
      { TTL: 12 * 60 * 60 },
    );
    return { result: "sent" };
  } catch (error) {
    // 404/410 은 "그런 구독 없다" 는 뜻이다. 계속 들고 있어 봐야 매번 실패한다.
    const status = (error as { statusCode?: number }).statusCode;
    const body = (error as { body?: string }).body;
    return {
      result: status === 404 || status === 410 ? "gone" : "failed",
      status,
      detail: typeof body === "string" && body.trim() ? body.trim().slice(0, 200) : undefined,
    };
  }
}

export async function sendPush(
  subscription: StoredSubscription,
  message: PushMessage,
): Promise<PushResult> {
  return (await tryPush(subscription, message)).result;
}
