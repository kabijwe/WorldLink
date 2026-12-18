# Automatic daily FA report card email

Every morning at 8:00 (Nepal time) each field assistant gets an email with their report card for yesterday, this month and the FY so far. Each card covers installations, 6G, tickets, field visits, ASD, splicing, drop wire and ART. The numbers use the same data and rules as **Admin › FA report cards** in `aop-dashboard.html`.

## One-time setup (about 15 minutes)

1. **Email addresses.** In the dashboard, open Admin › FA report cards, click each FA's name, type their email and press **Save email**. Only FAs with an email get one.
2. **Email service.** Create a free account at resend.com and add an API key. To send from your own address, verify your domain in Resend. Otherwise the emails come from `onboarding@resend.dev` and can only go to your own Resend login email, which is fine for testing.
3. **Deploy the function.** Install the Supabase CLI, then in this repo run:
   ```
   supabase login
   supabase link --project-ref fzdjlqbepokbnubfjyni
   supabase functions deploy fa-daily-report --no-verify-jwt
   ```
4. **Secrets.** In Supabase › Edge Functions › Secrets, add:
   - `RESEND_API_KEY`: the key from step 2
   - `MAIL_FROM`: for example `NBU-6 Dashboard <reports@your-domain>`
   - `CRON_SECRET`: any long random text
5. **Schedule.** Open `supabase/fa-daily-email.sql`, put your `CRON_SECRET` in it and run it in the SQL Editor. It runs the function every day at 02:15 UTC, which is 08:00 in Nepal.
6. **Test.** In the SQL Editor run the `select net.http_post(...)` line from that file once. Admin › FA report cards then shows "Last sent …".

The function reads the dashboard data with the service role key, which stays on Supabase. It writes only `lastRun` and `lastSent` into the `fa-mail` record.
