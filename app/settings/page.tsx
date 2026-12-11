import type { Metadata } from "next";

import { AiKeyForm } from "@/components/ai-key-form";
import { BackupPanel } from "@/components/backup-panel";
import { ExportPanel } from "@/components/export-panel";
import { ProfileForm } from "@/components/profile-form";
import { PushToggle } from "@/components/push-toggle";
import { BasePlaceForm } from "@/components/base-place-form";
import { listBackups } from "@/lib/backup-store";
import { seoulToday } from "@/lib/calendar";
import { getBasePlace, getClaudeKeyHint, getProfile, hasBasePlace } from "@/lib/data";
import { createClient, getUser } from "@/lib/supabase/server";
import { buildExport } from "@/lib/export-build";
import { toMarkdown } from "@/lib/export-data";
import { pushKeyProblem, pushPublicKey } from "@/lib/push";
import { hasAppSecret } from "@/lib/secret";
import { weatherStoreStatus } from "@/lib/weather-store";

export const metadata: Metadata = { title: "설정" };

export default async function SettingsPage() {
  const pushKey = pushPublicKey();
  // 키 모양이 틀렸으면 켜는 순간에야 알 수 없는 오류가 난다. 미리 말해 준다
  const keyProblem = pushKeyProblem();
  const [place, chosen, store, keyHint, exported, saved] = await Promise.all([
    getBasePlace(),
    hasBasePlace(),
    weatherStoreStatus(),
    getClaudeKeyHint(),
    buildExport().catch(() => null),
    savedBackups(),
  ]);
  const [profile, me] = await Promise.all([getProfile(), getUser()]);

  return (
    <div className="mx-auto max-w-3xl px-6 py-12 lg:px-10">
      <p className="eyebrow">Settings</p>
      <h1 className="display mt-2 text-5xl sm:text-6xl">기본 지역</h1>

      <p className="mt-6 max-w-xl text-muted">
        홈과 캘린더의 기온·강수량을 이 지역 기준으로 보여줍니다. 접속한 위치로 추측하지 않습니다 —
        날씨는 그날의 기록이라, 나중에 다른 곳에서 열어봐도 값이 흔들리면 안 되니까요.
      </p>
      <p className="mt-3 max-w-xl text-sm text-muted">
        여행처럼 하루만 다른 지역이었다면, 캘린더에서 그 날짜를 열어 따로 적어두면 됩니다.
      </p>

      {!chosen ? (
        <p className="mt-6 rounded-xl bg-mist px-5 py-4 text-sm">
          아직 정하지 않아 <span className="font-semibold">{place.name}</span> 기준으로 보고 있습니다.
        </p>
      ) : null}

      <BasePlaceForm current={place} />

      {/* 헤더 오른쪽 위 단추에 쓰는 것들 */}
      {profile && me ? (
        <section className="mt-16 border-t border-line pt-8">
          <h2 className="eyebrow mb-3">프로필</h2>
          <p className="mb-6 max-w-xl text-sm text-muted">
            오른쪽 위 단추에 보일 이름과 사진입니다. 둘 다 안 정해도 됩니다.
          </p>
          <ProfileForm
            userId={me.id}
            nickname={profile.nickname}
            avatarPath={profile.avatarPath}
            fallbackName={profile.name}
          />
        </section>
      ) : null}

      <section className="mt-16 border-t border-line pt-8">
        <h2 className="eyebrow mb-3">알림</h2>
        <p className="mb-6 max-w-xl text-sm text-muted">
          하루에 두 번, 기온과 함께 보냅니다.
          <span className="mt-2 block">
            <span className="font-semibold text-ink">저녁 6시</span> — &ldquo;내일은 뭐
            입을까요?&rdquo; 내일 기온.
          </span>
          <span className="mt-1 block">
            <span className="font-semibold text-ink">아침 7시 20분</span> — &ldquo;오늘은 뭐
            입을까요?&rdquo; 나서기 직전에 오늘 기온을 쥐여 주는 쪽입니다.
          </span>
          <span className="mt-2 block">
            누르면 <span className="font-medium text-ink">그날 캘린더</span>가 열립니다. 날씨와
            추천, 그날 기록이 한자리에 있어서 알림에서 이어서 할 일이 거기 다 있습니다.
          </span>
          <span className="mt-2 block">
            일교차가 크면 <span className="font-medium text-ink">&ldquo;겉옷 꼭&rdquo;</span> 같은
            한마디가 한 줄 더 붙습니다.
          </span>
          <span className="mt-2 block">
            알림 허락은 기기마다 따로입니다. 폰에서 켰다고 노트북에도 오지는 않습니다.
          </span>
        </p>

        {keyProblem ? (
          <p className="rounded-xl bg-mist px-5 py-4 text-sm text-muted">
            <span className="font-semibold text-ink">서버에 넣은 알림 키가 잘못됐습니다.</span>
            <span className="mt-1 block">{keyProblem}</span>
          </p>
        ) : pushKey ? (
          <PushToggle publicKey={pushKey} />
        ) : (
          <p className="rounded-xl bg-mist px-5 py-4 text-sm text-muted">
            서버에 알림 키(<code className="font-mono text-xs">VAPID_PUBLIC_KEY</code>,{" "}
            <code className="font-mono text-xs">VAPID_PRIVATE_KEY</code>)가 아직 없습니다.
            README의 <span className="font-medium text-ink">알림</span> 항목을 참고하세요.
          </p>
        )}
      </section>

      <section className="mt-16 border-t border-line pt-8">
        <h2 className="eyebrow mb-3">AI 코디 추천</h2>
        <p className="mb-6 max-w-xl text-sm text-muted">
          추천은 <span className="font-semibold text-ink">각자 자기 키</span>로 부릅니다. 요금도
          각자 내고, 한 사람이 많이 써도 다른 사람이 막히지 않습니다. 키는{" "}
          <a
            href="https://console.anthropic.com/settings/keys"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4 hover:text-ink"
          >
            console.anthropic.com
          </a>
          에서 만듭니다. 맡긴 키는 서버에서 잠가 보관하고 화면으로 다시 내보내지 않습니다.
        </p>

        {hasAppSecret() ? (
          <AiKeyForm hint={keyHint} />
        ) : (
          <p className="rounded-xl bg-mist px-5 py-4 text-sm text-muted">
            서버에 <code className="rounded bg-paper px-1.5 py-0.5">APP_SECRET</code> 이 없어 키를
            받을 수 없습니다. 키를 잠글 때 쓰는 값이라 없으면 평문으로 두게 되므로 아예 막아 뒀습니다.
          </p>
        )}
      </section>

      <section className="mt-16 border-t border-line pt-8">
        <h2 className="eyebrow mb-3">백업</h2>
        <p className="mb-6 max-w-xl text-sm text-muted">
          옷장을 통째로 묶어 ZIP 한 덩어리로 받습니다. 아래 내보내기와 달리{" "}
          <span className="font-semibold text-ink">사진까지, 전체 기간, id 까지</span> 들어 있어
          되돌릴 수 있는 형식입니다.
          <span className="mt-2 block">
            매일 새벽 서버가 하나씩 묶어 두고 30일치를 남깁니다. 다만 그건 같은 곳에 쌓이는
            것이라, 가끔은 내려받아 밖에 두는 게 안전합니다.
          </span>
          <span className="mt-2 block">
            <span className="font-semibold text-ink">API 키와 알림 구독은 안 담습니다.</span>
          </span>
        </p>
        <BackupPanel saved={saved} today={seoulToday()} />
      </section>

      <section className="mt-16 border-t border-line pt-8">
        <h2 className="eyebrow mb-3">데이터 내보내기</h2>
        <p className="mb-6 max-w-xl text-sm text-muted">
          옷장·코디·착용 기록을 한 덩어리로 꺼냅니다. 다른 AI 에게 그대로 붙여 넣고
          &ldquo;이 옷들로 뭘 사면 좋을까&rdquo; 같은 걸 물어보라고 만든 기능입니다.
          <span className="mt-2 block">
            <span className="font-semibold text-ink">API 키는 들어가지 않습니다.</span> 사진도
            안 담습니다 — 우리 저장소 경로라 다른 데서는 열리지 않습니다.
          </span>
        </p>

        {exported ? (
          <ExportPanel markdown={toMarkdown(exported)} />
        ) : (
          <p className="rounded-xl bg-mist px-5 py-4 text-sm text-muted">
            지금은 꺼낼 수 없습니다. 잠시 후 다시 들어와 주세요.
          </p>
        )}
      </section>

      {/* 기본 지역을 바꿔도 지난 날씨는 그대로여야 한다. 그게 되려면 저장이 돼야 하는데,
          안 돼도 화면은 멀쩡히 뜨므로 여기서 상태를 보여준다. */}
      <section className="mt-16 border-t border-line pt-8">
        <h2 className="eyebrow mb-3">날씨 기록</h2>
        {store.ok ? (
          <p className="text-sm text-muted">
            {store.days > 0 ? (
              <>
                <span className="font-semibold text-ink">{store.days}일치</span>를 저장해 뒀습니다.
                지나간 날과 기록을 남긴 날은 그때 지역으로 굳어 있어, 여기서 기본 지역을 바꿔도
                따라 바뀌지 않습니다.
              </>
            ) : (
              <>
                아직 저장된 날이 없습니다. 캘린더를 한 번 열면 보이는 날짜들이 저장됩니다.
              </>
            )}
          </p>
        ) : (
          <div className="rounded-xl bg-mist px-5 py-4 text-sm">
            <p className="font-semibold text-accent">날씨를 기록하지 못하고 있습니다.</p>
            <p className="mt-2 text-muted">
              그래서 날짜를 볼 때마다 <span className="font-semibold">지금</span> 기본 지역으로 다시
              받습니다. 지역을 바꾸면 지난 날씨까지 따라 바뀌는 건 이 때문입니다.
              <code className="mx-1 rounded bg-paper px-1.5 py-0.5">supabase/schema.sql</code>을 다시
              실행해 주세요 (여러 번 돌려도 안전합니다).
            </p>
            <p className="mt-2 break-all text-xs text-muted">{store.detail}</p>
          </div>
        )}
      </section>
    </div>
  );
}

/** 서버에 쌓인 백업 목록. 버킷이 아직 없거나 로그인 전이면 빈 목록이다 */
async function savedBackups() {
  const user = await getUser();
  if (!user) return [];
  const supabase = await createClient();
  return listBackups(supabase, user.id).catch(() => []);
}
