import { createBrowserClient } from "@supabase/ssr";

import { getSupabasePublicEnv } from "@/utils/supabase/env";

export function createClient() {
  const supabaseEnv = getSupabasePublicEnv();
  if (!supabaseEnv) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL / ANON_KEY for browser client."
    );
  }
  return createBrowserClient(supabaseEnv.url, supabaseEnv.key);
}