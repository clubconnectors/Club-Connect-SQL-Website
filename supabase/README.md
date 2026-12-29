# ClubConnect on Supabase

The database that will replace the Express and MySQL server. The website's login uses it. Its other pages, and the app, still use the Express server until they are moved over.

- `migrations/`: tables, then access rules, then functions. Run in order on an empty Supabase project.
- `tests/run.sh`: checks what a visitor, student, member, each officer, event manager, teacher and admin can and cannot do. It needs only a local Postgres 15 or newer and creates and removes its own database.

## Deploying

The Supabase project is connected to this repository. Pushing a new file in `migrations/` to `main` applies it there. Never edit a migration that has already been applied; add a new one.

## Things to know when writing client code

- Visitors cannot read `email` or `user_id` from `club_members`, so list the columns instead of using `select('*')`.
- Do not send fields the database fills in: author, approver, sender, creator, year, counts. A save that includes them is refused.
- `my_context()` returns the signed-in person's profile, roles and clubs.
- Actions with more than one step are functions, for example `rsvp_to_event`, `save_task`, `handover_club`, `set_budget`.
- What each club role may do is defined once, in `private.my_clubs()`.

## Login

- `src/lib/account.ts` in the website holds every login action. Sign-up, password reset, password change and account deletion all use a 6-digit code sent by email.
- Supabase settings this depends on, under Authentication: custom SMTP on, `{{ .Token }}` in the "Confirm sign up" and "Magic link or OTP" templates, OTP length 6, OTP expiration 600, and "Require current password when updating" off.

## First admin

No signup becomes admin automatically. After signing up, run this in the Supabase SQL editor:

```sql
update public.profiles set is_admin = true where email = 'you@walchandsangli.ac.in';
```
