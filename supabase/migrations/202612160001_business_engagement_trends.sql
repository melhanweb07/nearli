create or replace function public.business_engagement_trends(
  date_from date default current_date - 30,
  date_to date default current_date
)
returns table(event_type text, event_count bigint, event_date date)
language sql stable security definer set search_path = public, pg_temp as $$
  select activity.event_type, activity.event_count, activity.event_date
  from (
    select a.event_type::text as event_type, count(*) as event_count, a.created_at::date as event_date
    from public.post_analytics a
    join public.marketing_posts p on p.id = a.post_id
    join public.business_profiles b on b.id = p.business_id
    where b.owner_id = auth.uid()
      and date_from <= date_to
      and a.created_at >= date_from::timestamptz
      and a.created_at < (date_to + 1)::timestamptz
    group by a.event_type, a.created_at::date

    union all

    select 'like'::text as event_type, count(*) as event_count, l.created_at::date as event_date
    from public.post_likes l
    join public.marketing_posts p on p.id = l.post_id
    join public.business_profiles b on b.id = p.business_id
    where b.owner_id = auth.uid()
      and date_from <= date_to
      and l.created_at >= date_from::timestamptz
      and l.created_at < (date_to + 1)::timestamptz
    group by l.created_at::date
  ) activity
  order by activity.event_date, activity.event_type
$$;

revoke all on function public.business_engagement_trends(date, date) from public;
grant execute on function public.business_engagement_trends(date, date) to authenticated;
