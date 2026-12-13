drop policy "Users read own likes" on public.post_likes;
drop policy "Customers like public posts" on public.post_likes;
drop policy "Customers remove own likes" on public.post_likes;

create policy "Users read own likes" on public.post_likes for select to authenticated
  using (user_id = auth.uid());
create policy "Authenticated users like public posts" on public.post_likes for insert to authenticated
  with check (user_id = auth.uid() and public.can_view_post(post_id));
create policy "Users remove own likes" on public.post_likes for delete to authenticated
  using (user_id = auth.uid());
