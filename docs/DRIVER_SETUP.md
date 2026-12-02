# Driver tools setup (one time, ~20 minutes)

The driver screens are at `/driver` on the website (bookmark it on your phone, or use Share > Add to Home Screen). They need a free Supabase project. Nothing secret is stored in this repo.

## 1. Create the database

1. Sign up at supabase.com and create a project (free plan). Pick the US East region.
2. Open **SQL Editor**, paste the whole file `supabase/migrations/20261202000001_driver_tools.sql`, and click **Run**.

## 2. Add yourself as the only driver

1. **Authentication > Users > Add user > Create new user**: enter your email, tick **Auto confirm**.
2. In **SQL Editor**, run (with your email):
   ```sql
   insert into public.drivers (user_id, name)
   select id, 'Kal' from auth.users where email = 'YOUR-EMAIL';
   ```
3. **Authentication > Sign In / Providers**: turn **off** "Allow new users to sign up". Only accounts you add can sign in.
4. **Authentication > URL Configuration**: set Site URL to `https://kalekidana.github.io/dc-metro-black-car/driver/` and add the same to Redirect URLs.
5. **Authentication > Emails > Magic Link** template: make sure it includes the code, e.g. add `Your code: {{ .Token }}` above the link. Then you can either type the code or tap the link.

## 3. Connect the website

1. In Supabase **Project Settings > API**, copy the **Project URL** and the **anon / publishable key** (NOT the service_role / secret key).
2. On GitHub: repo **Settings > Secrets and variables > Actions > New repository secret**:
   - `SUPABASE_URL` = the Project URL
   - `SUPABASE_ANON_KEY` = the anon key
3. Re-run the **Deploy to GitHub Pages** workflow (Actions tab), or push any commit.
4. Open `/driver` on your phone, enter your email, and sign in with the code.

## 4. Email receipts (optional)

Without this, **Email receipt** opens your phone's mail app with the receipt filled in. To send automatically:

1. Create a Resend account (free tier) and **verify a domain you own** — Resend can only email customers from a verified domain, not from Gmail.
2. Install the Supabase CLI, then from this repo:
   ```sh
   supabase login
   supabase link --project-ref YOUR-PROJECT-REF
   supabase secrets set RESEND_API_KEY=re_xxx RECEIPT_FROM="DC Metro Black Car <receipts@your-domain.com>" RECEIPT_BCC=amariahva@gmail.com
   supabase functions deploy send-receipt
   ```
3. On GitHub: **Settings > Secrets and variables > Actions > Variables > New repository variable**: `RECEIPT_EMAIL` = `edge`. Redeploy.

## 5. Keep your records safe

- Trips can't be deleted (cancel instead); keep them at least 3 years.
- The free Supabase plan **pauses a project after about a week with no use** (you can restore it from the dashboard) and **has no automatic backups**. Once a month, open **Earnings > Download full backup** and keep the files (JSON + CSV) in Google Drive or similar.
- Each January, update the IRS mileage rate on the Earnings tab.
- Before an inspection, open the **Inspector** tab once while you have signal; it then works offline.
- GPS miles only count while the driver screen is open; the app keeps the screen awake during a trip. You can always correct miles before ending a trip.
