import { createClient } from "@/utils/supabase/server";

export async function requireSignedInPlayUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.is_anonymous || user.app_metadata?.provider === "anonymous") {
    return { supabase, user: null as null };
  }

  return { supabase, user };
}