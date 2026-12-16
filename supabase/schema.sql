-- ---------------------------------------------------------------
-- Closet 앱 스키마
-- Supabase 대시보드 > SQL Editor 에 통째로 붙여넣고 실행하세요.
-- 여러 번 실행해도 안전합니다.
-- ---------------------------------------------------------------

-- 1. 카테고리 enum -----------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'item_category') then
    create type item_category as enum ('hat', 'outer', 'top', 'bottom', 'shoes', 'acc');
  end if;
end $$;

-- 2. 옷 ----------------------------------------------------------
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  brand text,
  category item_category not null,
  color_name text not null,
  color_hex text not null default '#111111',
  size_label text,
  photo_path text,
  measurements jsonb not null default '{}'::jsonb,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists items_user_created_idx on public.items (user_id, created_at desc);
create index if not exists items_user_category_idx on public.items (user_id, category);

-- 3. 코디 --------------------------------------------------------
create table if not exists public.outfits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  memo text,
  -- 착장 사진. 옷 사진과 같은 clothes 버킷의 <user_id>/<uuid>.jpg
  photo_path text,
  created_at timestamptz not null default now()
);

-- 이미 outfits 테이블이 있는 프로젝트를 위한 추가 (없으면 아무 일도 하지 않음)
alter table public.outfits add column if not exists photo_path text;

create index if not exists outfits_user_created_idx on public.outfits (user_id, created_at desc);

-- 4. 코디 구성 (슬롯당 옷 하나) ------------------------------------
create table if not exists public.outfit_items (
  id uuid primary key default gen_random_uuid(),
  outfit_id uuid not null references public.outfits (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete cascade,
  slot item_category not null,
  unique (outfit_id, slot)
);

create index if not exists outfit_items_outfit_idx on public.outfit_items (outfit_id);
create index if not exists outfit_items_item_idx on public.outfit_items (item_id);

-- 5. RLS: 내 데이터만 보이고 내 데이터만 고칠 수 있다 ----------------
alter table public.items enable row level security;
alter table public.outfits enable row level security;
alter table public.outfit_items enable row level security;

drop policy if exists "items are private" on public.items;
create policy "items are private" on public.items
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "outfits are private" on public.outfits;
create policy "outfits are private" on public.outfits
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- outfit_items는 부모 outfit의 소유자만 다룰 수 있다
drop policy if exists "outfit items follow outfit owner" on public.outfit_items;
create policy "outfit items follow outfit owner" on public.outfit_items
  for all to authenticated
  using (
    exists (
      select 1 from public.outfits o
      where o.id = outfit_items.outfit_id and o.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.outfits o
      where o.id = outfit_items.outfit_id and o.user_id = auth.uid()
    )
    and exists (
      select 1 from public.items i
      where i.id = outfit_items.item_id and i.user_id = auth.uid()
    )
  );

-- 5-1. 착장 기록 (하루에 한 줄) --------------------------------------
create table if not exists public.wear_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  worn_on date not null,
  -- 저장한 코디에서 가져왔으면 그 코디를 가리킨다.
  -- 코디를 나중에 지워도 그날 입은 옷 기록은 남아야 하므로 set null.
  outfit_id uuid references public.outfits (id) on delete set null,
  memo text,
  created_at timestamptz not null default now(),
  unique (user_id, worn_on)
);

create index if not exists wear_logs_user_date_idx on public.wear_logs (user_id, worn_on desc);

-- 그날 입은 옷. 코디를 골랐어도 구성 옷을 그대로 복사해 둔다
-- (나중에 코디를 고쳐도 지난 기록은 그대로 남게)
create table if not exists public.wear_log_items (
  id uuid primary key default gen_random_uuid(),
  wear_log_id uuid not null references public.wear_logs (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete cascade,
  unique (wear_log_id, item_id)
);

create index if not exists wear_log_items_log_idx on public.wear_log_items (wear_log_id);

alter table public.wear_logs enable row level security;
alter table public.wear_log_items enable row level security;

drop policy if exists "wear logs are private" on public.wear_logs;
create policy "wear logs are private" on public.wear_logs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "wear log items follow log owner" on public.wear_log_items;
create policy "wear log items follow log owner" on public.wear_log_items
  for all to authenticated
  using (
    exists (
      select 1 from public.wear_logs w
      where w.id = wear_log_items.wear_log_id and w.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.wear_logs w
      where w.id = wear_log_items.wear_log_id and w.user_id = auth.uid()
    )
    and exists (
      select 1 from public.items i
      where i.id = wear_log_items.item_id and i.user_id = auth.uid()
    )
  );

-- 5-2. 사용자 설정: 기본 지역 ----------------------------------------
-- 날씨는 "그날의 기록"이라 접속 위치로 추정하면 안 된다. 사용자가 정해 둔다.
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  place_name text not null,
  place_lat double precision not null,
  place_lon double precision not null,
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

drop policy if exists "settings are private" on public.user_settings;
create policy "settings are private" on public.user_settings
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 그날 어디 있었는지 (여행 등). 비어 있으면 기본 지역으로 본다.
alter table public.wear_logs add column if not exists place_name text;
alter table public.wear_logs add column if not exists place_lat double precision;
alter table public.wear_logs add column if not exists place_lon double precision;

-- 5-3. 날짜별 날씨 기록 ----------------------------------------------
-- 지역을 따로 정해 둔 날(여행 등)의 날씨를 받아서 여기 넣어둔다.
-- 지역을 정하지 않은 날은 기본 지역으로 그때그때 불러오므로 저장하지 않는다.
-- 저장해 두면 예보 API가 주는 기간(과거 92일)이 지나도 기록이 남는다.
create table if not exists public.daily_weather (
  user_id uuid not null references auth.users (id) on delete cascade,
  on_date date not null,
  -- 어느 지역 기준으로 받은 값인지. 그 날짜 지역을 바꾸면 값이 달라지므로 다시 받는다.
  -- fetched_at 은 아직 지나지 않은 날의 예보가 낡았는지 판단하는 데 쓴다.
  place_name text not null,
  place_lat double precision not null,
  place_lon double precision not null,
  code smallint,
  temp_high double precision,
  temp_low double precision,
  rain_amount double precision,
  fetched_at timestamptz not null default now(),
  primary key (user_id, on_date)
);

alter table public.daily_weather enable row level security;

drop policy if exists "daily weather is private" on public.daily_weather;
create policy "daily weather is private" on public.daily_weather
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5-4-1. 옷 사진 여러 장 ---------------------------------------------
-- photo_path 는 대표 사진으로 계속 쓰고(목록·카드에서 이것만 본다),
-- 전체 목록을 photo_paths 에 같이 담는다. 첫 장이 곧 대표 사진이다.
alter table public.items add column if not exists photo_paths text[] not null default '{}';

-- 5-4. 옷 세분류 ----------------------------------------------------
-- 상의 안의 "반팔 티셔츠", 신발 안의 "운동화" 처럼. 고르지 않아도 된다.
-- 목록이 길고 앞으로 늘어날 값이라 DB는 글자만 받고, 검사는 lib/categories.ts 에서 한다.
alter table public.items add column if not exists subcategory text;

-- 5-5. 한 줄 평가 ---------------------------------------------------
-- 그날 체감: 추웠다 / 약간 추웠다 / 적당 / 약간 더웠다 / 더웠다 (19번에서 늘렸다)
alter table public.wear_logs
  add column if not exists felt text check (felt in ('cold', 'cool', 'ok', 'warm', 'hot'));

-- 코디 만족도: 별로다 / 적당 / 맘에 들었다
alter table public.outfits
  add column if not exists rating text check (rating in ('bad', 'ok', 'good'));

-- 6. 사진 Storage 버킷 --------------------------------------------
-- private 버킷: 공개 URL로는 못 읽는다.
-- 읽기는 앱의 /api/photo 라우트가 로그인 세션으로 대신 받아온다.
insert into storage.buckets (id, name, public)
values ('clothes', 'clothes', false)
on conflict (id) do update set public = false;

-- 사진은 <user_id>/<uuid>.jpg 경로로 올린다. 폴더명이 본인 uid여야 한다.
drop policy if exists "clothes photos are readable" on storage.objects;
create policy "clothes photos are readable" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'clothes'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "clothes photos are writable by owner" on storage.objects;
create policy "clothes photos are writable by owner" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'clothes'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "clothes photos are updatable by owner" on storage.objects;
create policy "clothes photos are updatable by owner" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'clothes'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "clothes photos are deletable by owner" on storage.objects;
create policy "clothes photos are deletable by owner" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'clothes'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 7. 회원별 Anthropic API 키 ---------------------------------------
-- AI 코디 추천을 각자 자기 키로 쓰게 한다 (요금도 각자 낸다).
-- 값은 서버의 APP_SECRET 으로 잠가서 넣는다. DB만 새어도 키가 그대로 털리면 안 된다.
-- hint 는 "sk-ant-…ab12" 처럼 꼬리만 남긴 표시용이라 잠그지 않는다.
alter table public.user_settings add column if not exists anthropic_key_cipher text;
alter table public.user_settings add column if not exists anthropic_key_hint text;

-- 지역을 안 정하고 키만 넣는 사람도 있다. 그때 한 줄이 만들어질 수 있어야 한다.
alter table public.user_settings alter column place_name drop not null;
alter table public.user_settings alter column place_lat drop not null;
alter table public.user_settings alter column place_lon drop not null;

-- 8. 옷 사이즈감 ----------------------------------------------------
-- 입어보니 품이 어땠는지. 작다 → 레귤러 → 오버핏 → 크다 순으로 넉넉해진다.
-- 가운데 둘은 입을 만한 것이고 양끝은 안 맞는 것이다.
alter table public.items
  add column if not exists fit text check (fit in ('small', 'regular', 'over', 'big'));

-- 9. 보관함 --------------------------------------------------------
-- 이제 안 입지만 버리기는 아까운 옷. 지우는 대신 여기로 보낸다.
-- 옷장·코디·AI 추천에서는 빠지고, 실측 비교에서는 그대로 보인다
-- ("그 브랜드 M 은 작았지" 를 다음 구매 때 참고하는 게 목적이다).
-- 지난 착용 기록은 건드리지 않는다. 기록은 기록이다.
alter table public.items add column if not exists archived_at timestamptz;

-- 10. 부위별 사이즈감 -----------------------------------------------
-- 전체 사이즈감(fit)이 "크다" 라고만 하면 어깨가 큰 건지 기장이 긴 건지 모른다.
-- 실측 항목 key 를 그대로 써서 { "shoulder": "big", "length": "long" } 처럼 담는다.
-- 값 검사는 lib/feedback.ts 에서 한다 (항목이 앞으로 늘어날 값이라 DB는 글자만 받는다).
alter table public.items add column if not exists fit_notes jsonb not null default '{}'::jsonb;

-- 11. 비교 기록 -----------------------------------------------------
-- "뭐랑 뭐 견줬더라" 를 일주일치만 남긴다. 살지 말지 며칠 고민하는 동안 다시
-- 열어볼 수 있으면 충분하고, 그 뒤로는 쌓아둘 이유가 없다 (저장할 때 치운다).
--
-- 견준 쪽은 등록된 옷일 수도 있고, 아직 안 산 옷일 수도 있다. 후자는 옷장에
-- 없으므로 판매 페이지에서 옮겨 적은 이름·분류·실측을 여기 그대로 담는다.
create table if not exists public.compare_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- 기준(왼쪽) 옷. 옷을 지우면 그 옷을 견준 기록도 같이 지운다
  base_item_id uuid not null references public.items (id) on delete cascade,
  -- 견준 쪽이 등록된 옷이면 여기, 새로 살 옷이면 아래 세 칸을 쓴다
  other_item_id uuid references public.items (id) on delete cascade,
  other_name text,
  other_category item_category,
  other_measurements jsonb not null default '{}'::jsonb,
  -- 같은 비교를 또 하면 줄을 늘리지 않고 시각만 새로 쓴다 (lib/compare.ts 가 만든다)
  signature text not null,
  created_at timestamptz not null default now(),
  unique (user_id, signature)
);

create index if not exists compare_logs_user_created_idx
  on public.compare_logs (user_id, created_at desc);

alter table public.compare_logs enable row level security;

drop policy if exists "compare logs are private" on public.compare_logs;
create policy "compare logs are private" on public.compare_logs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 12. 알림 구독 -----------------------------------------------------
-- 저녁 6시에 "내일은 뭐 입을까요?" 를 보내려면 누구에게 보낼지 알아야 한다.
-- 브라우저가 주는 구독 정보를 그대로 담는다 (endpoint + 키 두 개).
--
-- 구독은 **기기마다** 하나다. 같은 사람이 폰과 노트북에서 각각 켜면 두 줄이 된다.
-- endpoint 가 그 기기의 주소라서 그걸 키로 쓴다.
--
-- 보내는 쪽(app/api/push/daily)은 로그인한 사람이 없다. 정해진 시각에 서버 혼자
-- 도는 일이라 service_role 키로 읽는다 (RLS 를 지나간다).
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push subscriptions are private" on public.push_subscriptions;
create policy "push subscriptions are private" on public.push_subscriptions
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 13. 코디 폴더 ----------------------------------------------------
-- "출근룩", "결혼식룩" 처럼 사람이 직접 만든다.
-- 코디를 저장할 때 **이름은 선택**이고 폴더만 정하면 된다 — 매번 이름을 짓게 하면
-- 이름 짓기 싫어서 저장을 안 하게 된다. 이름이 없으면 들어간 옷으로 부른다
-- (lib/outfit-title.ts).
create table if not exists public.outfit_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  -- 기본 폴더. 사람마다 하나뿐이고 지울 수 없다. 갈 곳 없는 코디가 여기로 온다.
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create index if not exists outfit_folders_user_idx on public.outfit_folders (user_id, created_at);

-- 기본 폴더는 사람마다 하나만 (부분 유니크 인덱스)
create unique index if not exists outfit_folders_one_default_idx
  on public.outfit_folders (user_id) where is_default;

alter table public.outfit_folders enable row level security;

drop policy if exists "outfit folders are private" on public.outfit_folders;
create policy "outfit folders are private" on public.outfit_folders
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 폴더를 지워도 코디는 남는다. 앱이 기본 폴더로 옮겨 준다 (app/actions/outfits.ts).
alter table public.outfits
  add column if not exists folder_id uuid references public.outfit_folders (id) on delete set null;

create index if not exists outfits_folder_idx on public.outfits (folder_id);

-- 이름을 선택으로. 기존 check 는 NULL 을 막지 않는다 (NULL 비교는 NULL 이라 통과).
alter table public.outfits alter column name drop not null;

-- 14. 코디 사진 여러 장 ----------------------------------------------
-- 옷(items.photo_paths)과 같은 규칙이다. photo_path 는 대표 사진으로 계속 쓰고
-- (목록 카드에서 이것만 본다), 전체 목록을 photo_paths 에 담는다. 첫 장이 곧 대표다.
alter table public.outfits add column if not exists photo_paths text[] not null default '{}';

-- 15. 비슷한 날 찾기 -------------------------------------------------
-- 캘린더에서 날짜를 누르면 "그때랑 비슷한 날엔 이렇게 입었다" 를 보여준다.
--
-- **왜 DB 함수인가.** 이걸 앱에서 하려면 저장해 둔 날씨를 전부 받아 와야 한다.
-- 기온 차로 줄 세우는 건 SQL 이 훨씬 잘하고, 그러면 여덟 줄만 건너오면 된다.
-- 입은 옷 id 까지 같이 실어 보내므로 **왕복이 한 번이면 끝난다** (옷 자체는 캘린더가
-- 이미 들고 있어서 id 만 있으면 화면에 그린다).
--
-- 그날 몸으로 느낀 것(felt)도 같이 보낸다. "이렇게 입고 딱 맞았다" 는 날이 "입었는데
-- 추웠다" 는 날보다 권할 만하다.
--
-- 날씨 종류(맑음·비·눈)로 한 번 더 고르는 건 앱에서 한다 (lib/similar-day.ts).
-- 코드 → 종류 표가 앱에 이미 있는데 SQL 에 또 적으면 언젠가 서로 어긋난다.
-- 돌려주는 칸이 바뀌면 create or replace 로는 못 바꾼다. 먼저 지우고 새로 만든다.
drop function if exists public.similar_days(date, double precision, double precision, integer);

-- 매개변수에 p_ 를 붙인 이유: 아래 returns table 의 이름(on_date …)과 겹치면
-- 본문에서 어느 쪽인지 애매해진다. 겹칠 일 자체를 없앤다.
create or replace function public.similar_days(
  p_date date,
  p_high double precision,
  p_low double precision,
  p_want integer default 8
)
returns table (
  on_date date,
  code smallint,
  temp_high double precision,
  temp_low double precision,
  item_ids uuid[],
  felt text
)
language sql
stable
-- security invoker (기본값) 라서 daily_weather·wear_logs 의 RLS 가 그대로 걸린다.
-- user_id 조건을 또 적는 건 인덱스(primary key) 를 타게 하려는 것이다.
as $$
  select w.on_date, w.code, w.temp_high, w.temp_low, worn.item_ids, worn.felt
  from public.daily_weather w
  cross join lateral (
    -- 하루에 한 줄이라 (wear_logs 의 unique(user_id, worn_on)) min 은 그 줄의 값이다
    select array_agg(i.item_id) as item_ids, min(l.felt) as felt
    from public.wear_logs l
    join public.wear_log_items i on i.wear_log_id = l.id
    where l.user_id = w.user_id and l.worn_on = w.on_date
  ) worn
  where w.user_id = auth.uid()
    and w.on_date <> p_date
    and w.temp_high is not null
    and w.temp_low is not null
    -- 옷을 안 적고 지역만 남긴 날은 추천할 게 없다
    and worn.item_ids is not null
  -- 기온 차로 줄 세우기. 인덱스로는 못 하지만 훑는 줄이 그 사람이 날씨를 저장해 둔
  -- 날 수(개인 앱이라 수백 줄)뿐이고, 안쪽 조인 둘은 다 인덱스를 탄다
  -- (wear_logs 의 unique(user_id, worn_on), wear_log_items 의 log 인덱스).
  order by abs(w.temp_high - p_high) + abs(w.temp_low - p_low)
  limit greatest(p_want, 1);
$$;

-- 16. 코디 레이어드 (분류당 여러 벌) ----------------------------------
-- 사람은 겹쳐 입는다. 티셔츠 위에 셔츠, 가디건 위에 코트.
-- 그런데 outfit_items 는 unique (outfit_id, slot) 이라 분류당 한 벌만 들어갔다.
-- 그 제약을 풀고, 대신 **같은 옷을 두 번** 넣는 것만 막는다 (한 벌을 두 번 입을 수는 없다).
alter table public.outfit_items
  drop constraint if exists outfit_items_outfit_id_slot_key;

-- 같은 분류 안에서 안에서 겉으로 가는 순서. 작을수록 안쪽(먼저 입는 것)이다.
-- 분류끼리의 순서는 앱이 정한다 (lib/categories.ts 의 SLOT_ORDER).
alter table public.outfit_items
  add column if not exists layer smallint not null default 0;

create unique index if not exists outfit_items_outfit_item_idx
  on public.outfit_items (outfit_id, item_id);

-- 17. 아침·낮·밤 기온 ------------------------------------------------
-- 최고·최저로 옷을 고르면 틀린다. 최저는 새벽 5~6시 값이라 겪지도 않는 시간이고
-- 최고는 오후 2~3시다. 정작 집을 나서는 아침 기온이 그 사이에 숨어 있다.
--
-- 그래서 **밖에 있는 시간**으로 끊어 따로 적어 둔다 (lib/day-parts.ts).
--   morning 07~09시 중 가장 낮은 값 (나갈 때)
--   day     12~15시 중 가장 높은 값
--   night   18~22시 중 가장 낮은 값 (돌아올 때)
-- 기온이 아니라 **체감**이다. 아침 바람이 불면 14° 가 체감 10° 다.
--
-- 이 칸을 더하기 전에 적어 둔 날은 null 로 남는다. 화면은 그때 최고·최저로
-- 돌아가므로 지난 기록을 건드릴 필요가 없다.
alter table public.daily_weather
  add column if not exists temp_morning double precision,
  add column if not exists temp_day double precision,
  add column if not exists temp_night double precision;

-- 18. 장바구니 ---------------------------------------------------------
-- 사려고 봐 둔 옷. 옷장(items)과 일부러 따로 둔다 — 아직 **안 산** 것이라
-- 코디에도, 캘린더에도, 추천에도 끼면 안 된다.
--
-- 핵심은 **링크**다. 나중에 다시 찾으려고 열어 두는 탭을 대신한다.
create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- 상품 페이지 주소. http/https 만 화면에서 링크로 건다 (lib/safe-url.ts)
  url text,
  brand text,
  -- 옷장과 같은 분류를 쓴다. 안 정해도 된다 (보고만 둔 것일 수 있다)
  category item_category,
  -- 원 단위 정수. 옷값에 소수점을 쓸 일이 없다
  price integer check (price is null or price >= 0),
  memo text,
  photo_path text,
  -- 상품 페이지에 적힌 실측. 옷장의 것과 같은 모양이라 /compare 가 그대로 읽는다
  measurements jsonb not null default '{}'::jsonb,
  -- 샀으면 그때 시각. 지우지 않고 아래로 내린다 (또 사지 않으려고)
  bought_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists cart_items_user_idx
  on public.cart_items (user_id, bought_at nulls first, created_at desc);

alter table public.cart_items enable row level security;

drop policy if exists "cart items are private" on public.cart_items;
create policy "cart items are private" on public.cart_items
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 19. 체감을 다섯 칸으로 ------------------------------------------------
-- 셋(추움·적당·더움)뿐이라 "조금 쌀쌀했지만 입을 만했다" 를 적을 데가 없었다.
-- 그러면 추웠다고 적거나 아예 안 적게 되는데, 둘 다 나중에 쓸모가 없다 —
-- 앞은 실제보다 세게 읽히고, 뒤는 기록이 안 남는다.
--
-- 위 11번의 add column 은 이미 칸이 있으면 아무것도 안 하므로, 예전에 만든
-- 테이블은 여기서 제약만 다시 건다. 먼저 지우고 새로 걸어서 여러 번 돌려도 된다.
alter table public.wear_logs
  drop constraint if exists wear_logs_felt_check;

alter table public.wear_logs
  add constraint wear_logs_felt_check
  check (felt is null or felt in ('cold', 'cool', 'ok', 'warm', 'hot'));

-- 20. 백업 Storage 버킷 ------------------------------------------------
-- 밤마다 서버가 옷장을 통째로 묶어 여기에 둔다 (app/api/backup/daily).
-- 사람이 아무것도 안 해도 쌓이고, 30일치만 남긴다.
--
-- **사진 버킷(clothes)과 따로 둔다.** 같은 데 두면 사진을 지우는 코드가
-- 백업까지 건드릴 수 있고, 사진을 내주는 /api/photo 가 백업도 내주게 된다.
--
-- 넣는 건 service_role 이 한다 (로그인한 사람이 없는 시각에 도는 일이라
-- RLS 를 지나간다). 사람은 **자기 것을 읽고 지울 수만** 있다.
insert into storage.buckets (id, name, public)
values ('backups', 'backups', false)
on conflict (id) do update set public = false;

-- 경로는 <user_id>/<YYYY-MM-DD>.zip 이다. 폴더명이 본인 uid 여야 한다.
drop policy if exists "backups are readable by owner" on storage.objects;
create policy "backups are readable by owner" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'backups'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "backups are deletable by owner" on storage.objects;
create policy "backups are deletable by owner" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'backups'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 21. 잘 어울리는 옷 ---------------------------------------------------
-- "이 셔츠엔 저 바지" 를 옷끼리 이어 둔다.
--
-- **한 줄이 양쪽을 다 뜻한다.** A 에서 B 를 이으면 B 에서도 A 가 보여야 하는데,
-- 줄을 두 개 넣으면 한쪽만 지워지는 날이 온다. 그래서 늘 **작은 id 를 왼쪽에**
-- 두고 한 줄만 넣는다 (check 가 그걸 지킨다). 찾을 때는 양쪽 칸을 다 본다.
--
-- 짝이지 방향이 아니다 — 누가 먼저인지는 뜻이 없다.
create table if not exists public.item_links (
  user_id uuid not null references auth.users (id) on delete cascade,
  item_a uuid not null references public.items (id) on delete cascade,
  item_b uuid not null references public.items (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, item_a, item_b),
  -- 같은 옷끼리는 못 잇고, (a,b) 와 (b,a) 가 다른 줄이 될 수 없다
  constraint item_links_ordered check (item_a < item_b)
);

-- 오른쪽 칸으로 찾는 경우를 위한 인덱스 (왼쪽은 기본키가 받는다)
create index if not exists item_links_b_idx on public.item_links (user_id, item_b);

alter table public.item_links enable row level security;

drop policy if exists "item links are private" on public.item_links;
create policy "item links are private" on public.item_links
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 22. 프로필 (닉네임·사진) --------------------------------------------
-- 헤더 오른쪽 위 단추에 쓴다. 눌러서 설정·로그아웃을 연다.
--
-- 이메일/비밀번호로 로그인하므로 이름도 사진도 받아 둔 게 없다.
-- 안 정했으면 이메일 앞부분(@ 앞)을 이름 대신 쓰고, 사진 대신 첫 글자를 그린다.
alter table public.user_settings
  add column if not exists nickname text check (nickname is null or char_length(nickname) between 1 and 20),
  -- 옷 사진과 같은 버킷·같은 규칙 (<user_id>/<uuid>.jpg)
  add column if not exists avatar_path text;

-- 23. 안 어울리는 옷 ----------------------------------------------------
-- 21번에서 이어 둔 줄에 **무슨 사이인지**를 적는다.
--
-- 표를 따로 만들지 않았다. 한 짝은 둘 중 하나지 둘 다일 수 없는데, 표가 둘이면
-- 같은 짝이 양쪽에 들어가는 날이 온다. 칸 하나를 더하면 기본키가 그걸 막는다.
--
-- 'match' = 잘 어울린다, 'clash' = 안 어울린다.
-- 예전에 이어 둔 줄은 전부 'match' 가 된다 (default).
alter table public.item_links
  add column if not exists kind text not null default 'match'
    check (kind in ('match', 'clash'));
