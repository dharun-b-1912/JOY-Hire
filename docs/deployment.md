# JOY Hire: running and deploying

## Parts
- Next.js app (this repository), hosted on Hostinger at https://joyhire.joyindia.in as a Node.js 22 app.
- Supabase project `pfubogygtpfleigqnkqt`: database, sign-in, file storage and edge functions. There is **one** database: a local copy of the app changes live data.

## Run locally
Put these two public values in `.env.local`, then `npm install` and `npm run dev`:

```
NEXT_PUBLIC_SUPABASE_URL=https://pfubogygtpfleigqnkqt.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key from Supabase>
```

Never put the service key or database password in this repository or on this machine.

## Check before deploying
```
npm test
npx tsc --noEmit
npm run build
```
Database tests are the files in `tests/db`. Each runs in the Supabase SQL editor, keeps nothing, and succeeds when it ends with `..._TESTS_PASSED`.

## Deploy
1. Apply any new file in `supabase/migrations` first. Make only additive changes, so the running app keeps working.
2. Deploy changed folders in `supabase/functions`.
3. Zip the commit (`git archive --format=zip -o ../joyhire-deploy.zip main`) and deploy it to the website in Hostinger (build script `build`, npm). The two variables above are set in the website's environment.

## Daily reminder emails
A job runs at 08:00 India time and calls the `daily-reminders` function. It sends nothing until these are added in Supabase → Edge Functions → Secrets (enter them there yourself; do not paste them into chat or code):

| Secret | Meaning |
|---|---|
| `SMTP_HOST` | Mail server, for example the one your email provider gives |
| `SMTP_USER` | The sending mailbox |
| `SMTP_PASS` | Its password or app password |
| `MAIL_FROM` | Optional sender name and address |
| `APP_URL` | Optional, if the site address changes |

The server must accept port 465 (SSL). Super Admins, Management and HR Managers each get the items their role may see, at most once a day. To stop it: run `select cron.unschedule('daily-reminders');` in the SQL editor.

`supabase/functions/daily-reminders` holds copies of `src/lib/reminders.ts` and `follow-ups.ts`; a unit test fails if they drift.

## Not built (need outside accounts)
Automatic WhatsApp messages, Exotel calling and the JOY People payroll link. WhatsApp links on the follow-up screen open the chat for you to send.

## Still to set up
- Confirm Supabase backups for your plan, and try a restore once.
- Turn on leaked-password protection in Supabase Auth.
