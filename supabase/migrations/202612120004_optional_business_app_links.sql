alter table public.business_profiles
  add column if not exists mobile_app_url text;

alter table public.business_profiles
  add constraint business_mobile_app_url_http
  check (mobile_app_url is null or mobile_app_url ~* '^https?://');
