create or replace function public.admin_cancel_request(target_request_id uuid, cancellation_note text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  request_row public.marketing_requests%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required';
  end if;

  perform set_config('nearli.audit_via_rpc', 'true', true);
  select * into request_row
  from public.marketing_requests
  where id = target_request_id
  for update;

  if not found then
    raise exception 'Request not found';
  end if;
  if request_row.status in ('cancelled', 'rejected') then
    raise exception 'Request is already closed';
  end if;

  update public.marketing_requests
  set status = 'cancelled',
      rejection_reason = nullif(btrim(cancellation_note), ''),
      reviewed_at = now(),
      reviewed_by = auth.uid()
  where id = target_request_id;

  with unpublished_posts as (
    update public.marketing_posts
    set publication_status = 'unpublished'
    where request_id = target_request_id
      and publication_status = 'published'
    returning id
  )
  insert into public.admin_audit_logs(admin_id, action, entity_type, entity_id, details)
  select auth.uid(), 'marketing_post_unpublished', 'marketing_post', id,
    jsonb_build_object('request_id', target_request_id, 'reason', nullif(btrim(cancellation_note), ''))
  from unpublished_posts;

  insert into public.admin_audit_logs(admin_id, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    'request_cancelled',
    'marketing_request',
    target_request_id,
    jsonb_build_object('note', nullif(btrim(cancellation_note), ''))
  );

  insert into public.notifications(user_id, title, message, type)
  values (
    request_row.owner_id,
    'Your promotion was cancelled',
    coalesce(nullif(btrim(cancellation_note), ''), 'Your promotion request was cancelled by the Nearli team.'),
    'request_cancelled'
  );
end;
$$;

revoke all on function public.admin_cancel_request(uuid, text) from public;
grant execute on function public.admin_cancel_request(uuid, text) to authenticated;
