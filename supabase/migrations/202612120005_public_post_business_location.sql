drop function public.get_public_post(text);

create function public.get_public_post(requested_slug text)
returns table (
  id uuid, slug text, title text, description text, image_url text,
  subscription_plan public.subscription_plan_kind, published_at timestamptz,
  like_count bigint, view_count bigint, share_count bigint, business_id uuid,
  business_name text, business_phone text, whatsapp_number text, website_url text,
  category_name text, category_slug text, location_name text,
  business_address text, business_location_name text,
  business_latitude double precision, business_longitude double precision
)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, p.slug, p.title, p.description, p.image_url, p.subscription_plan, p.published_at,
    (select count(*) from public.post_likes l where l.post_id = p.id),
    (select count(*) from public.post_analytics a where a.post_id = p.id and a.event_type = 'view'),
    (select count(*) from public.post_analytics a where a.post_id = p.id and a.event_type = 'share'),
    b.id, b.business_name, b.phone, b.whatsapp_number, b.website_url, c.name, c.slug,
    coalesce(loc.name, 'Local'), nullif(btrim(b.full_address), ''),
    coalesce(b_locality.name, b_city.name, b_district.name, b_state.name, b_country.name),
    b.latitude, b.longitude
  from public.marketing_posts p
  join public.business_profiles b on b.id = p.business_id
  join public.categories c on c.id = b.category_id
  left join public.locations loc on loc.id = p.target_location_id
  left join public.locations b_locality on b_locality.id = b.locality_id
  left join public.locations b_city on b_city.id = b.city_id
  left join public.locations b_district on b_district.id = b.district_id
  left join public.locations b_state on b_state.id = b.state_id
  left join public.locations b_country on b_country.id = b.country_id
  where p.slug = requested_slug and public.can_view_post(p.id)
  limit 1
$$;

revoke all on function public.get_public_post(text) from public;
grant execute on function public.get_public_post(text) to anon, authenticated;
