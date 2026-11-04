import { createClient } from "@supabase/supabase-js";

const publicEnv = import.meta.env as ImportMetaEnv & {
  readonly NEXT_PUBLIC_SUPABASE_URL?: string;
  readonly NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
};

const supabaseUrl = publicEnv.VITE_SUPABASE_URL?.trim() || publicEnv.NEXT_PUBLIC_SUPABASE_URL?.trim();
const supabaseKey =
  publicEnv.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

export const supabaseAuthConfigured = Boolean(supabaseUrl && supabaseKey);

export const supabase = supabaseAuthConfigured
  ? createClient(supabaseUrl!, supabaseKey!, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
      },
    })
  : null;
