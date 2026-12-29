# ClubConnect on Supabase

The database that will replace the Express and MySQL server. The whole website uses it. The app still uses the Express server until it is moved over. Emails and push notifications are not connected yet.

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

## Website code

- `src/lib/dbService.ts` holds every read and write the pages make. `src/lib/downloads.ts` builds the Excel and PDF files in the browser.
- An update or delete that the access rules block changes nothing and gives no error, so the functions check that a row came back.
- `club_messages.club_id` is empty for messages between presidents of all clubs.
- The unread count refreshes on load, on focus and every two minutes.

## Login

- `src/lib/account.ts` in the website holds every login action. Sign-up, password reset, password change and account deletion all use a 6-digit code sent by email.
- Supabase settings this depends on, under Authentication: custom SMTP on, `{{ .Token }}` in the "Confirm sign up" and "Magic link or OTP" templates, OTP length 6, OTP expiration 600, and "Require current password when updating" off.

## Who can sign up

College addresses, and any address listed in `private.allowed_emails`. Add one in the Supabase SQL editor before that person signs up. With `true` they become an admin:

```sql
insert into private.allowed_emails (email, is_admin) values ('someone@example.com', true);
```

## First admin

Use the line above, or make an existing account an admin:

```sql
update public.profiles set is_admin = true where email = 'you@walchandsangli.ac.in';
```
