# Supabase setup — sign-in (email + Google) with admin approval

Do these once in your own Supabase + Google accounts. I (Claude) build all the
app code; these steps wire up the parts only you can, with your accounts.

## 1. Create the project
1. supabase.com -> New project. Pick a name and a strong database password.
2. When it's ready: Project Settings -> API. Copy two values:
   - Project URL  (https://xxxx.supabase.co)
   - anon public key
   You'll paste these into the app's env later (`VITE_SUPABASE_URL`,
   `VITE_SUPABASE_ANON_KEY`). The anon key is safe to ship in the browser —
   Row Level Security is what protects the data.

## 2. Load the schema
1. SQL editor -> New query.
2. Paste the entire contents of `supabase/schema.sql` and Run.
   This creates profiles / plans / plan_versions, the approval gate, and all
   the security policies.

## 3. Enable email sign-in
Authentication -> Providers -> Email: make sure it's enabled.
(You can leave "Confirm email" on for extra safety; the approval gate is
separate from email confirmation.)

## 4. Enable Google sign-in
First create Google credentials:
1. Google Cloud Console -> APIs & Services -> OAuth consent screen.
   - User type: External. Fill app name + your support email. Save.
2. Credentials -> Create credentials -> OAuth client ID -> Web application.
   - Authorized redirect URI:
     https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback
     (YOUR_PROJECT_REF is the xxxx from your Project URL.)
   - Create, then copy the Client ID and Client secret.
Then in Supabase:
3. Authentication -> Providers -> Google -> enable, paste Client ID + secret,
   Save.

## 5. Set the app URLs
Authentication -> URL Configuration:
- Site URL: your deployed app URL (e.g. https://your-app.netlify.app)
- Additional redirect URLs: add http://localhost:5173 (for local dev) and any
  other origins you'll use.

## 6. Make yourself the admin
Sign up once in the app (or on the Supabase Auth page) with your email.
Then SQL editor -> run:

    update public.profiles
      set role = 'admin', status = 'approved'
      where email = 'YOUR_EMAIL_HERE';

You are now the gatekeeper.

## 7. Give Claude the env values
Send me the Project URL and anon key (or set them yourself):

    VITE_SUPABASE_URL=https://xxxx.supabase.co
    VITE_SUPABASE_ANON_KEY=eyJ...

I'll wire the frontend to them. After that the live Google flow is verified on
your real project (it can't be tested from the build sandbox).

## Approving people later
- Quick way: Table editor -> profiles -> set a user's `status` to `approved`.
- Nicer way: the in-app admin panel I'll add — approve from your phone.
