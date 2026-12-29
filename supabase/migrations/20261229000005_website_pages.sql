-- What the website's pages need beyond login: messages to all presidents, and importing members.

-- ---------------------------------------------------------------- messages to all presidents

-- club_id null = sent to every president.
alter table public.club_messages alter column club_id drop not null;

create or replace function private.prepare_message() returns trigger
language plpgsql set search_path = '' as $$
begin
    if private.is_client() then
        new.sender_id := (select auth.uid());
        new.sender_name := private.my_name();
        new.sender_role := coalesce(
            (select m.role from public.club_members m
             where m.user_id = (select auth.uid()) and m.is_current
               and (new.club_id is null or m.club_id = new.club_id)
             order by private.is_officer_title(m.role, m.permission_role) desc, m.board_type, m.id limit 1), 'Admin');
    end if;
    return new;
end $$;

create policy "presidents read messages to all presidents" on public.club_messages
    for select to authenticated
    using (club_id is null
           and (sender_id = (select auth.uid())
                or cardinality((select private.my_clubs('appoint_officers'))::bigint[]) > 0));
create policy "officers message all presidents" on public.club_messages
    for insert to authenticated
    with check (club_id is null and cardinality((select private.my_clubs('message_and_assign'))::bigint[]) > 0);

-- ---------------------------------------------------------------- importing members

-- p_rows: [{"name", "email", "role", "board_type", "academic_year", "joined_at"}], at most 500.
-- A bad row is reported and skipped. Runs with the caller's own rights, so the rules on
-- club_members (such as who may appoint officers) apply to every row.
create function public.import_members(p_club_id bigint, p_rows jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
    r         record;
    m         public.club_members;
    v_email   text;
    v_role    text;
    v_board   public.board_type;
    v_keep    boolean;
    v_added   integer := 0;
    v_updated integer := 0;
    v_failed  jsonb := '[]';
begin
    if not (p_club_id = any (private.my_clubs('manage_members'))) then
        perform private.deny('You cannot manage members of this club.');
    end if;
    if jsonb_array_length(p_rows) > 500 then
        raise exception 'At most 500 members can be imported at a time.';
    end if;
    for r in select value as item, ordinality as n from jsonb_array_elements(p_rows) with ordinality loop
        begin
            v_email := lower(trim(r.item ->> 'email'));
            v_role  := trim(r.item ->> 'role');
            if coalesce(trim(r.item ->> 'name'), '') = '' or coalesce(v_email, '') = '' or coalesce(v_role, '') = '' then
                raise exception 'Name, Email and Role are required.';
            end if;
            if v_email !~ '^[^@\s]+@walchandsangli\.ac\.in$' then
                raise exception 'Only @walchandsangli.ac.in email addresses are allowed.';
            end if;
            if coalesce(lower(trim(r.item ->> 'board_type')), '') not in ('', 'main', 'executive', 'member') then
                raise exception 'Board Type must be main, executive or member.';
            end if;
            v_board := nullif(lower(trim(r.item ->> 'board_type')), '')::public.board_type;

            select * into m from public.club_members where club_id = p_club_id and email = v_email and is_current;
            if found then
                -- A plain "member" row never takes a board member's position away.
                v_keep := m.board_type = 'main' or private.is_officer_title(m.role, m.permission_role)
                          or lower(m.role) like 'assistant%';
                update public.club_members set
                    name          = case when m.user_id is null then trim(r.item ->> 'name') else m.name end,
                    role          = case when v_keep and lower(v_role) in ('member', 'club-member', 'user')
                                         then m.role else v_role end,
                    board_type    = case when v_board is null or (v_keep and v_board = 'member')
                                         then m.board_type else v_board end,
                    academic_year = coalesce(nullif(trim(r.item ->> 'academic_year'), ''), m.academic_year),
                    joined_at     = coalesce(nullif(r.item ->> 'joined_at', '')::timestamptz, m.joined_at)
                where id = m.id;
                v_updated := v_updated + 1;
            else
                insert into public.club_members (club_id, name, email, role, board_type, academic_year, joined_at)
                values (p_club_id, trim(r.item ->> 'name'), v_email, v_role, coalesce(v_board, 'member'),
                        coalesce(trim(r.item ->> 'academic_year'), ''),
                        coalesce(nullif(r.item ->> 'joined_at', '')::timestamptz, now()));
                v_added := v_added + 1;
            end if;
        exception
            when unique_violation then
                v_failed := v_failed || jsonb_build_object('row', r.n, 'email', v_email,
                                                           'error', 'Already listed for this year.');
            when others then
                v_failed := v_failed || jsonb_build_object('row', r.n, 'email', v_email, 'error', sqlerrm);
        end;
    end loop;
    return jsonb_build_object('added', v_added, 'updated', v_updated, 'failed', v_failed);
end $$;
grant execute on function public.import_members(bigint, jsonb) to authenticated;

-- ---------------------------------------------------------------- names and photos in club lists

-- Someone with an account appears in the club list with the name and photo from their profile.
create function private.link_member() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    p public.profiles;
begin
    new.email := lower(trim(new.email));
    select * into p from public.profiles where email = new.email;
    new.user_id := p.id;
    if p.id is not null then
        new.name := p.name;
        new.profile_image := p.profile_image;
    end if;
    return new;
end $$;
drop trigger prepare_member_link on public.club_members;
create trigger prepare_member_link before insert or update of email, user_id on public.club_members
    for each row execute function private.link_member();
