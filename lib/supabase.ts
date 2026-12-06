import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Set at build time. Without them the app runs as a local demo.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;
export const isShared = supabase !== null;
