import { createClient } from '@supabase/supabase-js';

// Both values are public. The database's access rules decide what each person can do.
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. See .env.example.');
}

export const supabase = createClient(url, key, {
  auth: { detectSessionInUrl: false },
});

// Used to check an emailed code or a password without signing the page in,
// so a half-finished sign-up or password reset never looks like a login.
export const verifier = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'verifier' },
});
