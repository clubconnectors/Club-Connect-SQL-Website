-- Accounts are for college addresses only, except the ones listed here.
-- The list is filled in the SQL editor and not in this file, because this repository is public:
--   insert into private.allowed_emails (email, is_admin) values ('someone@example.com', true);

create table private.allowed_emails (
    email    text primary key check (email = lower(trim(email))),
    is_admin boolean not null default false -- becomes an admin on signing up
);
revoke all on private.allowed_emails from public, anon, authenticated;

create function public.can_sign_up(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
    select coalesce(lower(trim(p_email)) ~ '^[^@\s]+@walchandsangli\.ac\.in$', false)
        or exists (select 1 from private.allowed_emails where email = lower(trim(p_email)))
$$;
grant execute on function public.can_sign_up(text) to anon, authenticated;

create or replace function private.check_account_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if tg_op = 'UPDATE' then
        if lower(new.email) is distinct from lower(old.email) then
            raise exception 'The email of an account cannot be changed.';
        end if;
    elsif not public.can_sign_up(new.email) then
        raise exception 'Only @walchandsangli.ac.in email addresses are allowed.';
    end if;
    return new;
end $$;

create or replace function private.create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
    v_email text := lower(new.email);
    v_meta  jsonb := coalesce(new.raw_user_meta_data, '{}');
begin
    if new.email_confirmed_at is null then
        return new;
    end if;
    insert into public.profiles (id, email, name, profile_image, is_teacher, is_admin)
    values (new.id, v_email,
            left(coalesce(nullif(trim(v_meta ->> 'full_name'), ''), nullif(trim(v_meta ->> 'name'), ''),
                          split_part(v_email, '@', 1)), 255),
            coalesce(v_meta ->> 'avatar_url', ''),
            exists (select 1 from public.teacher_invites i where i.email = v_email),
            exists (select 1 from private.allowed_emails a where a.email = v_email and a.is_admin))
    on conflict (id) do nothing;
    if found then
        delete from public.teacher_invites where email = v_email;
        update public.club_members set user_id = new.id where email = v_email;
        update public.event_rsvps  set user_id = new.id where email = v_email;
    end if;
    return new;
end $$;
