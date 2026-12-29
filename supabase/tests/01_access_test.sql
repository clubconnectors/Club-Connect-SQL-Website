-- What each kind of person can and cannot do. Fails with a list if anything is wrong.
create schema test;
create table test.results (n serial, name text, passed boolean, detail text);

create function test.become(who text) returns void language plpgsql as $$
begin
    perform set_config('request.jwt.claim.sub', coalesce(
        (select id::text from auth.users where email = who || '@walchandsangli.ac.in'), ''), true);
    perform set_config('role', case when who = 'visitor' then 'anon' else 'authenticated' end, true);
end $$;

-- The statement works and touches at least one row.
create function test.can(who text, name text, q text) returns void language plpgsql as $$
declare n bigint; err text;
begin
    begin
        perform test.become(who);
        execute q;
        get diagnostics n = row_count;
        perform set_config('role', 'none', true);
    exception when others then err := sqlerrm; end;
    insert into test.results (name, passed, detail)
    values (who || ' can ' || name, err is null and n > 0, coalesce(err, n || ' rows'));
end $$;

-- The statement is refused, or touches nothing. Anything it did is undone.
create function test.cannot(who text, name text, q text) returns void language plpgsql as $$
declare n bigint; code text; msg text;
begin
    begin
        perform test.become(who);
        execute q;
        get diagnostics n = row_count;
        raise exception using errcode = 'TT000', message = n::text;
    exception when others then code := sqlstate; msg := sqlerrm; end;
    -- 42501 = not allowed, P0001 = refused by one of our own checks, 23505 = already exists
    insert into test.results (name, passed, detail)
    values (who || ' cannot ' || name, (code = 'TT000' and msg = '0') or code in ('42501', 'P0001', '23505'),
            code || ' ' || msg);
end $$;

create function test.sees(who text, name text, q text, want text) returns void language plpgsql as $$
declare got text;
begin
    begin
        perform test.become(who);
        execute q into got;
        perform set_config('role', 'none', true);
    exception when others then got := 'error: ' || sqlerrm; end;
    insert into test.results (name, passed, detail)
    values (who || ' sees ' || name, got is not distinct from want, format('got %s, want %s', got, want));
end $$;

-- Checked as the database owner.
create function test.is(name text, q text, want text) returns void language plpgsql as $$
declare got text;
begin
    execute q into got;
    insert into test.results (name, passed, detail) values (name, got is not distinct from want, format('got %s, want %s', got, want));
end $$;

create function test.uid(who text) returns uuid language sql security definer as
$$ select id from auth.users where email = who || '@walchandsangli.ac.in' $$;
create function test.post(t text) returns bigint language sql security definer as
$$ select id from public.posts where title = t $$;
create function test.member(who text, c bigint) returns bigint language sql security definer as
$$ select id from public.club_members where email = who || '@walchandsangli.ac.in' and club_id = c and is_current $$;
create function test.rsvp(who text, p text) returns bigint language sql security definer as
$$ select id from public.event_rsvps where email = who || '@walchandsangli.ac.in' and event_id = test.post(p) $$;
create function test.task() returns bigint language sql security definer as
$$ select max(id) from public.tasks $$;
-- Deletes the account with a login proof of the given kind and age.
create function test.delete_account(method text, seconds integer) returns void language plpgsql as $$
begin
    perform set_config('request.jwt.claims', jsonb_build_object('amr', jsonb_build_array(jsonb_build_object(
        'method', method, 'timestamp', extract(epoch from now())::bigint - seconds)))::text, true);
    perform public.delete_my_account();
end $$;
grant usage on schema test to anon, authenticated;
grant execute on all functions in schema test to anon, authenticated;

\o /dev/null
begin;
-- ------------------------------------------------------------ people and clubs
insert into public.teacher_invites values ('teacher@walchandsangli.ac.in', 'Teacher');
insert into public.clubs (name) values ('Alpha'), ('Beta');
insert into public.club_members (club_id, name, email, role, board_type, permission_role, term_year)
select club, initcap(who), who || '@walchandsangli.ac.in', role, board::public.board_type, perm, '2026-2027' from (values
    (1, 'president', 'President', 'main', null),
    (1, 'secretary', 'Secretary', 'main', null),
    (1, 'treasurer', 'Treasurer', 'main', null),
    (1, 'advisor', 'Advisor', 'main', null),
    (1, 'titled', 'Club Head', 'main', 'president'),
    (1, 'executive', 'Technical Lead', 'executive', null),
    (1, 'member', 'Member', 'member', null),
    (1, 'unconfirmed', 'President', 'main', null),
    (2, 'rival', 'President', 'main', null)) v(club, who, role, board, perm);
insert into public.club_members (club_id, name, email, role, board_type, term_year, is_current)
values (1, 'Past', 'past@walchandsangli.ac.in', 'President', 'main', '2025-2026', false);

insert into auth.users (email, email_confirmed_at, raw_user_meta_data)
select who || '@walchandsangli.ac.in', now(), jsonb_build_object('full_name', initcap(who))
from unnest(array['president', 'secretary', 'treasurer', 'advisor', 'titled', 'executive', 'member', 'rival',
                  'past', 'student', 'manager', 'teacher', 'admin']) who;
insert into auth.users (email) values ('unconfirmed@walchandsangli.ac.in');
update public.profiles set is_admin = true where email = 'admin@walchandsangli.ac.in';

select test.is('a confirmed signup gets a profile with its name', $$select name from public.profiles where email like 'student@%'$$, 'Student');
select test.is('a signup is linked to its club entry', $$select user_id = test.uid('member') from public.club_members where email like 'member@%'$$, 'true');
select test.is('an unconfirmed signup gets no profile', $$select count(*) from public.profiles where email like 'unconfirmed@%'$$, '0');
select test.is('an invited teacher becomes a teacher on signup', $$select is_teacher from public.profiles where email like 'teacher@%'$$, 'true');
select test.is('a used teacher invite is removed', $$select count(*) from public.teacher_invites$$, '0');
select test.is('member count is kept', $$select member_count from public.clubs where id = 1$$, '8');
select test.cannot('unconfirmed', 'act before confirming the email', $$update public.clubs set description = 'x' where id = 1$$);
do $$ begin
    insert into auth.users (email, email_confirmed_at) values ('someone@gmail.com', now());
    insert into test.results (name, passed) values ('other email domains are refused', false);
exception when raise_exception then insert into test.results (name, passed) values ('other email domains are refused', true); end $$;
insert into private.allowed_emails values ('boss@gmail.com', true), ('guest@gmail.com', false);
insert into auth.users (email, email_confirmed_at) values ('boss@gmail.com', null), ('guest@gmail.com', now());
select test.is('a listed address gets nothing before confirming it', $$select count(*) from public.profiles where email = 'boss@gmail.com'$$, '0');
update auth.users set email_confirmed_at = now() where email = 'boss@gmail.com';
select test.is('listed addresses may sign up, and only the marked one is an admin', $$select string_agg(email || ' ' || is_admin, ',' order by email) from public.profiles where email like '%gmail.com'$$, 'boss@gmail.com true,guest@gmail.com false');
delete from auth.users where email like '%gmail.com';
select test.sees('visitor', 'who can sign up', $$select concat_ws(' ', public.can_sign_up('Boss@gmail.com '), public.can_sign_up('a@walchandsangli.ac.in'), public.can_sign_up('b@gmail.com'), public.can_sign_up('a@b@walchandsangli.ac.in'), public.can_sign_up(null))$$, 't t f f f');
select test.cannot('visitor', 'read the list of allowed addresses', $$select * from private.allowed_emails$$);
select test.cannot('student', 'add an allowed address', $$insert into private.allowed_emails values ('x@gmail.com', true)$$);
do $$ begin
    update auth.users set email = 'president2@walchandsangli.ac.in' where email like 'student@%';
    insert into test.results (name, passed) values ('an account cannot switch email', false);
exception when raise_exception then insert into test.results (name, passed) values ('an account cannot switch email', true); end $$;

-- ------------------------------------------------------------ profiles
select test.can('student', 'edit own profile', $$update public.profiles set bio = 'hi' where id = test.uid('student')$$);
select test.cannot('student', 'edit another profile', $$update public.profiles set bio = 'x' where id = test.uid('member')$$);
select test.cannot('student', 'become admin', $$update public.profiles set is_admin = true where id = test.uid('student')$$);
select test.cannot('student', 'become teacher', $$update public.profiles set is_teacher = true where id = test.uid('student')$$);
select test.cannot('visitor', 'read profiles', $$select * from public.profiles$$);
select test.can('member', 'rename themselves', $$update public.profiles set name = 'Member Two' where id = test.uid('member')$$);
select test.is('a new name reaches the club list', $$select name from public.club_members where email like 'member@%'$$, 'Member Two');
select test.cannot('student', 'appoint a teacher', $$select public.set_teacher('student@walchandsangli.ac.in', 'S', true)$$);
select test.can('admin', 'appoint a teacher', $$select public.set_teacher('student@walchandsangli.ac.in', 'S', true)$$);
select test.is('set_teacher adds the role', $$select is_teacher from public.profiles where email like 'student@%'$$, 'true');
select test.can('admin', 'remove a teacher', $$select public.set_teacher('student@walchandsangli.ac.in', 'S', false)$$);
select test.is('set_teacher removes the role', $$select is_teacher from public.profiles where email like 'student@%'$$, 'false');
select test.can('admin', 'invite a teacher with no account', $$select public.set_teacher('New.Teacher@walchandsangli.ac.in', 'N', true)$$);
select test.is('the invite is stored', $$select count(*) from public.teacher_invites where email = 'new.teacher@walchandsangli.ac.in'$$, '1');
select test.sees('student', 'no teacher invites', $$select count(*) from public.teacher_invites$$, '0');
select test.sees('visitor', 'the user count', $$select public.user_count()$$, '13');

select test.sees('president', 'role club-president', $$select public.my_context() ->> 'role'$$, 'president');
select test.sees('titled', 'role from permission role', $$select public.my_context() ->> 'role'$$, 'president');
select test.sees('member', 'role club-member', $$select public.my_context() ->> 'role'$$, 'club-member');
select test.sees('secretary', 'role club-secretary', $$select public.my_context() ->> 'role'$$, 'club-secretary');
select test.sees('past', 'role user', $$select public.my_context() ->> 'role'$$, 'user');
select test.sees('admin', 'role admin', $$select public.my_context() ->> 'role'$$, 'admin');
select test.sees('teacher', 'role teacher', $$select public.my_context() ->> 'role'$$, 'teacher');
select test.sees('member', 'own membership', $$select public.my_context() -> 'memberships' -> 0 ->> 'club_name'$$, 'Alpha');

-- ------------------------------------------------------------ clubs
select test.sees('visitor', 'all clubs', $$select count(*) from public.clubs$$, '2');
select test.cannot('president', 'create a club', $$insert into public.clubs (name) values ('Gamma')$$);
select test.can('admin', 'create a club', $$insert into public.clubs (name) values ('Gamma')$$);
select test.can('treasurer', 'edit their club', $$update public.clubs set description = 'x' where id = 1$$);
select test.cannot('rival', 'edit another club', $$update public.clubs set description = 'x' where id = 1$$);
select test.cannot('executive', 'edit club details', $$update public.clubs set description = 'x' where id = 1$$);
select test.cannot('past', 'edit the club after their year ended', $$update public.clubs set description = 'x' where id = 1$$);
select test.cannot('president', 'change the member count', $$update public.clubs set member_count = 99 where id = 1$$);
select test.cannot('president', 'delete their club', $$delete from public.clubs where id = 1$$);
select test.can('admin', 'delete a club', $$delete from public.clubs where name = 'Gamma'$$);
select test.can('student', 'like a club', $$insert into public.user_liked_clubs (user_id, club_id) values (test.uid('student'), 1)$$);
select test.cannot('student', 'like for someone else', $$insert into public.user_liked_clubs (user_id, club_id) values (test.uid('member'), 1)$$);
select test.can('teacher', 'follow a club', $$insert into public.teacher_clubs (user_id, club_id) values (test.uid('teacher'), 1)$$);
select test.cannot('student', 'use the teacher list', $$insert into public.teacher_clubs (user_id, club_id) values (test.uid('student'), 1)$$);

-- ------------------------------------------------------------ members
select test.can('visitor', 'see member names', $$select name, role from public.club_members$$);
select test.cannot('visitor', 'see member emails', $$select email from public.club_members$$);
select test.can('secretary', 'add a member', $$insert into public.club_members (club_id, name, email) values (1, 'Student', 'Student@walchandsangli.ac.in')$$);
select test.is('a new member is linked and dated', $$select user_id = test.uid('student') and term_year = '2026-2027' and is_current from public.club_members where email like 'student@%'$$, 'true');
select test.cannot('secretary', 'add the same member twice', $$insert into public.club_members (club_id, name, email) values (1, 'S', 'student@walchandsangli.ac.in')$$);
select test.cannot('secretary', 'appoint an officer', $$insert into public.club_members (club_id, name, email, role) values (1, 'M', 'manager@walchandsangli.ac.in', 'President')$$);
select test.cannot('secretary', 'give officer permissions', $$update public.club_members set permission_role = 'president' where id = test.member('secretary', 1)$$);
select test.cannot('secretary', 'demote the president', $$update public.club_members set role = 'Member' where id = test.member('president', 1)$$);
select test.cannot('secretary', 'hand the president seat to another email', $$update public.club_members set email = 'student2@walchandsangli.ac.in' where id = test.member('president', 1)$$);
select test.can('secretary', 'change a member title', $$update public.club_members set role = 'Designer', board_type = 'executive' where id = test.member('student', 1)$$);
select test.can('president', 'appoint an officer', $$update public.club_members set role = 'Treasurer' where id = test.member('student', 1)$$);
select test.can('president', 'undo the appointment', $$update public.club_members set role = 'Member', board_type = 'member' where id = test.member('student', 1)$$);
select test.cannot('treasurer', 'add a member', $$insert into public.club_members (club_id, name, email) values (1, 'M', 'manager@walchandsangli.ac.in')$$);
select test.cannot('member', 'promote themselves', $$update public.club_members set role = 'President' where id = test.member('member', 1)$$);
select test.cannot('rival', 'add members to another club', $$insert into public.club_members (club_id, name, email) values (1, 'M', 'manager@walchandsangli.ac.in')$$);
select test.cannot('president', 'delete a member row directly', $$delete from public.club_members where club_id = 1$$);
select test.cannot('secretary', 'remove the president', $$select public.remove_club_member(test.member('president', 1))$$);
select test.cannot('rival', 'remove a member of another club', $$select public.remove_club_member(test.member('student', 1))$$);
select test.can('secretary', 'remove a member', $$select public.remove_club_member(test.member('student', 1))$$);
select test.is('the member is gone and the count follows', $$select member_count from public.clubs where id = 1$$, '8');
select test.cannot('secretary', 'promote someone to officer', $$select public.promote_members(1, '[{"email":"member@walchandsangli.ac.in","role":"President","board_type":"main"}]')$$);
select test.cannot('member', 'promote members', $$select public.promote_members(1, '[{"email":"member@walchandsangli.ac.in"}]')$$);
select test.can('secretary', 'bring back a past member', $$select public.promote_members(1, '[{"email":"past@walchandsangli.ac.in","name":"Past","role":"Mentor"}]')$$);
select test.is('the past member is current again', $$select role || '/' || board_type from public.club_members where email like 'past@%' and is_current$$, 'Mentor/executive');
delete from public.club_members where email like 'past@%' and is_current;

-- ------------------------------------------------------------ posts
select test.can('president', 'publish an event', $$insert into public.posts (club_id, type, title, event_date, location, total_sessions) values (1, 'event', 'Hackathon', '2027-01-10', 'Main hall', 2)$$);
select test.is('the author is recorded', $$select author_name || '/' || status from public.posts where title = 'Hackathon'$$, 'President/published');
select test.is('publishing notifies everyone', $$select title || '|' || message from public.notifications where related_id = test.post('Hackathon')$$, 'Alpha • Hackathon|New event scheduled at Main hall on Jan 10');
select test.can('executive', 'write a post', $$insert into public.posts (club_id, type, status, title) values (1, 'post', 'published', 'Exec idea')$$);
select test.is('an executive post waits as a draft', $$select status from public.posts where title = 'Exec idea'$$, 'draft');
select test.cannot('executive', 'publish their own draft', $$update public.posts set status = 'published' where title = 'Exec idea'$$);
select test.can('executive', 'edit their own draft', $$update public.posts set content = 'more' where title = 'Exec idea'$$);
select test.sees('member', 'no drafts', $$select count(*) from public.posts where status = 'draft'$$, '0');
select test.sees('visitor', 'no drafts', $$select count(*) from public.posts where status = 'draft'$$, '0');
select test.sees('secretary', 'drafts to approve', $$select count(*) from public.posts where status = 'draft'$$, '1');
select test.sees('rival', 'no drafts of another club', $$select count(*) from public.posts where status = 'draft'$$, '0');
select test.can('secretary', 'approve a draft', $$update public.posts set status = 'published' where title = 'Exec idea'$$);
select test.is('the approver is recorded', $$select approved_by_name from public.posts where title = 'Exec idea'$$, 'Secretary');
select test.is('approval notifies once', $$select count(*) from public.notifications where related_id = test.post('Exec idea')$$, '1');
select test.cannot('executive', 'edit a published post', $$update public.posts set title = 'x' where title = 'Exec idea'$$);
select test.cannot('member', 'write a post', $$insert into public.posts (club_id, title) values (1, 'x')$$);
select test.cannot('rival', 'post in another club', $$insert into public.posts (club_id, title) values (1, 'x')$$);
select test.cannot('student', 'edit an event', $$update public.posts set title = 'x' where title = 'Hackathon'$$);
select test.cannot('student', 'delete an event', $$delete from public.posts where title = 'Hackathon'$$);
select test.cannot('president', 'fake the author', $$insert into public.posts (club_id, title, author_name) values (1, 'x', 'Someone')$$);
select test.can('president', 'attach a file', $$insert into public.post_attachments (post_id, url) values (test.post('Hackathon'), 'https://x/a.png')$$);
select test.cannot('student', 'attach a file', $$insert into public.post_attachments (post_id, url) values (test.post('Hackathon'), 'https://x/a.png')$$);

select test.can('president', 'publish a private service', $$insert into public.posts (club_id, type, visibility, title) values (1, 'service', 'private', 'Members meet')$$);
select test.sees('visitor', 'no private service', $$select count(*) from public.posts where title = 'Members meet'$$, '0');
select test.sees('student', 'no private service', $$select count(*) from public.posts where title = 'Members meet'$$, '0');
select test.sees('student', 'no notification about it', $$select count(*) from public.notifications where title like '%Members meet'$$, '0');
select test.sees('member', 'the private service', $$select count(*) from public.posts where title = 'Members meet'$$, '1');
select test.sees('member', 'the notification about it', $$select count(*) from public.notifications where title like '%Members meet'$$, '1');
select test.sees('teacher', 'the private service', $$select count(*) from public.posts where title = 'Members meet'$$, '1');
select test.is('a service registers all current members', $$select rsvp_count from public.posts where title = 'Members meet'$$, '8');

-- ------------------------------------------------------------ registrations
select test.can('student', 'register', $$select public.rsvp_to_event(test.post('Hackathon'))$$);
select test.cannot('student', 'register twice', $$select public.rsvp_to_event(test.post('Hackathon'))$$);
select test.can('visitor', 'register with a college email', $$select public.rsvp_to_event(test.post('Hackathon'), 'Guest', 'Guest@walchandsangli.ac.in')$$);
select test.cannot('visitor', 'register with another email', $$select public.rsvp_to_event(test.post('Hackathon'), 'Guest', 'guest@gmail.com')$$);
select test.cannot('visitor', 'register for a private service', $$select public.rsvp_to_event(test.post('Members meet'), 'Guest', 'guest@walchandsangli.ac.in')$$);
select test.cannot('student', 'register for a post that is not an event', $$select public.rsvp_to_event(test.post('Exec idea'))$$);
select test.is('a signed-in person registers as themselves', $$select name from public.event_rsvps where id = test.rsvp('student', 'Hackathon')$$, 'Student');
select test.is('the registration count follows', $$select rsvp_count from public.posts where title = 'Hackathon'$$, '2');
select test.sees('student', 'only their own registration', $$select count(*) from public.event_rsvps$$, '1');
select test.cannot('visitor', 'read registrations', $$select * from public.event_rsvps$$);
select test.sees('treasurer', 'all registrations', $$select count(*) from public.event_rsvps where event_id = test.post('Hackathon')$$, '2');
select test.sees('rival', 'no registrations of another club', $$select count(*) from public.event_rsvps$$, '0');
select test.can('president', 'add a participant', $$insert into public.event_rsvps (event_id, name, email, source) values (test.post('Hackathon'), 'Walk In', 'walkin@walchandsangli.ac.in', 'manual')$$);
select test.cannot('student', 'add a participant', $$insert into public.event_rsvps (event_id, name, email, source) values (test.post('Hackathon'), 'X', 'x@walchandsangli.ac.in', 'manual')$$);
select test.can('president', 'remove a participant', $$delete from public.event_rsvps where email like 'walkin@%'$$);
select test.can('president', 'mark attendance', $$select public.set_attendance(test.rsvp('student', 'Hackathon'), 2, 'present')$$);
select test.sees('student', 'own attendance', $$select status from public.rsvp_attendance$$, 'present');
select test.cannot('student', 'mark attendance', $$select public.set_attendance(test.rsvp('student', 'Hackathon'), 1, 'present')$$);
select test.cannot('president', 'mark a session that does not exist', $$select public.set_attendance(test.rsvp('student', 'Hackathon'), 3, 'present')$$);
select test.can('president', 'reset attendance', $$select public.set_attendance(test.rsvp('student', 'Hackathon'), 2, 'pending')$$);
select test.is('pending leaves no row', $$select count(*) from public.rsvp_attendance$$, '0');
select test.can('student', 'mark interest', $$insert into public.event_interests (event_id, user_id) values (test.post('Hackathon'), test.uid('student'))$$);
select test.cannot('student', 'mark interest in a hidden post', $$insert into public.event_interests (event_id, user_id) values (test.post('Members meet'), test.uid('student'))$$);

-- ------------------------------------------------------------ event manager
select test.cannot('student', 'make themselves event manager', $$select public.set_event_organiser(test.post('Hackathon'), 'student@walchandsangli.ac.in', null)$$);
select test.cannot('manager', 'edit the event before being assigned', $$update public.posts set content = 'x' where title = 'Hackathon'$$);
select test.can('president', 'assign an event manager', $$select public.set_event_organiser(test.post('Hackathon'), 'Manager@walchandsangli.ac.in', 'https://sheet')$$);
select test.can('manager', 'edit the assigned event', $$update public.posts set content = 'x' where title = 'Hackathon'$$);
select test.sees('student', 'no update notice for a text edit', $$select count(*) from public.notifications where user_id = test.uid('student')$$, '0');
select test.can('manager', 'move the assigned event', $$update public.posts set location = 'Lawn' where title = 'Hackathon'$$);
select test.sees('student', 'an update notice when it moves', $$select count(*) from public.notifications where title = 'Alpha • Event Update: Hackathon'$$, '1');
select test.sees('manager', 'the registrations', $$select count(*) from public.event_rsvps$$, '2');
select test.cannot('manager', 'edit other events', $$update public.posts set content = 'x' where title = 'Exec idea'$$);
select test.cannot('manager', 'pass the role on', $$select public.set_event_organiser(test.post('Hackathon'), 'student@walchandsangli.ac.in', null)$$);

-- ------------------------------------------------------------ budget, report, certificates
select test.can('treasurer', 'upload a budget', $$select public.set_budget(test.post('Hackathon'), 'https://b')$$);
select test.cannot('executive', 'upload a budget', $$select public.set_budget(test.post('Hackathon'), 'https://b')$$);
select test.cannot('student', 'upload a budget', $$select public.set_budget(test.post('Hackathon'), 'https://b')$$);
select test.cannot('student', 'verify a budget', $$select public.verify_budget(test.post('Hackathon'))$$);
select test.can('advisor', 'verify a budget', $$select public.verify_budget(test.post('Hackathon'))$$);
select test.is('verification is recorded', $$select budget_verified and budget_verified_by = test.uid('advisor') from public.post_private where post_id = test.post('Hackathon')$$, 'true');
select test.can('treasurer', 'replace the budget', $$select public.set_budget(test.post('Hackathon'), 'https://b2')$$);
select test.is('a new budget needs verifying again', $$select budget_verified from public.post_private where post_id = test.post('Hackathon')$$, 'false');
select test.cannot('president', 'verify a missing budget', $$select public.verify_budget(test.post('Exec idea'))$$);
select test.sees('student', 'no private event details', $$select count(*) from public.post_private$$, '0');
select test.sees('member', 'private details of their club', $$select budget_image from public.post_private where post_id = test.post('Hackathon')$$, 'https://b2');
select test.cannot('president', 'write private details directly', $$update public.post_private set budget_verified = true$$);
select test.can('executive', 'submit a report', $$select public.set_report(test.post('Hackathon'), 'https://r', 'r.pdf')$$);
select test.sees('teacher', 'the report', $$select report_submitted_by_name from public.post_private where report_url is not null$$, 'Executive');
select test.cannot('member', 'delete a report', $$select public.set_report(test.post('Hackathon'), null, null)$$);
select test.cannot('president', 'report on something that is not an event', $$select public.set_report(test.post('Exec idea'), 'https://r', 'r.pdf')$$);
select test.can('president', 'delete a report', $$select public.set_report(test.post('Hackathon'), null, null)$$);
select test.is('a deleted report leaves nothing', $$select num_nonnulls(report_url, report_filename, report_submitted_by, report_submitted_by_name, report_submitted_at) from public.post_private where post_id = test.post('Hackathon')$$, '0');
select test.can('manager', 'save a certificate template', $$select public.set_certificate_template(test.post('Hackathon'), '{"url":"https://t"}')$$);
select test.cannot('treasurer', 'save a certificate template', $$select public.set_certificate_template(test.post('Hackathon'), '{"url":"https://t"}')$$);
select test.can('manager', 'issue a certificate', $$select public.set_certificate(test.rsvp('student', 'Hackathon'), 'https://c')$$);
select test.cannot('student', 'issue a certificate', $$select public.set_certificate(test.rsvp('student', 'Hackathon'), 'https://c')$$);
select test.sees('student', 'the certificate notice', $$select count(*) from public.notifications where title like 'Your Certificate%'$$, '1');

-- ------------------------------------------------------------ tasks
select test.can('executive', 'create a task', $$select public.save_task(null, 1, '{"title":"Posters","assignees":[{"email":"Student@walchandsangli.ac.in","name":"Student"}]}')$$);
select test.is('the task creator is recorded', $$select created_by from public.tasks$$, 'Executive');
select test.sees('student', 'the assignment notice', $$select message from public.notifications where type = 'task'$$, 'You have been assigned a new task: Posters in Alpha');
select test.sees('student', 'the assigned task', $$select count(*) from public.tasks$$, '1');
select test.sees('member', 'club tasks', $$select count(*) from public.tasks$$, '1');
select test.sees('rival', 'no tasks of another club', $$select count(*) from public.tasks$$, '0');
select test.cannot('member', 'create a task', $$select public.save_task(null, 1, '{"title":"x"}')$$);
select test.can('student', 'update the status of an assigned task', $$select public.set_task_status(test.task(), 'completed')$$);
select test.cannot('student', 'rename an assigned task', $$update public.tasks set title = 'x'$$);
select test.cannot('member', 'change a task that is not theirs', $$select public.set_task_status(test.task(), 'pending')$$);
select test.can('president', 'reassign a task', $$select public.save_task((select id from public.tasks), 1, '{"title":"Posters 2","assignees":[{"email":"member@walchandsangli.ac.in"}]}')$$);
select test.sees('student', 'no task once unassigned', $$select count(*) from public.tasks$$, '0');
select test.is('editing keeps fields that were not sent', $$select status from public.tasks$$, 'completed');
select test.cannot('rival', 'move a task into reach by naming their own club', $$select public.save_task(test.task(), 2, '{"title":"x"}')$$);
select test.cannot('rival', 'delete a task of another club', $$delete from public.tasks$$);
select test.can('executive', 'delete a task', $$delete from public.tasks$$);

-- ------------------------------------------------------------ messages, notifications, devices
select test.can('secretary', 'message the club', $$insert into public.club_messages (club_id, title, body) values (1, 'Hi', 'Hello')$$);
select test.is('the sender is recorded', $$select sender_name || '/' || sender_role from public.club_messages$$, 'Secretary/Secretary');
select test.sees('member', 'club messages', $$select count(*) from public.club_messages$$, '1');
select test.sees('student', 'no club messages', $$select count(*) from public.club_messages$$, '0');
select test.cannot('member', 'message the club', $$insert into public.club_messages (club_id, title, body) values (1, 'Hi', 'Hello')$$);
select test.cannot('rival', 'message another club', $$insert into public.club_messages (club_id, title, body) values (1, 'Hi', 'Hello')$$);

select test.cannot('student', 'notify everyone', $$insert into public.notifications (title, message) values ('x', 'x')$$);
select test.cannot('president', 'notify everyone without naming their club', $$insert into public.notifications (title, message) values ('x', 'x')$$);
select test.can('president', 'notify as their club', $$insert into public.notifications (club_id, title, message) values (1, 'Club news', 'x')$$);
select test.cannot('president', 'notify one person directly', $$insert into public.notifications (club_id, user_id, title, message) values (1, test.uid('student'), 'x', 'x')$$);
select test.can('admin', 'notify everyone', $$insert into public.notifications (title, message) values ('Holiday', 'x')$$);
select test.sees('visitor', 'shared notifications', $$select count(*) from public.notifications where title in ('Holiday', 'Club news')$$, '2');
select test.sees('member', 'no notifications of others', $$select count(*) from public.notifications where user_id <> test.uid('member')$$, '0');
select test.can('student', 'mark a notification read', $$insert into public.notification_reads (notification_id, user_id) select id, test.uid('student') from public.notifications where title = 'Holiday'$$);
select test.cannot('student', 'mark read for someone else', $$insert into public.notification_reads (notification_id, user_id) select id, test.uid('member') from public.notifications where title = 'Holiday'$$);
select test.cannot('student', 'delete a notification', $$delete from public.notifications$$);
select test.cannot('advisor', 'delete a notification', $$delete from public.notifications where title = 'Club news'$$);
select test.can('treasurer', 'delete a club notification', $$delete from public.notifications where title = 'Club news'$$);

select test.can('student', 'register a phone', $$select public.register_device('token-1234567890')$$);
select test.can('member', 'take over a shared phone', $$select public.register_device('token-1234567890')$$);
select test.is('a phone belongs to the last person', $$select user_id = test.uid('member') from public.device_tokens$$, 'true');
select test.can('student', 'unregister only their own phone', $$select public.unregister_device('token-1234567890')$$);
select test.is('the other phone stays', $$select count(*) from public.device_tokens$$, '1');
select test.cannot('member', 'read device tokens', $$select * from public.device_tokens$$);
select test.cannot('visitor', 'register a phone', $$select public.register_device('token-1234567890')$$);

-- ------------------------------------------------------------ yearly handover
select test.cannot('executive', 'hand over the club', $$select public.handover_club(1, '2027-2028', 'executive@walchandsangli.ac.in')$$);
select test.cannot('rival', 'hand over another club', $$select public.handover_club(1, '2027-2028', 'rival@walchandsangli.ac.in')$$);
select test.can('president', 'hand over the club', $$select public.handover_club(1, '2027-2028', 'Student@walchandsangli.ac.in', 'member@walchandsangli.ac.in')$$);
select test.is('the new year has the new officers', $$select string_agg(name || ':' || role, ',' order by role) from public.club_members where club_id = 1 and is_current$$, 'Student:President,Member Two:Secretary');
select test.is('the club shows the new year', $$select current_term || '/' || member_count from public.clubs where id = 1$$, '2027-2028/2');
select test.cannot('president', 'manage the club afterwards', $$update public.clubs set description = 'x' where id = 1$$);
select test.can('student', 'manage the club as new president', $$update public.clubs set description = 'x' where id = 1$$);
select test.can('student', 'hand over again in the same year', $$select public.handover_club(1, '2027-2028', 'member@walchandsangli.ac.in')$$);
select test.is('an existing entry is reused', $$select string_agg(email || ':' || role, ',') from public.club_members where club_id = 1 and is_current$$, 'member@walchandsangli.ac.in:President');
select test.can('admin', 'demote a president', $$select public.remove_club_member(test.member('member', 1))$$);
select test.is('a removed president stays as a member', $$select role || '/' || board_type from public.club_members where club_id = 1 and is_current$$, 'Member/member');

-- ------------------------------------------------------------ deleting an account
select test.sees('member', 'club details in their context', $$select (public.my_context() -> 'memberships' -> 0) ?& array['club_image', 'club_slug', 'joined_at']$$, 'true');
select test.cannot('visitor', 'delete an account', $$select test.delete_account('otp', 5)$$);
select test.cannot('manager', 'delete their account without an emailed code', $$select public.delete_my_account()$$);
select test.cannot('manager', 'delete their account with only a password', $$select test.delete_account('password', 5)$$);
select test.cannot('manager', 'delete their account with an old code', $$select test.delete_account('otp', 700)$$);
select test.can('manager', 'delete their account after an emailed code', $$select test.delete_account('otp', 5)$$);
select test.is('the login and profile are gone', $$select (select count(*) from auth.users where email like 'manager@%') + (select count(*) from public.profiles where email like 'manager@%')$$, '0');
select test.is('nobody else is deleted', $$select count(*) from public.profiles$$, '12');
select test.can('secretary', 'delete their account', $$select test.delete_account('otp', 5)$$);
select test.is('their club entries go too', $$select count(*) from public.club_members where email like 'secretary@%'$$, '0');

-- ------------------------------------------------------------ importing members
insert into public.club_members (club_id, name, email, role, board_type, term_year) values
    (2, 'Student', 'student@walchandsangli.ac.in', 'Secretary', 'main', '2026-2027'),
    (2, 'Titled', 'titled@walchandsangli.ac.in', 'Member', 'member', '2026-2027');
create function test.import(who text, rows text) returns jsonb language plpgsql as $$
declare got jsonb;
begin
    perform test.become(who);
    got := public.import_members(2, rows::jsonb);
    perform set_config('role', 'none', true);
    return got;
end $$;
select test.cannot('titled', 'import members', $$select public.import_members(2, '[]')$$);
select test.cannot('president', 'import into another club', $$select public.import_members(2, '[]')$$);
select test.cannot('visitor', 'import members', $$select public.import_members(2, '[]')$$);
select test.is('an import adds, updates and reports bad rows', $$select (r ->> 'added') || '/' || (r ->> 'updated') || '/' || (select string_agg(f ->> 'row', ',') from jsonb_array_elements(r -> 'failed') f)
    from test.import('student', '[
        {"name": "New One", "email": " New.One@walchandsangli.ac.in ", "role": "Designer", "board_type": "Executive", "joined_at": "2025-06-01"},
        {"name": "Titled", "email": "titled@walchandsangli.ac.in", "role": "Writer"},
        {"name": "No Role", "email": "norole@walchandsangli.ac.in"},
        {"name": "Outsider", "email": "x@gmail.com", "role": "Member"},
        {"name": "Bad Board", "email": "bad@walchandsangli.ac.in", "role": "Member", "board_type": "core"},
        {"name": "New Head", "email": "head@walchandsangli.ac.in", "role": "President", "board_type": "main"},
        {"name": "Rival", "email": "rival@walchandsangli.ac.in", "role": "Member", "board_type": "member"}]') r$$, '1/2/3,4,5,6');
select test.is('an imported member is complete', $$select role || '/' || board_type || '/' || term_year || '/' || joined_at::date from public.club_members where email = 'new.one@walchandsangli.ac.in'$$, 'Designer/executive/2026-2027/2025-06-01');
update public.profiles set profile_image = 'https://x/me.png' where email like 'manager2@%' or email like 'teacher@%';
select test.can('rival', 'add someone who has an account', $$insert into public.club_members (club_id, name, email) values (2, 'Typed Name', 'teacher@walchandsangli.ac.in')$$);
select test.is('they appear with their profile name and photo', $$select name || '/' || profile_image from public.club_members where email like 'teacher@%'$$, 'Teacher/https://x/me.png');
select test.is('a plain member row does not demote the president', $$select role || '/' || board_type from public.club_members where club_id = 2 and email like 'rival@%'$$, 'President/main');
select test.is('a president may import officers', $$select test.import('rival', '[{"name": "T", "email": "treasurer2@walchandsangli.ac.in", "role": "Treasurer", "board_type": "main"}]') ->> 'added'$$, '1');

-- ------------------------------------------------------------ messages to all presidents
select test.can('student', 'message all presidents', $$insert into public.club_messages (title, body) values ('To presidents', 'Hi')$$);
select test.is('the sender and their role are recorded', $$select sender_name || '/' || sender_role from public.club_messages where club_id is null$$, 'Student/Secretary');
select test.sees('student', 'the message they sent', $$select count(*) from public.club_messages where club_id is null$$, '1');
select test.sees('rival', 'messages to all presidents', $$select count(*) from public.club_messages where club_id is null$$, '1');
select test.sees('admin', 'messages to all presidents', $$select count(*) from public.club_messages where club_id is null$$, '1');
select test.sees('titled', 'no messages to all presidents', $$select count(*) from public.club_messages where club_id is null$$, '0');
select test.cannot('past', 'message all presidents', $$insert into public.club_messages (title, body) values ('x', 'x')$$);
select test.cannot('visitor', 'read messages', $$select * from public.club_messages$$);

-- ------------------------------------------------------------ safety net
select test.is('every table has row rules switched on', $$select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity$$, '0');
select test.is('server functions can use every table', $$select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not has_table_privilege('service_role', oid, 'select, insert, update, delete')$$, '0');
select test.is('visitors can write to no table', $$select count(*) from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public' and privilege_type <> 'SELECT'$$, '0');
select test.is('visitors can call only three functions', $$select string_agg(proname, ',' order by proname) from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('anon', oid, 'execute')$$, 'can_sign_up,rsvp_to_event,user_count');
select test.is('privileged functions pin their search path', $$select count(*) from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and prosecdef and not coalesce(proconfig::text like '%search_path=%', false)$$, '0');
commit;
\o

select name as failed, detail from test.results where not passed order by n;
select count(*) filter (where passed) || ' of ' || count(*) || ' access checks passed' as summary from test.results;
do $$ begin if exists (select 1 from test.results where not passed) then raise exception 'access checks failed'; end if; end $$;
