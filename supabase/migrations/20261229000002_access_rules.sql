-- Who can see and change what. Every rule asks private.my_clubs('<action>'), so the
-- meaning of each club role is defined in exactly one place.

-- ---------------------------------------------------------------- helpers

create function private.my_email() returns text
language sql stable security definer set search_path = '' as $$
    select email from public.profiles where id = (select auth.uid())
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce((select is_admin from public.profiles where id = (select auth.uid())), false)
$$;

create function private.is_teacher() returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce((select is_teacher from public.profiles where id = (select auth.uid())), false)
$$;

-- Clubs where the signed-in person may do something. Only the current year's
-- membership counts. Admins may do everything in every club.
create function private.my_clubs(action text) returns bigint[]
language sql stable security definer set search_path = '' as $$
    select case
        when (select auth.uid()) is null then '{}'::bigint[]
        when private.is_admin() then array(select id from public.clubs)
        else array(
            select m.club_id
            from (
                select club_id, board_type, lower(role) as title, coalesce(permission_role, '') as perm
                from public.club_members
                where user_id = (select auth.uid()) and is_current
            ) m
            where case action
                when 'view_member_content' then true
                when 'message_and_assign' then
                    m.board_type in ('main', 'executive')
                    or m.title in ('president', 'secretary', 'treasurer', 'advisor')
                    or m.perm <> ''
                when 'manage_members' then
                    m.board_type = 'main'
                    and (m.title in ('president', 'secretary', 'advisor') or m.perm in ('president', 'secretary'))
                when 'appoint_officers' then
                    m.board_type = 'main' and (m.title = 'president' or m.perm = 'president')
                when 'edit_club' then
                    m.board_type = 'main'
                    and (m.title in ('president', 'secretary', 'treasurer', 'advisor')
                         or m.perm in ('president', 'secretary', 'treasurer'))
                when 'publish_posts' then
                    m.board_type = 'main'
                    and (m.title in ('president', 'secretary') or m.perm in ('president', 'secretary'))
                when 'draft_posts' then
                    m.board_type = 'executive'
                    or m.title like '%assistant%'
                    or (m.board_type = 'main'
                        and (m.title in ('president', 'secretary') or m.perm in ('president', 'secretary')))
                when 'manage_rsvps' then
                    m.board_type = 'main'
                    and (m.title in ('president', 'secretary', 'treasurer', 'advisor') or m.perm <> '')
                when 'upload_budget' then
                    m.board_type = 'main'
                    or m.title in ('president', 'secretary', 'treasurer', 'assistant treasurer')
                    or m.perm in ('president', 'secretary', 'treasurer')
                when 'verify_budget' then
                    m.board_type = 'main' or m.title like '%advisor%' or m.perm = 'advisor'
                when 'submit_report' then
                    m.board_type in ('main', 'executive') or m.title in ('president', 'secretary')
                when 'remove_notifications' then
                    m.title not in ('advisor', 'teacher')
                    and (m.board_type = 'main'
                         or m.title in ('president', 'secretary', 'treasurer')
                         or m.perm in ('president', 'secretary', 'treasurer'))
                else false
            end)
    end
$$;

-- Events where the signed-in person is the assigned event manager.
create function private.my_managed_events() returns bigint[]
language sql stable security definer set search_path = '' as $$
    select array(select post_id from public.post_private where event_manager_email = private.my_email())
$$;

create function private.can_edit_post(p_post_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.posts p
        where p.id = p_post_id
          and (p.club_id = any (private.my_clubs('publish_posts'))
               or p.id = any (private.my_managed_events())
               or (p.status = 'draft' and p.author_id = (select auth.uid())
                   and p.club_id = any (private.my_clubs('draft_posts')))))
$$;

create function private.can_manage_rsvps(p_event_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
    select exists (
        select 1 from public.posts p
        where p.id = p_event_id
          and (p.club_id = any (private.my_clubs('manage_rsvps'))
               or p.id = any (private.my_managed_events())))
$$;

create function private.my_assigned_tasks() returns bigint[]
language sql stable security definer set search_path = '' as $$
    select array(select task_id from public.task_assignees where email = private.my_email())
$$;

-- True for requests from the website or app, false for our own database functions.
create function private.is_client() returns boolean
language sql stable set search_path = '' as $$
    select current_user in ('anon', 'authenticated')
$$;

-- ---------------------------------------------------------------- start from no access

revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

-- Our own server functions (email, push) and the data copy use service_role.
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;

grant usage on schema private to anon, authenticated;
grant execute on function
    private.my_email(), private.is_admin(), private.is_teacher(), private.my_clubs(text),
    private.my_managed_events(), private.my_assigned_tasks(), private.is_client(),
    private.can_edit_post(bigint), private.can_manage_rsvps(bigint)
to anon, authenticated;

do $$
declare t text;
begin
    for t in select tablename from pg_tables where schemaname = 'public' loop
        execute format('alter table public.%I enable row level security', t);
    end loop;
end $$;

-- ---------------------------------------------------------------- profiles

grant select on public.profiles to authenticated;
grant update (name, bio, profile_image) on public.profiles to authenticated;

create policy "signed-in people can see profiles" on public.profiles
    for select to authenticated using (true);
create policy "people edit their own profile" on public.profiles
    for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select on public.teacher_invites to authenticated;
create policy "admins see teacher invites" on public.teacher_invites
    for select to authenticated using ((select private.is_admin()));

-- ---------------------------------------------------------------- clubs

grant select on public.clubs to anon, authenticated;
grant insert (name, slug, description, full_form, whatsapp_url, instagram_url, linkedin_url,
              website_url, image, category, departments, current_term) on public.clubs to authenticated;
grant update (name, description, full_form, whatsapp_url, instagram_url, linkedin_url,
              website_url, image, category, departments) on public.clubs to authenticated;
grant delete on public.clubs to authenticated;

create policy "everyone can see clubs" on public.clubs
    for select to anon, authenticated using (true);
create policy "admins create clubs" on public.clubs
    for insert to authenticated with check ((select private.is_admin()));
create policy "officers edit their club" on public.clubs
    for update to authenticated
    using (id = any ((select private.my_clubs('edit_club'))::bigint[]))
    with check (id = any ((select private.my_clubs('edit_club'))::bigint[]));
create policy "admins delete clubs" on public.clubs
    for delete to authenticated using ((select private.is_admin()));

-- ---------------------------------------------------------------- club members

-- Visitors see names and roles, but not email addresses.
grant select (id, club_id, name, role, board_type, academic_year, profile_image, joined_at, term_year, is_current)
    on public.club_members to anon;
grant select on public.club_members to authenticated;
grant insert (club_id, name, email, role, permission_role, board_type, academic_year, profile_image, joined_at)
    on public.club_members to authenticated;
grant update (name, email, role, permission_role, board_type, academic_year, profile_image, joined_at)
    on public.club_members to authenticated;

create policy "everyone can see members" on public.club_members
    for select to anon, authenticated using (true);
create policy "member managers add members" on public.club_members
    for insert to authenticated
    with check (club_id = any ((select private.my_clubs('manage_members'))::bigint[]));
create policy "member managers edit current members" on public.club_members
    for update to authenticated
    using (is_current and club_id = any ((select private.my_clubs('manage_members'))::bigint[]))
    with check (is_current and club_id = any ((select private.my_clubs('manage_members'))::bigint[]));

-- ---------------------------------------------------------------- likes, teacher dashboard

grant select, insert, delete on public.user_liked_clubs, public.teacher_clubs to authenticated;
create policy "own likes" on public.user_liked_clubs
    for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "teachers manage their own list" on public.teacher_clubs
    for all to authenticated
    using (user_id = (select auth.uid()) or (select private.is_admin()))
    with check (user_id = (select auth.uid()) and ((select private.is_teacher()) or (select private.is_admin())));

-- ---------------------------------------------------------------- posts

grant select on public.posts to anon, authenticated;
grant insert (club_id, type, status, visibility, title, content, image, cover_image, event_date, time, time_from,
              time_to, location, location_type, location_url, registration_start, registration_start_time,
              registration_end, registration_end_time, registration_link, event_whatsapp_link, total_sessions,
              related_event_id, related_event_title) on public.posts to authenticated;
grant update (type, status, visibility, title, content, image, cover_image, event_date, time, time_from,
              time_to, location, location_type, location_url, registration_start, registration_start_time,
              registration_end, registration_end_time, registration_link, event_whatsapp_link, total_sessions,
              related_event_id, related_event_title) on public.posts to authenticated;
grant delete on public.posts to authenticated;

create policy "published posts are public" on public.posts
    for select to anon, authenticated
    using (status = 'published' and (type <> 'service' or visibility = 'public'));
create policy "members and teachers see private services" on public.posts
    for select to authenticated
    using (status = 'published' and ((select private.is_teacher())
           or club_id = any ((select private.my_clubs('view_member_content'))::bigint[])));
create policy "drafts are for their author, club leads and event manager" on public.posts
    for select to authenticated
    using (author_id = (select auth.uid())
           or club_id = any ((select private.my_clubs('publish_posts'))::bigint[])
           or id = any ((select private.my_managed_events())::bigint[]));

create policy "board members create posts" on public.posts
    for insert to authenticated
    with check (club_id = any ((select private.my_clubs('draft_posts'))::bigint[]));
create policy "leads, event manager and draft authors edit posts" on public.posts
    for update to authenticated
    using (club_id = any ((select private.my_clubs('publish_posts'))::bigint[])
           or id = any ((select private.my_managed_events())::bigint[])
           or (status = 'draft' and author_id = (select auth.uid())
               and club_id = any ((select private.my_clubs('draft_posts'))::bigint[])))
    with check (club_id = any ((select private.my_clubs('publish_posts'))::bigint[])
           or id = any ((select private.my_managed_events())::bigint[])
           or (status = 'draft' and author_id = (select auth.uid())
               and club_id = any ((select private.my_clubs('draft_posts'))::bigint[])));
create policy "leads and draft authors delete posts" on public.posts
    for delete to authenticated
    using (club_id = any ((select private.my_clubs('publish_posts'))::bigint[])
           or (status = 'draft' and author_id = (select auth.uid())
               and club_id = any ((select private.my_clubs('draft_posts'))::bigint[])));

-- Budgets, reports and organiser fields. Changed only through the functions in the next file.
grant select on public.post_private to authenticated;
create policy "club members, teachers and event manager see details" on public.post_private
    for select to authenticated
    using (post_id = any ((select private.my_managed_events())::bigint[])
           or exists (select 1 from public.posts p
                      where p.id = post_id
                        and ((select private.is_teacher())
                             or p.club_id = any ((select private.my_clubs('view_member_content'))::bigint[]))));

grant select on public.post_attachments to anon, authenticated;
grant insert, delete on public.post_attachments to authenticated;
create policy "attachments follow their post" on public.post_attachments
    for select to anon, authenticated using (exists (select 1 from public.posts p where p.id = post_id));
create policy "post editors add attachments" on public.post_attachments
    for insert to authenticated with check ((select private.can_edit_post(post_id)));
create policy "post editors remove attachments" on public.post_attachments
    for delete to authenticated using ((select private.can_edit_post(post_id)));

-- ---------------------------------------------------------------- registrations

grant select, delete on public.event_rsvps to authenticated;
grant insert (event_id, name, email, source) on public.event_rsvps to authenticated;
create policy "people see their own registrations" on public.event_rsvps
    for select to authenticated
    using (user_id = (select auth.uid()) or email = (select private.my_email()));
create policy "organisers see registrations" on public.event_rsvps
    for select to authenticated using ((select private.can_manage_rsvps(event_id)));
create policy "organisers add participants" on public.event_rsvps
    for insert to authenticated
    with check (source in ('manual', 'import') and (select private.can_manage_rsvps(event_id)));
create policy "organisers remove participants" on public.event_rsvps
    for delete to authenticated using ((select private.can_manage_rsvps(event_id)));

grant select on public.rsvp_attendance to authenticated;
create policy "attendance follows the registration" on public.rsvp_attendance
    for select to authenticated using (exists (select 1 from public.event_rsvps r where r.id = rsvp_id));

grant select, delete on public.event_interests to authenticated;
grant insert (event_id, user_id) on public.event_interests to authenticated;
create policy "own interests" on public.event_interests
    for select to authenticated using (user_id = (select auth.uid()));
create policy "mark interest in visible events" on public.event_interests
    for insert to authenticated
    with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = event_id));
create policy "remove own interest" on public.event_interests
    for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------- tasks

grant select, delete on public.tasks, public.task_assignees to authenticated;
grant insert (club_id, title, description, status, deadline, related_event_id, related_event_title)
    on public.tasks to authenticated;
grant update (title, description, status, deadline, related_event_id, related_event_title)
    on public.tasks to authenticated;
grant insert on public.task_assignees to authenticated;

create policy "club members and assignees see tasks" on public.tasks
    for select to authenticated
    using (club_id = any ((select private.my_clubs('view_member_content'))::bigint[])
           or id = any ((select private.my_assigned_tasks())::bigint[]));
create policy "officers create tasks" on public.tasks
    for insert to authenticated
    with check (club_id = any ((select private.my_clubs('message_and_assign'))::bigint[]));
create policy "officers edit tasks" on public.tasks
    for update to authenticated
    using (club_id = any ((select private.my_clubs('message_and_assign'))::bigint[]))
    with check (club_id = any ((select private.my_clubs('message_and_assign'))::bigint[]));
create policy "officers delete tasks" on public.tasks
    for delete to authenticated
    using (club_id = any ((select private.my_clubs('message_and_assign'))::bigint[]));

create policy "assignees follow their task" on public.task_assignees
    for select to authenticated using (exists (select 1 from public.tasks t where t.id = task_id));
create policy "officers assign people" on public.task_assignees
    for insert to authenticated
    with check (exists (select 1 from public.tasks t where t.id = task_id
                        and t.club_id = any ((select private.my_clubs('message_and_assign'))::bigint[])));
create policy "officers unassign people" on public.task_assignees
    for delete to authenticated
    using (exists (select 1 from public.tasks t where t.id = task_id
                   and t.club_id = any ((select private.my_clubs('message_and_assign'))::bigint[])));

-- ---------------------------------------------------------------- messages, notifications

grant select on public.club_messages to authenticated;
grant insert (club_id, title, body) on public.club_messages to authenticated;
create policy "members read club messages" on public.club_messages
    for select to authenticated
    using (club_id = any ((select private.my_clubs('view_member_content'))::bigint[]));
create policy "officers send club messages" on public.club_messages
    for insert to authenticated
    with check (club_id = any ((select private.my_clubs('message_and_assign'))::bigint[]));

grant select on public.notifications to anon, authenticated;
grant insert (user_id, club_id, related_id, type, title, message) on public.notifications to authenticated;
grant delete on public.notifications to authenticated;
create policy "shared notifications" on public.notifications
    for select to anon, authenticated using (user_id is null and not members_only);
create policy "own and member notifications" on public.notifications
    for select to authenticated
    using (user_id = (select auth.uid())
           or (user_id is null and club_id = any ((select private.my_clubs('view_member_content'))::bigint[])));
create policy "admins notify anyone, officers notify as their club" on public.notifications
    for insert to authenticated
    with check ((select private.is_admin())
                or (user_id is null
                    and club_id = any ((select private.my_clubs('message_and_assign'))::bigint[])));
create policy "admins and main board remove notifications" on public.notifications
    for delete to authenticated
    using ((select private.is_admin())
           or (user_id is null
               and club_id = any ((select private.my_clubs('remove_notifications'))::bigint[])));

grant select on public.notification_reads to authenticated;
grant insert (notification_id, user_id) on public.notification_reads to authenticated;
create policy "own read marks" on public.notification_reads
    for select to authenticated using (user_id = (select auth.uid()));
create policy "mark visible notifications as read" on public.notification_reads
    for insert to authenticated
    with check (user_id = (select auth.uid())
                and exists (select 1 from public.notifications n where n.id = notification_id));

-- device_tokens: no direct access. See register_device() and unregister_device().
