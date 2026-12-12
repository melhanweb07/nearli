create or replace function public.validate_location_parent()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare expected_parent public.location_kind;
begin
  if new.location_type in ('city', 'locality') then
    raise exception 'Location levels are limited to country, state, and district';
  end if;

  expected_parent := case new.location_type
    when 'state' then 'country'::public.location_kind
    when 'district' then 'state'::public.location_kind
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

create or replace function public.validate_business_location()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.city_id is not null or new.locality_id is not null then
    raise exception 'Business location is limited to country, state, and district';
  end if;
  if new.country_id is not null and not exists (
    select 1 from public.locations where id = new.country_id and location_type = 'country'
  ) then
    raise exception 'country_id must reference a country';
  end if;
  if new.state_id is not null and not exists (
    select 1 from public.locations where id = new.state_id and location_type = 'state' and parent_id = new.country_id
  ) then
    raise exception 'state_id must belong to the selected country';
  end if;
  if new.district_id is not null and not exists (
    select 1 from public.locations where id = new.district_id and location_type = 'district' and parent_id = new.state_id
  ) then
    raise exception 'district_id must belong to the selected state';
  end if;
  return new;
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
    plan, coalesce(req.target_location_id, biz.district_id), 'published', 'approved',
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

revoke all on function public.admin_publish_request(uuid) from public;
grant execute on function public.admin_publish_request(uuid) to authenticated;
