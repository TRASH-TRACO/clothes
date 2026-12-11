"use client";

import { useEffect, useState } from "react";

import { subscribePush, testPush, unsubscribePush } from "@/app/actions/push";

/**
 * 하루 두 번 오는 알림을 이 기기에서 켤지.
 *
 * 알림 허락은 **기기마다** 따로다. 폰에서 켠다고 노트북에서도 오는 게 아니라서,
 * 켜져 있는지는 서버가 아니라 이 브라우저에 물어본다.
 *
 * 아이폰은 **홈 화면에 추가한 뒤에야** 알림을 쓸 수 있다 (iOS 16.4+). 사파리
 * 탭에서는 PushManager 자체가 없어서 아래 지원 검사에 걸린다.
 */
type State = "checking" | "unsupported" | "denied" | "off" | "on" | "working";

export function PushToggle({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<State>("checking");
  const [message, setMessage] = useState<string | null>(null);
  /** 이 기기의 등록 주소. 시험 삼아 보낼 때 어느 기기인지 가리키는 값이다 */
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (
        typeof window === "undefined" ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        if (alive) setState("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (alive) setState("denied");
        return;
      }
      try {
        const registration = await navigator.serviceWorker.getRegistration("/");
        const existing = await registration?.pushManager.getSubscription();
        if (alive) {
          setEndpoint(existing?.endpoint ?? null);
          setState(existing ? "on" : "off");
        }
      } catch {
        if (alive) setState("off");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function turnOn() {
    setState("working");
    setMessage(null);
    try {
      // 허락은 반드시 누른 직후에 물어야 한다. 시간이 지나면 브라우저가 무시한다.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;

      const key = decodeKey(publicKey);
      // 브라우저는 65바이트 점만 받는다. 여기서 걸리면 서버에 넣은 값이 잘못된 것이다
      if (key.length !== 65 || key[0] !== 4) {
        setState("off");
        setMessage(
          `서버에 넣은 알림 공개 키가 잘못됐습니다 (${publicKey.length}자 · ${key.length}바이트). ` +
            "87자 · 65바이트여야 합니다.",
        );
        return;
      }

      const subscription = await subscribeWith(registration, key);

      const json = subscription.toJSON();
      const result = await subscribePush({
        endpoint: subscription.endpoint,
        p256dh: json.keys?.p256dh ?? "",
        auth: json.keys?.auth ?? "",
      });
      if (!result.ok) {
        // 서버가 못 받았으면 이 기기의 구독도 되돌린다. 안 그러면 켜진 척만 한다.
        await subscription.unsubscribe().catch(() => {});
        setState("off");
        setMessage(result.reason ?? "등록하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
        return;
      }
      setEndpoint(subscription.endpoint);
      setState("on");
      setMessage("이제 저녁 6시와 아침 7시 20분에 알려드릴게요. 아래에서 한 통 보내 확인해 보세요.");
    } catch (cause) {
      setState("off");
      // **뭉뚱그리지 않는다.** 예전에는 전부 "켜지 못했습니다" 라고만 해서
      // 무엇을 고쳐야 할지 알 길이 없었다.
      setMessage(reason(cause));
    }
  }

  async function turnOff() {
    setState("working");
    setMessage(null);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await unsubscribePush(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setEndpoint(null);
      setState("off");
      setMessage("이 기기에는 더 보내지 않습니다.");
    } catch {
      setState("on");
      setMessage("끄지 못했습니다.");
    }
  }

  /**
   * 한 통 보내 본다.
   *
   * 켰다는 말만 보고는 진짜 오는지 알 수 없다. 이 길은 매일 도는 알림과 달리
   * 로그인한 사람이 자기 구독으로 보내므로, 이게 되면 키·구독·서비스워커까지
   * 다 맞다는 뜻이고 저녁 알림만 안 오면 cron 쪽 문제로 좁혀진다.
   */
  async function test() {
    if (!endpoint) return;
    setTesting(true);
    setMessage(null);
    try {
      const result = await testPush(endpoint);
      setMessage(
        result.ok
          ? "보냈습니다. 잠시 뒤 알림이 뜨면 제대로 켜진 것입니다."
          : (result.reason ?? "보내지 못했습니다."),
      );
    } catch {
      setMessage("보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    } finally {
      setTesting(false);
    }
  }

  if (state === "checking") {
    return <p className="text-sm text-muted">확인하는 중…</p>;
  }

  if (state === "unsupported") {
    return (
      <p className="rounded-xl bg-mist px-5 py-4 text-sm text-muted">
        이 브라우저에서는 알림을 켤 수 없습니다.
        <span className="mt-1 block">
          아이폰은 <span className="font-medium text-ink">홈 화면에 추가</span>한 뒤 그 아이콘으로
          열어야 알림을 쓸 수 있습니다 (iOS 16.4 이상).
        </span>
      </p>
    );
  }

  if (state === "denied") {
    return (
      <p className="rounded-xl bg-mist px-5 py-4 text-sm text-muted">
        알림이 차단돼 있습니다. 기기 설정에서 이 앱의 알림을 허용한 뒤 다시 와 주세요.
      </p>
    );
  }

  const on = state === "on";
  const busy = state === "working";

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={on ? turnOff : turnOn}
          disabled={busy}
          className={on ? "btn-light" : "btn-dark"}
        >
          {busy ? "잠시만요…" : on ? "이 기기 알림 끄기" : "이 기기에서 알림 받기"}
        </button>

        {/* 켰다는 말만 보고는 진짜 오는지 알 수 없다. 한 통 보내 보면 끝난다 */}
        {on && endpoint ? (
          <button
            type="button"
            onClick={() => void test()}
            disabled={testing || busy}
            className="btn-dark"
          >
            {testing ? "보내는 중…" : "지금 한 통 보내기"}
          </button>
        ) : null}
      </div>
      {message ? <p className="mt-3 text-sm text-muted">{message}</p> : null}
    </div>
  );
}

/**
 * 공개 키는 base64url 글자인데 브라우저는 바이트를 달라고 한다.
 * (`-` `_` 를 되돌리고 `=` 를 채워 넣은 뒤 푼다)
 */
function decodeKey(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.padEnd(value.length + ((4 - (value.length % 4)) % 4), "=");
  const binary = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * 구독하기. **이미 다른 키로 구독돼 있으면 그걸 풀고 다시 한다.**
 *
 * 서버의 VAPID 키를 새로 만들어 넣으면 이 기기에 남아 있던 옛 구독과 키가 달라서
 * `InvalidStateError` 가 난다. 사람이 할 수 있는 게 없는 오류라 (앱을 지웠다
 * 다시 깔아야 한다) 여기서 알아서 푼다.
 */
async function subscribeWith(registration: ServiceWorkerRegistration, key: Uint8Array) {
  const options: PushSubscriptionOptionsInit = {
    // 안 보이는 알림은 못 쓴다 (브라우저가 막는다). 어차피 보여줄 목적이다.
    userVisibleOnly: true,
    applicationServerKey: key as BufferSource,
  };

  try {
    return await registration.pushManager.subscribe(options);
  } catch (cause) {
    if ((cause as { name?: string })?.name !== "InvalidStateError") throw cause;
    const stale = await registration.pushManager.getSubscription();
    await stale?.unsubscribe();
    return await registration.pushManager.subscribe(options);
  }
}

/** 브라우저가 준 오류를 사람이 읽을 말로. 무엇을 해야 하는지까지 적는다 */
function reason(cause: unknown): string {
  const error = cause as { name?: string; message?: string };
  const name = error?.name ?? "";

  if (name === "NotAllowedError") {
    return "브라우저가 알림을 막았습니다. 기기 설정에서 이 앱의 알림을 허용한 뒤 다시 눌러주세요.";
  }
  if (name === "AbortError") {
    return "알림 서비스에 등록하지 못했습니다. 네트워크를 확인하고 잠시 뒤 다시 시도해 주세요. (아이폰은 홈 화면에 추가한 앱에서만 됩니다)";
  }
  if (name === "InvalidStateError") {
    return "이 기기에 예전 알림 등록이 남아 있습니다. 앱을 완전히 껐다 다시 열고 눌러주세요.";
  }
  if (name === "NotSupportedError") {
    return "이 브라우저에서는 알림을 켤 수 없습니다. 아이폰은 홈 화면에 추가한 앱에서만 됩니다.";
  }
  // 모르는 오류는 **그대로 보여준다.** 숨기면 고칠 수가 없다
  return `알림을 켜지 못했습니다${name ? ` (${name})` : ""}. ${error?.message ?? ""}`.trim();
}
