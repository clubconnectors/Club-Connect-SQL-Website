-- What the Express server used to do around each save: filling in fields, keeping counts,
-- sending in-app notifications, and the actions that need more than one simple edit.
-- When copying old data in, run `set session_replication_role = replica` first so none of the triggers fire.

create function private.deny(reason text) returns void
language plpgsql set search_path = '' as $$
begin
    raise exception using errcode = '42501', message = reason;
end $$;

create function private.is_officer_title(role text, permission_role text) returns boolean
language sql immutable set search_path = '' as $$
    select lower(role) in ('president', 'secretary', 'treasurer', 'advisor') or permission_role is not null
$$;

create function private.my_name() returns text
language sql stable security definer set search_path = '' as $$
    select name from public.profiles where id = (select auth.uid())
$$;
grant execute on function private.deny(text), private.is_officer_title(text, text), private.my_name()
    to anon, authenticated;

-- ---------------------------------------------------------------- updated_at

create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin
    new.updated_at := now();
    return new;
end $$;
create trigger touch before update on public.profiles for each row execute function private.touch();
create trigger touch before update on public.tasks    for each row execute function private.touch();
create trigger touch before update on public.clubs    for each row
    when (old.member_count = new.member_count) execute function private.touch();
create trigger touch before update on public.posts    for each row
    when (old.rsvp_count = new.rsvp_count) execute function private.touch();

-- ---------------------------------------------------------------- accounts

create function private.check_account_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if tg_op = 'UPDATE' then
        if lower(new.email) is distinct from lower(old.email) then
            raise exception 'The email of an account cannot be changed.';
        end if;
    elsif new.email is null or lower(new.email) not like '%_@walchandsangli.ac.in' then
        raise exception 'Only @walchandsangli.ac.in email addresses are allowed.';
    end if;
    return new;
end $$;
create trigger check_account_email before insert or update of email on auth.users
    for each row execute function private.check_account_email();

-- The profile appears only once the email is confirmed. Until then the account can do nothing,
-- so nobody can pick up a club role by signing up with someone else's address.
create function private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    v_email text := lower(new.email);
    v_meta  jsonb := coalesce(new.raw_user_meta_data, '{}');
begin
    if new.email_confirmed_at is null then
        return new;
    end if;
    insert into public.profiles (id, email, name, profile_image, is_teacher)
    values (new.id, v_email,
            left(coalesce(nullif(trim(v_meta ->> 'full_name'), ''), nullif(trim(v_meta ->> 'name'), ''),
                          split_part(v_email, '@', 1)), 255),
            coalesce(v_meta ->> 'avatar_url', ''),
            exists (select 1 from public.teacher_invites i where i.email = v_email))
    on conflict (id) do nothing;
    if found then
        delete from public.teacher_invites where email = v_email;
        update public.club_members set user_id = new.id where email = v_email;
        update public.event_rsvps  set user_id = new.id where email = v_email;
    end if;
    return new;
end $$;
create trigger create_profile after insert or update of email_confirmed_at on auth.users
    for each row execute function private.create_profile();

create function private.copy_profile_to_clubs() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    update public.club_members set name = new.name, profile_image = new.profile_image
    where user_id = new.id and is_current;
    return new;
end $$;
create trigger copy_profile_to_clubs after update of name, profile_image on public.profiles
    for each row when (old.name <> new.name or old.profile_image <> new.profile_image)
    execute function private.copy_profile_to_clubs();

-- ---------------------------------------------------------------- club members

create function private.prepare_member() returns trigger
language plpgsql set search_path = '' as $$
begin
    new.email := lower(trim(new.email));
    if private.is_client() then
        if tg_op = 'INSERT' then
            new.term_year := (select current_term from public.clubs where id = new.club_id);
        end if;
        if not (new.club_id = any (private.my_clubs('appoint_officers'))) and (
            (tg_op = 'INSERT' and private.is_officer_title(new.role, new.permission_role))
            or (tg_op = 'UPDATE'
                and (new.role, new.permission_role, new.board_type, new.email)
                    is distinct from (old.role, old.permission_role, old.board_type, old.email)
                and (private.is_officer_title(new.role, new.permission_role)
                     or private.is_officer_title(old.role, old.permission_role)))
        ) then
            perform private.deny('Only the President or an admin can appoint or change officers.');
        end if;
    end if;
    return new;
end $$;
create trigger prepare_member before insert or update on public.club_members
    for each row execute function private.prepare_member();

create function private.link_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    new.email := lower(trim(new.email));
    new.user_id := (select id from public.profiles where email = new.email);
    return new;
end $$;
create trigger prepare_member_link before insert or update of email on public.club_members
    for each row execute function private.link_account();
create trigger link_account before insert on public.event_rsvps
    for each row execute function private.link_account();

create function private.count_members() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if tg_op <> 'INSERT' and old.is_current then
        update public.clubs set member_count = member_count - 1 where id = old.club_id;
    end if;
    if tg_op <> 'DELETE' and new.is_current then
        update public.clubs set member_count = member_count + 1 where id = new.club_id;
    end if;
    return null;
end $$;
create trigger count_members after insert or delete or update of is_current on public.club_members
    for each row execute function private.count_members();

-- ---------------------------------------------------------------- posts

create function private.prepare_post() returns trigger
language plpgsql set search_path = '' as $$
declare
    v_lead boolean;
begin
    if not private.is_client() then
        return new;
    end if;
    v_lead := new.club_id = any (private.my_clubs('publish_posts'));
    if tg_op = 'INSERT' then
        new.author_id := (select auth.uid());
        new.author_name := private.my_name();
        if not v_lead then
            new.status := 'draft';
        end if;
    elsif new.status <> old.status then
        if not v_lead then
            perform private.deny('Only the President or Secretary can publish or unpublish posts.');
        end if;
        if new.status = 'published' then
            new.approved_by_name := private.my_name();
            new.approved_at := now();
        end if;
    end if;
    return new;
end $$;
create trigger prepare_post before insert or update on public.posts
    for each row execute function private.prepare_post();

create function private.add_post_private() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    insert into public.post_private (post_id) values (new.id);
    return null;
end $$;
create trigger add_post_private after insert on public.posts
    for each row execute function private.add_post_private();

create function private.announce_post() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if new.type = 'service' then
        insert into public.event_rsvps (event_id, name, email, source)
        select new.id, name, email, 'auto-service' from public.club_members
        where club_id = new.club_id and is_current
        on conflict (event_id, email) do nothing;
    end if;
    insert into public.notifications (club_id, related_id, type, members_only, title, message)
    select new.club_id, new.id, new.type::text, new.type = 'service' and new.visibility = 'private',
           left(c.name || ' • ' || new.title, 600),
           case new.type
               when 'event' then 'New event scheduled' || coalesce(' at ' || nullif(new.location, ''), '')
                                 || coalesce(' on ' || to_char(new.event_date, 'Mon FMDD'), '')
               when 'service' then 'New club service available'
               else case when new.content = '' then 'New announcement posted'
                         when length(new.content) > 90 then left(new.content, 87) || '...'
                         else new.content end
           end
    from public.clubs c where c.id = new.club_id;
    return null;
end $$;
create trigger announce_new_post after insert on public.posts
    for each row when (new.status = 'published') execute function private.announce_post();
create trigger announce_approved_post after update of status on public.posts
    for each row when (old.status = 'draft' and new.status = 'published') execute function private.announce_post();

create function private.announce_event_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    insert into public.notifications (user_id, club_id, related_id, type, title, message)
    select i.user_id, new.club_id, new.id, 'event', left(c.name || ' • Event Update: ' || new.title, 600),
           'The event schedule or location has been updated.'
    from public.event_interests i join public.clubs c on c.id = new.club_id
    where i.event_id = new.id;
    return null;
end $$;
create trigger announce_event_change after update on public.posts for each row
    when (new.type = 'event' and new.status = 'published' and old.status = 'published'
          and (old.event_date, old.time, old.time_from, old.time_to, old.location, old.location_url)
              is distinct from (new.event_date, new.time, new.time_from, new.time_to, new.location, new.location_url))
    execute function private.announce_event_change();

create function private.count_rsvps() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if tg_op = 'INSERT' then
        update public.posts set rsvp_count = rsvp_count + 1 where id = new.event_id;
    else
        update public.posts set rsvp_count = rsvp_count - 1 where id = old.event_id;
    end if;
    return null;
end $$;
create trigger count_rsvps after insert or delete on public.event_rsvps
    for each row execute function private.count_rsvps();

-- ---------------------------------------------------------------- tasks, messages

create function private.prepare_task() returns trigger
language plpgsql set search_path = '' as $$
begin
    if private.is_client() then
        new.created_by_id := (select auth.uid());
        new.created_by := private.my_name();
    end if;
    return new;
end $$;
create trigger prepare_task before insert on public.tasks
    for each row execute function private.prepare_task();

create function private.announce_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    insert into public.notifications (user_id, club_id, related_id, type, title, message)
    select p.id, t.club_id, t.id, 'task', 'New Task Assigned',
           'You have been assigned a new task: ' || t.title || ' in ' || c.name
    from public.tasks t
    join public.clubs c on c.id = t.club_id
    join public.profiles p on p.email = new.email
    where t.id = new.task_id;
    return null;
end $$;
create trigger announce_assignment after insert on public.task_assignees
    for each row execute function private.announce_assignment();

create function private.prepare_message() returns trigger
language plpgsql set search_path = '' as $$
begin
    if private.is_client() then
        new.sender_id := (select auth.uid());
        new.sender_name := private.my_name();
        new.sender_role := coalesce(
            (select m.role from public.club_members m
             where m.club_id = new.club_id and m.user_id = (select auth.uid()) and m.is_current), 'Admin');
    end if;
    return new;
end $$;
create trigger prepare_message before insert on public.club_messages
    for each row execute function private.prepare_message();

-- ================================================================ actions the website and app call

create function public.user_count() returns bigint
language sql stable security definer set search_path = '' as $$
    select count(*) from public.profiles
$$;

-- The signed-in person's profile, roles and current clubs. Replaces /auth/me and /users/memberships.
create function public.my_context() returns jsonb
language sql stable security definer set search_path = '' as $$
    with me as (select * from public.profiles where id = (select auth.uid())),
    mine as (
        select m.*, c.name as club_name, coalesce(m.permission_role, lower(m.role)) as kind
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
            'id', id, 'club_id', club_id, 'club_name', club_name, 'role', role, 'permission_role', permission_role,
            'board_type', board_type, 'academic_year', academic_year, 'term_year', term_year) order by club_name)
            from mine), '[]'))
    from me
$$;

create function public.set_teacher(p_email text, p_name text, p_is_teacher boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
    v_email text := lower(trim(p_email));
begin
    if not private.is_admin() then
        perform private.deny('Only admins can change teacher roles.');
    end if;
    update public.profiles set is_teacher = p_is_teacher where email = v_email;
    if p_is_teacher then
        if not found then
            insert into public.teacher_invites (email, name) values (v_email, trim(p_name))
            on conflict (email) do update set name = excluded.name;
        end if;
    else
        delete from public.teacher_invites where email = v_email;
        delete from public.teacher_clubs where user_id = (select id from public.profiles where email = v_email);
    end if;
end $$;

-- ---------------------------------------------------------------- members

-- Removes a member. A President is moved back to ordinary member instead, as before.
create function public.remove_club_member(p_member_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
    m public.club_members;
begin
    select * into m from public.club_members where id = p_member_id;
    if m.id is null or not (m.club_id = any (private.my_clubs('manage_members'))) then
        perform private.deny('You cannot remove this member.');
    end if;
    if private.is_officer_title(m.role, m.permission_role)
       and not (m.club_id = any (private.my_clubs('appoint_officers'))) then
        perform private.deny('Only the President or an admin can remove officers.');
    end if;
    if lower(m.role) = 'president' then
        update public.club_members set role = 'Member', board_type = 'member', permission_role = null where id = m.id;
    else
        delete from public.club_members where id = m.id;
    end if;
end $$;

-- p_members: [{"email", "name", "role", "board_type", "academic_year"}]
create function public.promote_members(p_club_id bigint, p_members jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
    v_term  text;
    v_item  jsonb;
    v_email text;
    v_old   public.club_members;
    v_count integer := 0;
begin
    if not (p_club_id = any (private.my_clubs('manage_members'))) then
        perform private.deny('You cannot manage members of this club.');
    end if;
    select current_term into v_term from public.clubs where id = p_club_id;
    for v_item in select * from jsonb_array_elements(p_members) loop
        v_email := lower(trim(v_item ->> 'email'));
        continue when coalesce(v_email, '') = '';
        select * into v_old from public.club_members
        where club_id = p_club_id and email = v_email and (term_year = v_term or is_current)
        order by is_current desc limit 1;
        if (private.is_officer_title(coalesce(v_item ->> 'role', ''), null)
            or private.is_officer_title(coalesce(v_old.role, ''), v_old.permission_role))
           and not (p_club_id = any (private.my_clubs('appoint_officers'))) then
            perform private.deny('Only the President or an admin can appoint or change officers.');
        end if;
        update public.club_members set is_current = false
        where club_id = p_club_id and email = v_email and is_current and term_year <> v_term;
        insert into public.club_members as m (club_id, email, name, role, board_type, academic_year, term_year)
        values (p_club_id, v_email,
                coalesce(nullif(v_item ->> 'name', ''), (select name from public.profiles where email = v_email), 'Member'),
                coalesce(nullif(v_item ->> 'role', ''), 'Member'),
                coalesce(nullif(v_item ->> 'board_type', ''), 'executive')::public.board_type,
                coalesce(nullif(v_item ->> 'academic_year', ''), 'TY'), v_term)
        on conflict (club_id, email, term_year) do update set
            is_current    = true,
            role          = coalesce(nullif(v_item ->> 'role', ''), m.role),
            board_type    = coalesce(nullif(v_item ->> 'board_type', '')::public.board_type, m.board_type),
            academic_year = coalesce(nullif(v_item ->> 'academic_year', ''), m.academic_year);
        v_count := v_count + 1;
    end loop;
    return v_count;
end $$;

-- Starts a new year: everyone current becomes history, then the new officers are added.
create function public.handover_club(
    p_club_id bigint, p_new_term text, p_president_email text,
    p_secretary_email text default null, p_treasurer_email text default null,
    p_president_title text default 'President'
) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not (p_club_id = any (private.my_clubs('manage_members'))) then
        perform private.deny('You cannot hand over this club.');
    end if;
    if coalesce(trim(p_new_term), '') = '' or coalesce(trim(p_president_email), '') = '' then
        raise exception 'The new year and the new President''s email are required.';
    end if;
    update public.club_members set is_current = false where club_id = p_club_id and is_current;
    update public.clubs set current_term = trim(p_new_term) where id = p_club_id;

    insert into public.club_members (club_id, email, name, role, board_type, permission_role, term_year)
    select distinct on (o.email) p_club_id, o.email, coalesce(p.name, o.role), o.role, 'main', o.perm, trim(p_new_term)
    from (values
        (1, lower(trim(p_president_email)), coalesce(nullif(trim(p_president_title), ''), 'President'), 'president'),
        (2, lower(trim(p_secretary_email)), 'Secretary', null),
        (3, lower(trim(p_treasurer_email)), 'Treasurer', null)) o(rank, email, role, perm)
    left join public.profiles p on p.email = o.email
    where o.email <> ''
    order by o.email, o.rank
    on conflict (club_id, email, term_year) do update set
        role = excluded.role, board_type = 'main', permission_role = excluded.permission_role, is_current = true;
end $$;

-- ---------------------------------------------------------------- registrations

-- Signed-in people register as themselves. Visitors give a name and college email, as on the website today.
create function public.rsvp_to_event(p_event_id bigint, p_name text default null, p_email text default null)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
    v_name  text := trim(p_name);
    v_email text := lower(trim(p_email));
    v_id    bigint;
begin
    if (select auth.uid()) is not null then
        select name, email into v_name, v_email from public.profiles where id = (select auth.uid());
    end if;
    if coalesce(v_name, '') = '' or coalesce(v_email, '') !~ '^[^@\s]+@walchandsangli\.ac\.in$' then
        raise exception 'A name and an @walchandsangli.ac.in email are required.';
    end if;
    if not exists (
        select 1 from public.posts p
        where p.id = p_event_id and p.status = 'published' and p.type in ('event', 'service')
          and (p.type = 'event' or p.visibility = 'public' or private.is_teacher()
               or p.club_id = any (private.my_clubs('view_member_content')))
    ) then
        raise exception 'This event is not open for registration.';
    end if;
    insert into public.event_rsvps (event_id, name, email) values (p_event_id, v_name, v_email)
    on conflict (event_id, email) do nothing returning id into v_id;
    if v_id is null then
        raise exception 'You have already registered for this event.';
    end if;
    return v_id;
end $$;

-- p_status: present, absent or pending
create function public.set_attendance(p_rsvp_id bigint, p_session integer, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare
    v_event    bigint;
    v_sessions integer;
begin
    select p.id, p.total_sessions into v_event, v_sessions
    from public.event_rsvps r join public.posts p on p.id = r.event_id where r.id = p_rsvp_id;
    if v_event is null or not private.can_manage_rsvps(v_event) then
        perform private.deny('You cannot mark attendance for this event.');
    end if;
    if p_session is null or p_session not between 1 and v_sessions then
        raise exception 'This event has % session(s).', v_sessions;
    end if;
    if p_status = 'pending' then
        delete from public.rsvp_attendance where rsvp_id = p_rsvp_id and session_number = p_session;
    else
        insert into public.rsvp_attendance (rsvp_id, session_number, status)
        values (p_rsvp_id, p_session, p_status::public.attendance)
        on conflict (rsvp_id, session_number) do update set status = excluded.status;
    end if;
end $$;

-- ---------------------------------------------------------------- organiser-only event details

create function private.require_post_club(p_post_id bigint, p_action text, p_allow_manager boolean default false)
returns void
language plpgsql stable security definer set search_path = '' as $$
begin
    if not exists (select 1 from public.posts where id = p_post_id and club_id = any (private.my_clubs(p_action)))
       and not (p_allow_manager and p_post_id = any (private.my_managed_events())) then
        perform private.deny('You are not allowed to do this for this event.');
    end if;
end $$;

-- Sets both fields. Drafts: also the author. Published: only the President, Secretary or an admin.
create function public.set_event_organiser(p_post_id bigint, p_manager_email text, p_spreadsheet_url text) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if not exists (select 1 from public.posts p where p.id = p_post_id and p.status = 'draft'
                   and p.author_id = (select auth.uid()) and p.club_id = any (private.my_clubs('draft_posts'))) then
        perform private.require_post_club(p_post_id, 'publish_posts');
    end if;
    update public.post_private
    set event_manager_email = nullif(lower(trim(p_manager_email)), ''),
        response_spreadsheet_url = nullif(trim(p_spreadsheet_url), '')
    where post_id = p_post_id;
end $$;

create function public.set_budget(p_post_id bigint, p_image_url text) returns void
language plpgsql security definer set search_path = '' as $$
begin
    perform private.require_post_club(p_post_id, 'upload_budget');
    if coalesce(p_image_url, '') = '' then
        raise exception 'A budget image is required.';
    end if;
    update public.post_private
    set budget_image = p_image_url, budget_verified = false, budget_verified_by = null, budget_verified_at = null
    where post_id = p_post_id;
end $$;

create function public.verify_budget(p_post_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
    perform private.require_post_club(p_post_id, 'verify_budget');
    update public.post_private
    set budget_verified = true, budget_verified_by = (select auth.uid()), budget_verified_at = now()
    where post_id = p_post_id and budget_image is not null;
    if not found then
        raise exception 'No budget has been uploaded for this event.';
    end if;
end $$;

-- An empty URL deletes the report.
create function public.set_report(p_post_id bigint, p_url text, p_filename text) returns void
language plpgsql security definer set search_path = '' as $$
declare
    v_has boolean := coalesce(p_url, '') <> '';
begin
    perform private.require_post_club(p_post_id, 'submit_report');
    if not exists (select 1 from public.posts where id = p_post_id and type = 'event') then
        raise exception 'Reports can only be submitted for events.';
    end if;
    update public.post_private
    set report_url               = case when v_has then p_url end,
        report_filename          = case when v_has then p_filename end,
        report_submitted_by      = case when v_has then (select auth.uid()) end,
        report_submitted_by_name = case when v_has then private.my_name() end,
        report_submitted_at      = case when v_has then now() end
    where post_id = p_post_id;
end $$;

create function public.set_certificate_template(p_post_id bigint, p_template jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
    perform private.require_post_club(p_post_id, 'publish_posts', true);
    update public.post_private set certificate_template = p_template where post_id = p_post_id;
end $$;

create function public.set_certificate(p_rsvp_id bigint, p_url text) returns void
language plpgsql security definer set search_path = '' as $$
declare
    r public.event_rsvps;
begin
    select * into r from public.event_rsvps where id = p_rsvp_id;
    perform private.require_post_club(r.event_id, 'publish_posts', true);
    if coalesce(p_url, '') = '' then
        raise exception 'A certificate is required.';
    end if;
    update public.event_rsvps set certificate_url = p_url where id = r.id;
    insert into public.notifications (user_id, related_id, type, title, message)
    select id, r.event_id, 'event', 'Your Certificate is Ready! 🎉',
           'Your participation certificate for the event is now available. Tap to download it.'
    from public.profiles where email = r.email;
end $$;

-- ---------------------------------------------------------------- tasks

-- Creates a task (p_task_id null) or edits one. Fields left out of p_task are not changed.
-- p_task: {"title", "description", "status", "deadline", "related_event_id", "related_event_title",
--          "assignees": [{"email", "name"}]}
-- Runs with the caller's own rights, so the access rules on tasks decide who may do this.
create function public.save_task(p_task_id bigint, p_club_id bigint, p_task jsonb) returns bigint
language plpgsql set search_path = '' as $$
declare
    v_id bigint;
begin
    if p_task_id is null then
        insert into public.tasks (club_id, title, description, status, deadline, related_event_id, related_event_title)
        values (p_club_id, p_task ->> 'title', coalesce(p_task ->> 'description', ''),
                coalesce(p_task ->> 'status', 'pending')::public.task_status,
                nullif(p_task ->> 'deadline', '')::timestamptz,
                nullif(p_task ->> 'related_event_id', '')::bigint, coalesce(p_task ->> 'related_event_title', ''))
        returning id into v_id;
    else
        update public.tasks t set
            title       = coalesce(p_task ->> 'title', t.title),
            description = coalesce(p_task ->> 'description', t.description),
            status      = coalesce((p_task ->> 'status')::public.task_status, t.status),
            deadline    = case when p_task ? 'deadline' then nullif(p_task ->> 'deadline', '')::timestamptz else t.deadline end,
            related_event_id = case when p_task ? 'related_event_id'
                                    then nullif(p_task ->> 'related_event_id', '')::bigint else t.related_event_id end,
            related_event_title = coalesce(p_task ->> 'related_event_title', t.related_event_title)
        where t.id = p_task_id returning t.id into v_id;
        if v_id is null then
            perform private.deny('You cannot edit this task.');
        end if;
    end if;

    if p_task ? 'assignees' then
        delete from public.task_assignees a
        where a.task_id = v_id
          and a.email not in (select lower(trim(x ->> 'email')) from jsonb_array_elements(p_task -> 'assignees') x
                              where x ->> 'email' is not null);
        insert into public.task_assignees (task_id, email, name)
        select distinct on (lower(trim(x ->> 'email'))) v_id, lower(trim(x ->> 'email')), coalesce(x ->> 'name', '')
        from jsonb_array_elements(p_task -> 'assignees') x
        where coalesce(trim(x ->> 'email'), '') <> ''
        on conflict (task_id, email) do nothing;
    end if;
    return v_id;
end $$;

create function public.set_task_status(p_task_id bigint, p_status public.task_status) returns void
language plpgsql security definer set search_path = '' as $$
begin
    update public.tasks set status = p_status
    where id = p_task_id
      and (id = any (private.my_assigned_tasks()) or club_id = any (private.my_clubs('message_and_assign')));
    if not found then
        perform private.deny('You cannot update this task.');
    end if;
end $$;

-- ---------------------------------------------------------------- push notifications

create function public.register_device(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
    insert into public.device_tokens (token, user_id) values (p_token, (select auth.uid()))
    on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
end $$;

create function public.unregister_device(p_token text) returns void
language sql security definer set search_path = '' as $$
    delete from public.device_tokens where token = p_token and user_id = (select auth.uid())
$$;

-- ---------------------------------------------------------------- who may call them

grant execute on function public.user_count(), public.rsvp_to_event(bigint, text, text) to anon, authenticated;
grant execute on function
    public.my_context(), public.set_teacher(text, text, boolean),
    public.remove_club_member(bigint), public.promote_members(bigint, jsonb),
    public.handover_club(bigint, text, text, text, text, text),
    public.set_attendance(bigint, integer, text), public.set_event_organiser(bigint, text, text),
    public.set_budget(bigint, text), public.verify_budget(bigint), public.set_report(bigint, text, text),
    public.set_certificate_template(bigint, jsonb), public.set_certificate(bigint, text),
    public.save_task(bigint, bigint, jsonb), public.set_task_status(bigint, public.task_status),
    public.register_device(text), public.unregister_device(text)
to authenticated;
