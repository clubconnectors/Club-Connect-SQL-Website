-- Login support for the website and app.

-- Adds what the clients need to draw the club switcher: image, slug and join date.
create or replace function public.my_context() returns jsonb
language sql stable security definer set search_path = '' as $$
    with me as (select * from public.profiles where id = (select auth.uid())),
    mine as (
        select m.*, c.name as club_name, c.image as club_image, c.slug as club_slug,
               coalesce(m.permission_role, lower(m.role)) as kind
        from public.club_members m join public.clubs c on c.id = m.club_id
        where m.user_id = (select id from me) and m.is_current
    ),
    roles as (
        select name, rank from (values
            ('admin',          1, (select is_admin from me)),
            ('teacher',        2, (select is_teacher from me)),
            ('advisor',        3, exists (select 1 from mine where kind = 'advisor')),
            ('president',      4, exists (select 1 from mine where kind = 'president')),
            ('treasurer',      5, exists (select 1 from mine where kind = 'treasurer')),
            ('club-secretary', 6, exists (select 1 from mine where kind = 'secretary')),
            ('club-member',    7, exists (select 1 from mine)),
            ('user',           8, true)) r(name, rank, holds)
        where holds
    )
    select to_jsonb(me) || jsonb_build_object(
        'role', (select name from roles order by rank limit 1),
        'roles', (select jsonb_agg(name order by rank) from roles),
        'liked_clubs', coalesce((select jsonb_agg(club_id) from public.user_liked_clubs where user_id = me.id), '[]'),
        'memberships', coalesce((select jsonb_agg(jsonb_build_object(
            'id', id, 'club_id', club_id, 'club_name', club_name, 'club_image', club_image, 'club_slug', club_slug,
            'role', role, 'permission_role', permission_role, 'board_type', board_type,
            'academic_year', academic_year, 'term_year', term_year, 'joined_at', joined_at) order by club_name)
            from mine), '[]'))
    from me
$$;

-- Deletes the signed-in person's account, profile and club entries.
-- Works only within 10 minutes of entering a code sent to their email, so an unlocked
-- phone or a stolen password is not enough.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
    if (select auth.uid()) is null or not exists (
        select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]')) a
        where a ->> 'method' = 'otp'
          and (a ->> 'timestamp')::bigint > extract(epoch from now()) - 600
    ) then
        perform private.deny('Enter the code sent to your email to delete your account.');
    end if;
    delete from auth.users where id = (select auth.uid());
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
