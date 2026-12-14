"use server";

import { createClient } from "@/utils/supabase/server";

export async function fetchPlayMemesByIdsAction(
  ids: string[]
): Promise<{ id: string; url: string }[]> {
  const unique = [...new Set(ids.map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("images")
    .select("id, url")
    .in("id", unique)
    .eq("is_common_use", true);

  if (error) {
    console.error("fetchPlayMemesByIdsAction:", error.message);
    return [];
  }

  const byId = Object.fromEntries(
    (data ?? []).map((row) => [row.id, row.url] as const)
  );

  return unique
    .filter((id) => byId[id])
    .map((id) => ({ id, url: byId[id]! }));
}