create or replace function public.admin_business_post_metrics()
returns table (
  post_id uuid,
  like_count bigint,
  impression_count bigint,
  view_count bigint,
  share_count bigint,
  website_click_count bigint,
  phone_click_count bigint,
  whatsapp_click_count bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access required';
  end if;

  return query
  select
    p.id,
    (select count(*) from public.post_likes l where l.post_id = p.id),
    (select count(*) from public.post_analytics a where a.post_id = p.id and a.event_type = 'impression'),
    (select count(*) from public.post_analytics a where a.post_id = p.id and a.event_type = 'view'),
    (select count(*) from public.post_analytics a where a.post_id = p.id and a.event_type = 'share'),
    (select count(*) from public.post_analytics a where a.post_id = p.id and a.event_type = 'website_click'),
    (select count(*) from public.post_analytics a where a.post_id = p.id and a.event_type = 'phone_click'),
    (select count(*) from public.post_analytics a where a.post_id = p.id and a.event_type = 'whatsapp_click')
  from public.marketing_posts p;
end;
$$;

revoke all on function public.admin_business_post_metrics() from public;
grant execute on function public.admin_business_post_metrics() to authenticated;
