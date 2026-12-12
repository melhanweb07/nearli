create extension if not exists pgcrypto;

create type public.app_role as enum ('customer', 'business_owner', 'admin');
create type public.location_kind as enum ('country', 'state', 'district', 'city', 'locality');
create type public.subscription_plan_kind as enum ('normal', 'premium', 'elite');
create type public.request_status_kind as enum (
  'submitted', 'under_review', 'contacted', 'payment_pending',
  'payment_received', 'approved', 'published', 'changes_requested', 'rejected', 'cancelled'
);
create type public.approval_status_kind as enum ('pending', 'approved', 'rejected', 'changes_requested');
create type public.payment_status_kind as enum (
  'not_contacted', 'contacted', 'payment_pending', 'received',
  'rejected_unverified', 'refunded', 'cancelled', 'complimentary'
);
create type public.subscription_status_kind as enum (
  'pending_approval', 'pending_payment', 'active', 'expired', 'suspended', 'cancelled'
);
create type public.analytics_event_kind as enum (
  'impression', 'view', 'share', 'website_click', 'phone_click', 'whatsapp_click'
);
create type public.report_status_kind as enum ('open', 'reviewing', 'dismissed', 'actioned');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null,
  phone text,
  role public.app_role not null default 'customer',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  icon text,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  location_type public.location_kind not null,
  parent_id uuid references public.locations(id) on delete restrict,
  country_code char(2),
  latitude double precision,
  longitude double precision,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint locations_no_self_parent check (parent_id is null or parent_id <> id)
);
create index locations_parent_type_idx on public.locations(parent_id, location_type) where is_active;
create unique index locations_parent_name_idx on public.locations(parent_id, lower(name));

create or replace function public.validate_location_parent()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare expected_parent public.location_kind;
begin
  expected_parent := case new.location_type
    when 'state' then 'country'::public.location_kind
    when 'district' then 'state'::public.location_kind
    when 'city' then 'district'::public.location_kind
    when 'locality' then 'city'::public.location_kind
    else null
  end;
  if new.location_type = 'country' and new.parent_id is not null then
    raise exception 'A country cannot have a parent location';
  end if;
  if expected_parent is not null and not exists (
    select 1 from public.locations p where p.id = new.parent_id and p.location_type = expected_parent
  ) then
    raise exception 'Invalid parent level for location type %', new.location_type;
  end if;
  return new;
end;
$$;
create trigger locations_parent_valid before insert or update of parent_id, location_type on public.locations
  for each row execute function public.validate_location_parent();

create table public.business_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  business_name text not null,
  category_id uuid not null references public.categories(id) on delete restrict,
  description text not null default '',
  phone text,
  whatsapp_number text,
  email text,
  website_url text,
  logo_url text,
  country_id uuid references public.locations(id) on delete restrict,
  state_id uuid references public.locations(id) on delete restrict,
  district_id uuid references public.locations(id) on delete restrict,
  city_id uuid references public.locations(id) on delete restrict,
  locality_id uuid references public.locations(id) on delete restrict,
  full_address text not null default '',
  latitude double precision,
  longitude double precision,
  is_suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index business_profiles_owner_idx on public.business_profiles(owner_id);
create index business_profiles_category_idx on public.business_profiles(category_id);
create index business_profiles_location_idx on public.business_profiles(locality_id, city_id, district_id, state_id, country_id);
create index business_profiles_name_search_idx on public.business_profiles using gin (to_tsvector('simple', business_name));

create or replace function public.validate_business_location()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.country_id is not null and not exists (select 1 from public.locations where id = new.country_id and location_type = 'country') then
    raise exception 'country_id must reference a country';
  end if;
  if new.state_id is not null and not exists (select 1 from public.locations where id = new.state_id and location_type = 'state' and parent_id = new.country_id) then
    raise exception 'state_id must belong to the selected country';
  end if;
  if new.district_id is not null and not exists (select 1 from public.locations where id = new.district_id and location_type = 'district' and parent_id = new.state_id) then
    raise exception 'district_id must belong to the selected state';
  end if;
  if new.city_id is not null and not exists (select 1 from public.locations where id = new.city_id and location_type = 'city' and parent_id = new.district_id) then
    raise exception 'city_id must belong to the selected district';
  end if;
  if new.locality_id is not null and not exists (select 1 from public.locations where id = new.locality_id and location_type = 'locality' and parent_id = new.city_id) then
    raise exception 'locality_id must belong to the selected city';
  end if;
  return new;
end;
$$;
create trigger business_location_valid before insert or update of country_id, state_id, district_id, city_id, locality_id
  on public.business_profiles for each row execute function public.validate_business_location();

create table public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  name public.subscription_plan_kind not null unique,
  monthly_price numeric(10,2) not null check (monthly_price >= 0),
  currency char(3) not null default 'INR',
  duration_days smallint not null default 30 check (duration_days between 1 and 366),
  benefits jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.marketing_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  business_id uuid not null references public.business_profiles(id) on delete restrict,
  marketing_title text not null check (length(btrim(marketing_title)) between 3 and 100),
  description text not null check (length(btrim(description)) between 10 and 3000),
  image_url text not null,
  requested_plan public.subscription_plan_kind not null,
  target_location_id uuid references public.locations(id) on delete restrict,
  status public.request_status_kind not null default 'submitted',
  approval_status public.approval_status_kind not null default 'pending',
  payment_status public.payment_status_kind not null default 'not_contacted',
  admin_notes text,
  rejection_reason text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index marketing_requests_owner_idx on public.marketing_requests(owner_id, submitted_at desc);
create index marketing_requests_status_idx on public.marketing_requests(status, submitted_at);
create index marketing_requests_business_idx on public.marketing_requests(business_id);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles(id) on delete restrict,
  plan_id uuid not null references public.subscription_plans(id) on delete restrict,
  status public.subscription_status_kind not null default 'pending_payment',
  payment_status public.payment_status_kind not null default 'payment_pending',
  is_complimentary boolean not null default false,
  complimentary_reason text,
  start_date date,
  expiry_date date,
  activated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint complimentary_reason_required check (not is_complimentary or length(btrim(coalesce(complimentary_reason, ''))) >= 5),
  constraint subscription_dates_valid check (start_date is null or expiry_date is null or expiry_date > start_date)
);
create index subscriptions_business_idx on public.subscriptions(business_id, status);
create index subscriptions_expiry_idx on public.subscriptions(expiry_date) where status = 'active';

create table public.marketing_posts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles(id) on delete restrict,
  request_id uuid references public.marketing_requests(id) on delete set null,
  subscription_id uuid references public.subscriptions(id) on delete restrict,
  slug text not null unique,
  title text not null check (length(btrim(title)) between 3 and 100),
  description text not null,
  image_url text not null,
  subscription_plan public.subscription_plan_kind not null,
  target_location_id uuid references public.locations(id) on delete restrict,
  publication_status text not null default 'draft' check (publication_status in ('draft', 'published', 'unpublished', 'expired')),
  approval_status public.approval_status_kind not null default 'pending',
  is_featured boolean not null default false,
  published_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint post_expiry_after_publish check (expires_at is null or published_at is null or expires_at > published_at)
);
create index marketing_posts_feed_idx on public.marketing_posts(publication_status, subscription_plan, published_at desc);
create index marketing_posts_business_idx on public.marketing_posts(business_id, published_at desc);
create index marketing_posts_category_location_idx on public.marketing_posts(target_location_id, subscription_plan);
create index marketing_posts_expiry_idx on public.marketing_posts(expires_at) where publication_status = 'published';
create index marketing_posts_search_idx on public.marketing_posts using gin (to_tsvector('simple', title || ' ' || description));

create table public.manual_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles(id) on delete restrict,
  subscription_id uuid references public.subscriptions(id) on delete set null,
  request_id uuid references public.marketing_requests(id) on delete set null,
  amount numeric(10,2) not null check (amount >= 0),
  currency char(3) not null default 'INR',
  payment_method text not null check (payment_method in ('upi', 'cash', 'bank_transfer', 'other')),
  transaction_reference text,
  payment_status public.payment_status_kind not null,
  is_complimentary boolean not null default false,
  complimentary_reason text,
  received_at timestamptz,
  confirmed_by uuid references public.profiles(id) on delete set null,
  admin_notes text,
  created_at timestamptz not null default now(),
  constraint manual_payment_complimentary_reason check (not is_complimentary or length(btrim(coalesce(complimentary_reason, ''))) >= 5)
);
create index manual_payments_business_idx on public.manual_payments(business_id, created_at desc);
create index manual_payments_request_idx on public.manual_payments(request_id);
create index manual_payments_status_idx on public.manual_payments(payment_status, received_at desc);

create table public.post_likes (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.marketing_posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint post_likes_post_user_unique unique(post_id, user_id)
);
create index post_likes_user_idx on public.post_likes(user_id, created_at desc);

create table public.post_analytics (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.marketing_posts(id) on delete cascade,
  event_type public.analytics_event_kind not null,
  visitor_id uuid,
  session_id uuid,
  user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index post_analytics_post_event_date_idx on public.post_analytics(post_id, event_type, created_at desc);
create index post_analytics_created_idx on public.post_analytics(created_at desc);

create table public.saved_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  post_id uuid not null references public.marketing_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint saved_posts_user_post_unique unique(user_id, post_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles(id) on delete restrict,
  post_id uuid not null references public.marketing_posts(id) on delete cascade,
  reason text not null check (length(btrim(reason)) between 3 and 100),
  description text,
  status public.report_status_kind not null default 'open',
  admin_notes text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index reports_status_idx on public.reports(status, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  type text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_user_read_idx on public.notifications(user_id, is_read, created_at desc);

create or replace function public.notify_admins_new_request()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.notifications(user_id, title, message, type)
  select id, 'A local business wants to be discovered',
    'A new promotion request is ready for review.',
    'new_marketing_request'
  from public.profiles where role = 'admin';
  return new;
end;
$$;
create trigger notify_admins_on_request after insert on public.marketing_requests
  for each row execute function public.notify_admins_new_request();

create or replace function public.notify_admins_new_report()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.notifications(user_id, title, message, type)
  select id, 'A promotion was reported',
    'A customer submitted a report for review.',
    'new_report'
  from public.profiles where role = 'admin';
  return new;
end;
$$;
create trigger notify_admins_on_report after insert on public.reports
  for each row execute function public.notify_admins_new_report();

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;

create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id) on delete restrict,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index admin_audit_logs_entity_idx on public.admin_audit_logs(entity_type, entity_id, created_at desc);

create table public.business_change_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.business_profiles(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete restrict,
  requested_changes jsonb not null,
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null
);

create or replace function public.audit_admin_mutation()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  row_id uuid;
begin
  if current_setting('nearli.audit_via_rpc', true) = 'true' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  row_id := case when tg_op = 'DELETE' then old.id else new.id end;
  insert into public.admin_audit_logs(admin_id, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    case when auth.uid() is null then 'system_' else 'direct_admin_' end || lower(tg_op),
    tg_table_name,
    row_id,
    jsonb_build_object(
      'old', case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end,
      'new', case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end
    )
  );
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

create trigger audit_business_profiles after insert or update or delete on public.business_profiles
  for each row execute function public.audit_admin_mutation();
create trigger audit_marketing_requests after insert or update or delete on public.marketing_requests
  for each row execute function public.audit_admin_mutation();
create trigger audit_marketing_posts after insert or update or delete on public.marketing_posts
  for each row execute function public.audit_admin_mutation();
create trigger audit_subscriptions after insert or update or delete on public.subscriptions
  for each row execute function public.audit_admin_mutation();
create trigger audit_manual_payments after insert or update or delete on public.manual_payments
  for each row execute function public.audit_admin_mutation();
create trigger audit_categories after insert or update or delete on public.categories
  for each row execute function public.audit_admin_mutation();
create trigger audit_locations after insert or update or delete on public.locations
  for each row execute function public.audit_admin_mutation();
create trigger audit_reports after insert or update or delete on public.reports
  for each row execute function public.audit_admin_mutation();

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger businesses_updated_at before update on public.business_profiles for each row execute function public.set_updated_at();
create trigger requests_updated_at before update on public.marketing_requests for each row execute function public.set_updated_at();
create trigger posts_updated_at before update on public.marketing_posts for each row execute function public.set_updated_at();
create trigger subscriptions_updated_at before update on public.subscriptions for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare requested_role text := new.raw_user_meta_data ->> 'role';
begin
  insert into public.profiles(id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.email, ''),
    case when requested_role = 'business_owner' then 'business_owner'::public.app_role else 'customer'::public.app_role end
  )
  on conflict (id) do update set email = excluded.email, full_name = excluded.full_name;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

create or replace function public.owns_business(target_business_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.business_profiles where id = target_business_id and owner_id = auth.uid())
$$;

create or replace function public.can_view_post(target_post_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from public.marketing_posts p
    join public.business_profiles b on b.id = p.business_id and not b.is_suspended
    join public.subscriptions s on s.id = p.subscription_id and s.business_id = p.business_id
    where p.id = target_post_id
      and p.publication_status = 'published'
      and p.approval_status = 'approved'
      and (p.expires_at is null or p.expires_at > now())
      and s.status = 'active'
      and s.expiry_date >= current_date
      and (s.payment_status = 'received' or (s.is_complimentary and s.payment_status = 'complimentary'))
  )
$$;

create or replace function public.get_public_post(requested_slug text)
returns table (
  id uuid, slug text, title text, description text, image_url text,
  subscription_plan public.subscription_plan_kind, published_at timestamptz,
  like_count bigint, view_count bigint, share_count bigint, business_id uuid,
  business_name text, business_phone text, whatsapp_number text, website_url text,
  category_name text, category_slug text, location_name text
)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, p.slug, p.title, p.description, p.image_url, p.subscription_plan, p.published_at,
    (select count(*) from public.post_likes l where l.post_id = p.id),
    (select count(*) from public.post_analytics a where a.post_id = p.id and a.event_type = 'view'),
    (select count(*) from public.post_analytics a where a.post_id = p.id and a.event_type = 'share'),
    b.id, b.business_name, b.phone, b.whatsapp_number, b.website_url, c.name, c.slug, coalesce(loc.name, 'Local')
  from public.marketing_posts p
  join public.business_profiles b on b.id = p.business_id
  join public.categories c on c.id = b.category_id
  left join public.locations loc on loc.id = p.target_location_id
  where p.slug = requested_slug and public.can_view_post(p.id)
  limit 1
$$;

create or replace function public.discover_posts(
  search_term text default null,
  category_filter text default null,
  selected_location_id uuid default null,
  page_size integer default 24,
  page_offset integer default 0
)
returns table (
  id uuid, slug text, title text, description text, image_url text,
  subscription_plan public.subscription_plan_kind, published_at timestamptz,
  like_count bigint, view_count bigint, share_count bigint, business_id uuid,
  business_name text, business_phone text, whatsapp_number text, website_url text,
  category_name text, category_slug text, location_name text
)
language sql stable security definer set search_path = public, pg_temp as $$
  with recursive selected_ancestors as (
    select l.id, l.parent_id from public.locations l where l.id = selected_location_id
    union all
    select parent.id, parent.parent_id
    from public.locations parent
    join selected_ancestors child on child.parent_id = parent.id
  ),
  selected_descendants as (
    select l.id, l.parent_id from public.locations l where l.id = selected_location_id
    union all
    select child.id, child.parent_id
    from public.locations child
    join selected_descendants parent on child.parent_id = parent.id
  ),
  eligible as (
    select p.id, p.slug, p.title, p.description, p.image_url, p.subscription_plan, p.published_at,
      p.business_id, p.target_location_id, p.is_featured,
      b.business_name, b.phone as business_phone, b.whatsapp_number, b.website_url,
      c.name as category_name, c.slug as category_slug, coalesce(loc.name, 'Local') as location_name,
      case p.subscription_plan when 'elite' then 3 when 'premium' then 2 else 1 end as plan_rank,
      row_number() over (
        partition by p.business_id
        order by p.is_featured desc, p.published_at desc nulls last, p.id
      ) as business_slot
    from public.marketing_posts p
    join public.business_profiles b on b.id = p.business_id and not b.is_suspended
    join public.categories c on c.id = b.category_id and c.is_active
    left join public.locations loc on loc.id = p.target_location_id
    join public.subscriptions s on s.id = p.subscription_id and s.business_id = p.business_id
    where p.publication_status = 'published'
      and p.approval_status = 'approved'
      and (p.expires_at is null or p.expires_at > now())
      and s.status = 'active'
      and s.expiry_date >= current_date
      and (s.payment_status = 'received' or (s.is_complimentary and s.payment_status = 'complimentary'))
      and s.plan_id = (select id from public.subscription_plans where name = p.subscription_plan)
      and (category_filter is null or c.slug = category_filter)
      and (
        search_term is null
        or b.business_name ilike '%' || search_term || '%'
        or p.title ilike '%' || search_term || '%'
        or p.description ilike '%' || search_term || '%'
        or c.name ilike '%' || search_term || '%'
        or coalesce(loc.name, '') ilike '%' || search_term || '%'
      )
      and (
        p.subscription_plan = 'elite'
        or (
          p.subscription_plan = 'premium'
          and selected_location_id is not null
          and p.target_location_id in (select id from selected_ancestors)
        )
        or (
          p.subscription_plan = 'normal'
          and (
            selected_location_id is null
            or p.target_location_id in (select id from selected_ancestors)
            or p.target_location_id in (select id from selected_descendants)
            or p.target_location_id is null
          )
        )
      )
  ),
  counts as (
    select e.*,
      (select count(*) from public.post_likes l where l.post_id = e.id) as likes,
      (select count(*) from public.post_analytics a where a.post_id = e.id and a.event_type = 'view') as views,
      (select count(*) from public.post_analytics a where a.post_id = e.id and a.event_type = 'share') as shares
    from eligible e
  )
  select c.id, c.slug, c.title, c.description, c.image_url, c.subscription_plan, c.published_at,
    c.likes, c.views, c.shares, c.business_id, c.business_name, c.business_phone,
    c.whatsapp_number, c.website_url, c.category_name, c.category_slug, c.location_name
  from counts c
  order by c.plan_rank desc, c.business_slot asc, c.is_featured desc, c.published_at desc nulls last, c.id
  limit greatest(1, least(page_size, 48)) offset greatest(0, least(page_offset, 10000))
$$;

create or replace function public.record_post_event(
  target_post_id uuid,
  requested_event public.analytics_event_kind,
  client_visitor_id uuid
)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare
  dedupe_interval interval;
begin
  if requested_event not in ('impression', 'view', 'share', 'website_click', 'phone_click', 'whatsapp_click') then
    raise exception 'Unsupported analytics event';
  end if;
  if not public.can_view_post(target_post_id) then
    raise exception 'Post is not available';
  end if;
  if client_visitor_id is null then
    raise exception 'Visitor identifier is required';
  end if;

  dedupe_interval := case requested_event when 'share' then interval '3 seconds' else interval '30 minutes' end;
  perform pg_advisory_xact_lock(hashtext(target_post_id::text || client_visitor_id::text || requested_event::text));
  if exists (
    select 1 from public.post_analytics a
    where a.post_id = target_post_id
      and a.event_type = requested_event
      and a.visitor_id = client_visitor_id
      and a.created_at >= now() - dedupe_interval
  ) then
    return false;
  end if;

  insert into public.post_analytics(post_id, event_type, visitor_id, user_id)
  values (target_post_id, requested_event, client_visitor_id, auth.uid());
  return true;
end;
$$;

create or replace function public.admin_review_request(
  target_request_id uuid,
  decision text,
  review_note text default null
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare request_row public.marketing_requests%rowtype;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  perform set_config('nearli.audit_via_rpc', 'true', true);
  if decision not in ('approve', 'reject', 'request_changes') then raise exception 'Invalid review decision'; end if;
  select * into request_row from public.marketing_requests where id = target_request_id for update;
  if not found then raise exception 'Request not found'; end if;

  update public.marketing_requests set
    approval_status = case decision when 'approve' then 'approved'::public.approval_status_kind when 'reject' then 'rejected'::public.approval_status_kind else 'changes_requested'::public.approval_status_kind end,
    status = case decision when 'approve' then 'approved'::public.request_status_kind when 'reject' then 'rejected'::public.request_status_kind else 'changes_requested'::public.request_status_kind end,
    rejection_reason = case when decision <> 'approve' then nullif(btrim(review_note), '') else null end,
    admin_notes = coalesce(review_note, admin_notes),
    reviewed_at = now(),
    reviewed_by = auth.uid()
  where id = target_request_id;

  insert into public.admin_audit_logs(admin_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'request_' || decision, 'marketing_request', target_request_id, jsonb_build_object('note', review_note));
  insert into public.notifications(user_id, title, message, type)
  values (request_row.owner_id, 'Your promotion request was reviewed',
    case decision when 'approve' then 'Your request is approved. Once payment is confirmed, it can be published.' when 'reject' then coalesce(review_note, 'Your request was not approved.') else coalesce(review_note, 'Please review and update your promotion request.') end,
    'request_' || decision);
end;
$$;

create or replace function public.admin_confirm_manual_payment(
  target_request_id uuid,
  received_amount numeric,
  received_method text,
  received_reference text,
  assigned_plan public.subscription_plan_kind,
  activation_date date,
  expiration_date date,
  complimentary boolean default false,
  complimentary_reason text default null
)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  req public.marketing_requests%rowtype;
  business_row public.business_profiles%rowtype;
  plan_row public.subscription_plans%rowtype;
  subscription_id uuid;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  perform set_config('nearli.audit_via_rpc', 'true', true);
  if received_method not in ('upi', 'cash', 'bank_transfer', 'other') then raise exception 'Invalid payment method'; end if;
  if expiration_date <= activation_date then raise exception 'Expiry must be after the activation date'; end if;
  if complimentary and length(btrim(coalesce(complimentary_reason, ''))) < 5 then
    raise exception 'A complimentary promotion requires an audit reason';
  end if;
  select * into req from public.marketing_requests where id = target_request_id for update;
  if not found then raise exception 'Request not found'; end if;
  if req.approval_status in ('rejected', 'changes_requested') then raise exception 'Resolve request review before activation'; end if;
  select * into business_row from public.business_profiles where id = req.business_id for update;
  select * into plan_row from public.subscription_plans where name = assigned_plan and is_active;
  if not found then raise exception 'Selected plan is unavailable'; end if;
  if not complimentary and received_amount <> plan_row.monthly_price then
    raise exception 'Received amount must exactly match the assigned plan price of % %', plan_row.currency, plan_row.monthly_price;
  end if;
  if complimentary and received_amount <> 0 then raise exception 'Complimentary promotions must record zero payment'; end if;

  insert into public.subscriptions(
    business_id, plan_id, status, payment_status, is_complimentary,
    complimentary_reason, start_date, expiry_date, activated_by
  ) values (
    business_row.id, plan_row.id, 'active',
    case when complimentary then 'complimentary'::public.payment_status_kind else 'received'::public.payment_status_kind end,
    complimentary, nullif(btrim(complimentary_reason), ''), activation_date, expiration_date, auth.uid()
  ) returning id into subscription_id;

  insert into public.manual_payments(
    business_id, subscription_id, request_id, amount, currency, payment_method,
    transaction_reference, payment_status, is_complimentary, complimentary_reason, received_at, confirmed_by
  ) values (
    business_row.id, subscription_id, req.id, received_amount, plan_row.currency, received_method,
    nullif(btrim(received_reference), ''),
    case when complimentary then 'complimentary'::public.payment_status_kind else 'received'::public.payment_status_kind end,
    complimentary, nullif(btrim(complimentary_reason), ''), now(), auth.uid()
  );

  update public.marketing_requests set
    payment_status = case when complimentary then 'complimentary'::public.payment_status_kind else 'received'::public.payment_status_kind end,
    status = case when approval_status = 'approved' then 'approved'::public.request_status_kind else 'payment_received'::public.request_status_kind end,
    admin_notes = coalesce(admin_notes, '') || case when admin_notes is null then '' else E'\n' end ||
      'Subscription ' || upper(assigned_plan::text) || ' activated through manually confirmed payment.',
    reviewed_by = auth.uid()
  where id = req.id;

  insert into public.admin_audit_logs(admin_id, action, entity_type, entity_id, details)
  values (auth.uid(), case when complimentary then 'complimentary_promotion_activated' else 'manual_payment_confirmed' end,
    'marketing_request', req.id,
    jsonb_build_object('business_id', business_row.id, 'subscription_id', subscription_id,
      'amount', received_amount, 'currency', plan_row.currency, 'method', received_method,
      'reference', received_reference, 'plan', assigned_plan, 'start_date', activation_date,
      'expiry_date', expiration_date, 'complimentary', complimentary, 'reason', complimentary_reason));
  insert into public.notifications(user_id, title, message, type)
  values (req.owner_id, 'Promotion payment confirmed',
    'Your subscription is active. The team will publish your promotion after final approval.',
    'payment_confirmed');
  return subscription_id;
end;
$$;

create or replace function public.admin_publish_request(target_request_id uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  req public.marketing_requests%rowtype;
  biz public.business_profiles%rowtype;
  plan public.subscription_plan_kind;
  sub public.subscriptions%rowtype;
  post_id uuid;
  post_slug text;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  perform set_config('nearli.audit_via_rpc', 'true', true);
  select * into req from public.marketing_requests where id = target_request_id for update;
  if not found then raise exception 'Request not found'; end if;
  if req.approval_status <> 'approved' then raise exception 'Approve the request before publishing'; end if;
  if req.payment_status not in ('received', 'complimentary') then raise exception 'Confirm payment before publishing'; end if;
  select * into biz from public.business_profiles where id = req.business_id;
  select s.* into sub
    from public.subscriptions s
    join public.subscription_plans p on p.id = s.plan_id
    join public.manual_payments mp on mp.subscription_id = s.id and mp.request_id = req.id
    where s.business_id = req.business_id
      and s.status = 'active'
      and s.expiry_date >= current_date
      and mp.payment_status in ('received', 'complimentary')
      and (s.payment_status = 'received' or (s.is_complimentary and s.payment_status = 'complimentary'))
    order by s.created_at desc limit 1;
  if not found then raise exception 'No current paid or explicitly complimentary subscription is active'; end if;
  if exists (select 1 from public.marketing_posts where request_id = req.id) then
    raise exception 'This request has already been published';
  end if;
  select name into plan from public.subscription_plans where id = sub.plan_id;
  post_slug := trim(both '-' from regexp_replace(lower(req.marketing_title), '[^a-z0-9]+', '-', 'g'));
  post_slug := coalesce(nullif(post_slug, ''), 'local-promotion') || '-' || left(replace(gen_random_uuid()::text, '-', ''), 8);

  insert into public.marketing_posts(
    business_id, request_id, subscription_id, slug, title, description, image_url,
    subscription_plan, target_location_id, publication_status, approval_status,
    is_featured, published_at, expires_at
  ) values (
    biz.id, req.id, sub.id, post_slug, req.marketing_title, req.description, req.image_url,
    plan, coalesce(req.target_location_id, biz.locality_id), 'published', 'approved',
    plan in ('premium', 'elite'), now(), (sub.expiry_date + 1)::timestamptz
  ) returning id into post_id;

  update public.marketing_requests set status = 'published' where id = req.id;
  insert into public.admin_audit_logs(admin_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'marketing_post_published', 'marketing_post', post_id,
    jsonb_build_object('request_id', req.id, 'subscription_id', sub.id, 'plan', plan));
  insert into public.notifications(user_id, title, message, type)
  values (req.owner_id, 'Your promotion is live',
    'Your promotion has been published and is now discoverable by local customers.',
    'post_published');
  return post_id;
end;
$$;

create or replace function public.admin_platform_stats()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  return jsonb_build_object(
    'registered_users', (select count(*) from public.profiles),
    'business_owners', (select count(*) from public.profiles where role = 'business_owner'),
    'businesses', (select count(*) from public.business_profiles),
    'requests', (select count(*) from public.marketing_requests),
    'pending_payments', (select count(*) from public.marketing_requests where payment_status in ('not_contacted', 'contacted', 'payment_pending')),
    'published_posts', (select count(*) from public.marketing_posts where publication_status = 'published' and (expires_at is null or expires_at > now())),
    'active_subscriptions', (select count(*) from public.subscriptions where status = 'active' and expiry_date >= current_date),
    'confirmed_revenue', (select coalesce(sum(amount), 0) from public.manual_payments where payment_status = 'received' and received_at >= date_trunc('month', now()))
  );
end;
$$;

create or replace function public.business_analytics(date_from date default current_date - 30, date_to date default current_date)
returns table(event_type public.analytics_event_kind, event_count bigint, event_date date)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.event_type, count(*), a.created_at::date
  from public.post_analytics a
  join public.marketing_posts p on p.id = a.post_id
  join public.business_profiles b on b.id = p.business_id
  where b.owner_id = auth.uid()
    and date_from <= date_to
    and a.created_at >= date_from::timestamptz
    and a.created_at < (date_to + 1)::timestamptz
  group by a.event_type, a.created_at::date
  order by a.created_at::date, a.event_type
$$;

create or replace function public.expire_subscriptions()
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare expired_count integer;
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'Administrator access required'; end if;
  with expired as (
    update public.subscriptions s
    set status = 'expired'
    where s.status = 'active' and s.expiry_date < current_date
    returning s.business_id, s.id
  ),
  expired_posts as (
    update public.marketing_posts p
    set publication_status = 'expired'
    from expired e
    where p.subscription_id = e.id and p.publication_status = 'published'
    returning p.id
  )
  select count(*) into expired_count from expired;

  insert into public.notifications(user_id, title, message, type)
  select distinct b.owner_id, 'Your promotion has ended',
    'Your subscription expired. Submit a renewal request to bring your promotion back.',
    'subscription_expired'
  from public.subscriptions s
  join public.business_profiles b on b.id = s.business_id
  where s.status = 'expired' and s.expiry_date = current_date - 1
    and not exists (
      select 1 from public.notifications n
      where n.user_id = b.owner_id and n.type = 'subscription_expired'
        and n.created_at::date = current_date
    );
  return expired_count;
end;
$$;

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.locations enable row level security;
alter table public.business_profiles enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.marketing_requests enable row level security;
alter table public.subscriptions enable row level security;
alter table public.marketing_posts enable row level security;
alter table public.manual_payments enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_analytics enable row level security;
alter table public.saved_posts enable row level security;
alter table public.reports enable row level security;
alter table public.notifications enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.business_change_requests enable row level security;

create policy "Profiles readable by owner and admin" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy "Owners update safe profile fields" on public.profiles for update to authenticated
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

create policy "Active categories are public" on public.categories for select to anon, authenticated using (is_active or public.is_admin());
create policy "Admins manage categories" on public.categories for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Active locations are public" on public.locations for select to anon, authenticated using (is_active or public.is_admin());
create policy "Admins manage locations" on public.locations for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Active plans are public" on public.subscription_plans for select to anon, authenticated using (is_active or public.is_admin());
create policy "Admins manage plans" on public.subscription_plans for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Businesses readable by owner and admin" on public.business_profiles for select to authenticated
  using (owner_id = auth.uid() or public.is_admin());
create policy "Published businesses are public" on public.business_profiles for select to anon, authenticated
  using (exists (select 1 from public.marketing_posts p where p.business_id = id and public.can_view_post(p.id)));
create policy "Owners create businesses" on public.business_profiles for insert to authenticated
  with check (owner_id = auth.uid() and (select role from public.profiles where id = auth.uid()) = 'business_owner');
create policy "Owners update own business" on public.business_profiles for update to authenticated
  using (owner_id = auth.uid() or public.is_admin()) with check (owner_id = auth.uid() or public.is_admin());
create policy "Admins manage all businesses" on public.business_profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "Owners and admins read requests" on public.marketing_requests for select to authenticated
  using (owner_id = auth.uid() or public.is_admin());
create policy "Business owners submit own requests" on public.marketing_requests for insert to authenticated
  with check (
    owner_id = auth.uid()
    and public.owns_business(business_id)
    and status = 'submitted'
    and approval_status = 'pending'
    and payment_status = 'not_contacted'
    and reviewed_by is null
  );
create policy "Admins manage requests" on public.marketing_requests for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Public can read approved active posts" on public.marketing_posts for select to anon, authenticated
  using (public.can_view_post(id) or public.is_admin() or public.owns_business(business_id));
create policy "Admins manage marketing posts" on public.marketing_posts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Owners and admins read subscriptions" on public.subscriptions for select to authenticated
  using (public.owns_business(business_id) or public.is_admin());
create policy "Admins manage subscriptions" on public.subscriptions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Owners and admins read manual payments" on public.manual_payments for select to authenticated
  using (public.owns_business(business_id) or public.is_admin());
create policy "Admins manage manual payments" on public.manual_payments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Users read own likes" on public.post_likes for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "Customers like public posts" on public.post_likes for insert to authenticated
  with check (
    user_id = auth.uid()
    and (select role from public.profiles where id = auth.uid()) = 'customer'
    and public.can_view_post(post_id)
  );
create policy "Customers remove own likes" on public.post_likes for delete to authenticated
  using (user_id = auth.uid() and (select role from public.profiles where id = auth.uid()) = 'customer');

create policy "Admins read post analytics" on public.post_analytics for select to authenticated using (public.is_admin());
create policy "Customers manage own saved posts" on public.saved_posts for select to authenticated using (user_id = auth.uid());
create policy "Customers save public posts" on public.saved_posts for insert to authenticated
  with check (user_id = auth.uid() and (select role from public.profiles where id = auth.uid()) = 'customer' and public.can_view_post(post_id));
create policy "Customers remove saved posts" on public.saved_posts for delete to authenticated using (user_id = auth.uid());

create policy "Customers report public posts" on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and (select role from public.profiles where id = auth.uid()) = 'customer' and public.can_view_post(post_id));
create policy "Admins manage reports" on public.reports for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Users read own notifications" on public.notifications for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "Users mark own notifications read" on public.notifications for update to authenticated
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy "Admins manage notifications" on public.notifications for insert to authenticated
  with check (public.is_admin());

create policy "Admins read audit logs" on public.admin_audit_logs for select to authenticated using (public.is_admin());
create policy "Admins append audit logs" on public.admin_audit_logs for insert to authenticated with check (public.is_admin() and admin_id = auth.uid());

create policy "Owners read own profile change requests" on public.business_change_requests for select to authenticated
  using (owner_id = auth.uid() or public.is_admin());
create policy "Owners submit profile change requests" on public.business_change_requests for insert to authenticated
  with check (owner_id = auth.uid() and public.owns_business(business_id) and status = 'submitted');
create policy "Admins manage profile change requests" on public.business_change_requests for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke update on public.profiles from authenticated;
grant update (full_name, phone, avatar_url) on public.profiles to authenticated;

grant usage on schema public to anon, authenticated;
grant select on public.categories, public.locations, public.subscription_plans, public.marketing_posts, public.business_profiles, public.post_likes to anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, delete on public.business_profiles to authenticated;
grant select, insert, update, delete on public.marketing_requests, public.subscriptions,
  public.manual_payments, public.post_likes, public.saved_posts, public.reports, public.notifications,
  public.business_change_requests, public.marketing_posts, public.categories, public.locations,
  public.subscription_plans to authenticated;
grant select, insert on public.post_analytics to authenticated;
grant select, insert on public.admin_audit_logs to authenticated;
grant usage, select on all sequences in schema public to authenticated, anon;

revoke all on function public.record_post_event(uuid, public.analytics_event_kind, uuid) from public;
grant execute on function public.record_post_event(uuid, public.analytics_event_kind, uuid) to anon, authenticated;
revoke all on function public.get_public_post(text) from public;
grant execute on function public.get_public_post(text) to anon, authenticated;
revoke all on function public.discover_posts(text, text, uuid, integer, integer) from public;
grant execute on function public.discover_posts(text, text, uuid, integer, integer) to anon, authenticated;
revoke all on function public.admin_review_request(uuid, text, text) from public;
grant execute on function public.admin_review_request(uuid, text, text) to authenticated;
revoke all on function public.admin_confirm_manual_payment(uuid, numeric, text, text, public.subscription_plan_kind, date, date, boolean, text) from public;
grant execute on function public.admin_confirm_manual_payment(uuid, numeric, text, text, public.subscription_plan_kind, date, date, boolean, text) to authenticated;
revoke all on function public.admin_publish_request(uuid) from public;
grant execute on function public.admin_publish_request(uuid) to authenticated;
revoke all on function public.admin_platform_stats() from public;
grant execute on function public.admin_platform_stats() to authenticated;
revoke all on function public.business_analytics(date, date) from public;
grant execute on function public.business_analytics(date, date) to authenticated;
revoke all on function public.expire_subscriptions() from public;
grant execute on function public.expire_subscriptions() to authenticated, service_role;

insert into public.subscription_plans(name, monthly_price, currency, duration_days, benefits) values
  ('normal', 250, 'INR', 30, '["Business profile", "Standard local discovery", "Website and contact details"]'::jsonb),
  ('premium', 300, 'INR', 30, '["Priority target-location placement", "Premium badge", "Featured regional section"]'::jsonb),
  ('elite', 450, 'INR', 30, '["Global discovery", "Elite badge", "Priority general search"]'::jsonb)
on conflict (name) do update set monthly_price = excluded.monthly_price, currency = excluded.currency,
  duration_days = excluded.duration_days, benefits = excluded.benefits;

insert into public.categories(name, slug, icon, sort_order) values
  ('Restaurants', 'restaurants', 'utensils', 1),
  ('Fashion', 'fashion', 'shirt', 2),
  ('Electronics', 'electronics', 'smartphone', 3),
  ('Grocery', 'grocery', 'shopping-basket', 4),
  ('Supermarkets', 'supermarkets', 'store', 5),
  ('Gyms & Fitness', 'gyms-fitness', 'dumbbell', 6),
  ('Beauty & Salons', 'beauty', 'sparkles', 7),
  ('Real Estate', 'real-estate', 'building', 8),
  ('Education', 'education', 'graduation-cap', 9),
  ('Healthcare', 'healthcare', 'heart-pulse', 10),
  ('Home Interiors', 'home-interiors', 'lamp', 11),
  ('Construction', 'construction', 'hammer', 12),
  ('Automobile', 'automobile', 'car', 13),
  ('Jewellery', 'jewellery', 'gem', 14),
  ('Other Services', 'other-services', 'briefcase', 15)
on conflict (slug) do update set name = excluded.name, icon = excluded.icon, sort_order = excluded.sort_order;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values
  ('marketing-posts', 'marketing-posts', false, 8388608, array['image/jpeg', 'image/png', 'image/webp']),
  ('business-logos', 'business-logos', false, 4194304, array['image/jpeg', 'image/png', 'image/webp']),
  ('user-avatars', 'user-avatars', false, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "Owners upload marketing images to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'marketing-posts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Owners and admins read own marketing images" on storage.objects for select to authenticated
  using (
    bucket_id = 'marketing-posts'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()
      or exists (select 1 from public.marketing_posts p where p.publication_status = 'published' and p.image_url like '%' || name))
  );
create policy "Anyone reads published marketing images" on storage.objects for select to anon, authenticated
  using (bucket_id = 'marketing-posts' and exists (
    select 1 from public.marketing_posts p
    where p.publication_status = 'published' and p.approval_status = 'approved'
      and (p.expires_at is null or p.expires_at > now()) and p.image_url like '%' || name
  ));
create policy "Owners update own marketing images" on storage.objects for update to authenticated
  using (bucket_id = 'marketing-posts' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'marketing-posts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Owners remove own marketing images" on storage.objects for delete to authenticated
  using (bucket_id = 'marketing-posts' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Users manage own avatar files" on storage.objects for all to authenticated
  using (bucket_id = 'user-avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'user-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Business owners manage own logo files" on storage.objects for all to authenticated
  using (bucket_id = 'business-logos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()))
  with check (bucket_id = 'business-logos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

