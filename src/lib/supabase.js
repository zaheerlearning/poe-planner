import { createClient } from '@supabase/supabase-js';

/**
 * Supabase client. Reads the project URL + anon key from build-time env:
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
 *
 * A placeholder URL is used if env is missing so the app still builds and
 * renders the sign-in screen; real auth/data calls only succeed once the
 * project is wired. The anon key is safe in the browser — Row Level Security
 * is what protects the data.
 */
const url = import.meta.env.VITE_SUPABASE_URL || 'https://placeholder.supabase.co';
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'placeholder-anon-key';

export const isConfigured = Boolean(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
);

export const supabase = createClient(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});
