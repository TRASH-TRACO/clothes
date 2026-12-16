/**
 * 알림 + **연결이 끊겼을 때도 쓸 수 있게 하는 부분.**
 *
 * 예전에는 아무것도 안 담았다. 담는 순간 옛 화면이 뜨는 문제를 여기서 쫓게
 * 된다는 이유였는데, 그래서 비행기 모드에서는 어느 화면을 눌러도 "연결이
 * 끊겼습니다" 한 장뿐이었다. 사진도 매번 새로 받았다.
 *
 * 지금은 담되 **온라인일 때는 늘 서버가 먼저다** (network-first). 받아 온 게
 * 있으면 그걸 보여주고 조용히 담아 둔다. 그래서 옛 화면이 뜰 일은 없다 —
 * 서버에 닿지 못했을 때만 담아 둔 걸 꺼낸다.
 *
 * 딱 하나 예외가 **주소가 곧 내용인 것**들이다. `/_next/static/…` 은 파일
 * 이름에 해시가 박혀 있고 `/api/photo/…` 는 경로에 uuid 가 박혀 있다. 같은
 * 주소면 내용이 절대 안 바뀌므로 이쪽은 담아 둔 걸 먼저 쓴다 (cache-first).
 * 켤 때마다 같은 사진을 다시 받던 게 이것이다.
 *
 * 담아 둔 화면에는 **그 사람 옷장이 들어 있다.** 로그아웃하면 전부 비운다
 * (components/user-menu.tsx 가 `clear-cache` 를 보낸다).
 */

/** 통 이름을 바꾸면 예전 통은 activate 에서 통째로 지워진다 */
const VERSION = "v2";
const SHELL = `closet-shell-${VERSION}`;
/** 받아 본 화면(HTML). 끊겼을 때 마지막으로 본 모습을 대신 보여준다 */
const PAGES = `closet-pages-${VERSION}`;
/** /_next/static — 이름에 해시가 박혀 있어 같은 주소면 같은 내용 */
const ASSETS = `closet-assets-${VERSION}`;
/** 옷 사진. 경로에 uuid 가 박혀 있어 역시 안 바뀐다 */
const PHOTOS = `closet-photos-${VERSION}`;

/** 연결이 끊겼는데 담아 둔 화면도 없을 때 보여줄 한 장 */
const OFFLINE_URL = "/offline.html";

/**
 * 몇 장까지 들고 있을지. 넘으면 **오래된 것부터** 버린다
 * (Cache API 의 keys() 는 넣은 순서로 돌려준다).
 *
 * 화면은 한 장에 수십 KB, 사진은 장당 수백 KB다. 옷장이 큰 사람도 한 번에
 * 보는 건 몇 백 장이라 이 정도면 비행기 안에서 넘겨 볼 만하다.
 */
const MAX_PAGES = 60;
const MAX_PHOTOS = 400;

/* ── 알림 ───────────────────────────────────────────────── */

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    // 서버가 보낸 게 JSON 이 아니어도 알림은 떠야 한다
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || "CLOSET", {
      body: payload.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      // 같은 tag 끼리는 덮어쓴다. 하루치가 밀려서 여러 개 쌓이면 안 된다.
      tag: payload.tag || "closet",
      data: { url: payload.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    (async () => {
      // 이미 열려 있으면 새 창을 띄우지 않고 그 창을 쓴다
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});

/* ── 설치·정리 ──────────────────────────────────────────── */

// 새로 올린 워커가 다음 실행을 기다리지 않게 한다
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(SHELL);
        // reload: 사파리가 들고 있던 옛 사본이 아니라 서버에서 새로 받는다
        await cache.add(new Request(OFFLINE_URL, { cache: "reload" }));
      } catch {
        // 지금 못 받아도 설치는 끝내야 한다. 알림은 이 한 장과 상관없이 돌아간다.
      }
    })(),
  );
});

const MINE = new Set([SHELL, PAGES, ASSETS, PHOTOS]);

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // 예전 이름으로 남은 통은 지운다
      for (const key of await caches.keys()) {
        if (!MINE.has(key)) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

/** 로그아웃할 때 화면·사진을 비운다. 다음 사람 손에 남의 옷장이 남으면 안 된다 */
self.addEventListener("message", (event) => {
  if (event.data !== "clear-cache") return;
  event.waitUntil(
    (async () => {
      await caches.delete(PAGES);
      await caches.delete(PHOTOS);
    })(),
  );
});

/* ── 담아 두기 ──────────────────────────────────────────── */

/** 넣은 지 오래된 것부터 버려서 개수를 맞춘다 */
async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i += 1) await cache.delete(keys[i]);
}

/** 담아 둔 게 있으면 그걸 쓰고, 없을 때만 받아 온다 */
async function cacheFirst(request, name, max) {
  const cache = await caches.open(name);
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;

  const response = await fetch(request);
  // 206(부분)·오류는 담지 않는다. 다음에 꺼내 쓰면 깨진 걸 쓰게 된다
  if (response.ok && response.status === 200) {
    await cache.put(request, response.clone());
    if (max) await trim(cache, max);
  }
  return response;
}

/**
 * 늘 서버가 먼저. 받아 오면 담아 두고, 못 받아 오면 담아 둔 걸 꺼낸다.
 * 그것마저 없으면 "연결이 끊겼습니다" 한 장.
 */
async function pageFirst(request) {
  try {
    const response = await fetch(request);
    // 리다이렉트된 응답은 담지 않는다. 꺼내 쓸 때 화면 이동이 거부된다.
    // 로그인 화면으로 튕긴 것도 여기서 걸러진다.
    if (response.ok && response.status === 200 && !response.redirected) {
      const cache = await caches.open(PAGES);
      await cache.put(request, response.clone());
      await trim(cache, MAX_PAGES);
    }
    return response;
  } catch {
    const cached = await caches.open(PAGES).then((cache) => cache.match(request, { ignoreVary: true }));
    if (cached) return cached;
    const offline = await caches.open(SHELL).then((cache) => cache.match(OFFLINE_URL));
    // 저 한 장마저 없으면 평소처럼 브라우저 오류 화면이 뜬다
    return offline || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // 저장·로그인 같은 건 손대지 않는다 (서버 액션도 POST 다)
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  // 남의 집 요청은 지나가게 둔다 (Supabase 인증 등)
  if (url.origin !== self.location.origin) return;

  // 주소가 곧 내용인 것들 — 담아 둔 걸 먼저 쓴다
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, ASSETS));
    return;
  }
  // 내려받기(?download=1)는 그때그때 받는다. 담아 둘 이유가 없다
  if (url.pathname.startsWith("/api/photo/") && !url.searchParams.has("download")) {
    event.respondWith(cacheFirst(request, PHOTOS, MAX_PHOTOS));
    return;
  }

  // 화면 이동만 담는다. 백업·내보내기 같은 건 받는 족족 흘려보낸다
  if (request.mode === "navigate") {
    event.respondWith(pageFirst(request));
  }
});
