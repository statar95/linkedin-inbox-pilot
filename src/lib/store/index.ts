import { hasSupabase } from "../config";
import { fileStore } from "./file";
import { supabaseStore } from "./supabase";
import type { Store } from "./types";

/** Supabase when configured, otherwise a local JSON file (mock mode). */
export function getStore(): Store {
  return hasSupabase() ? supabaseStore : fileStore;
}

export type { Store } from "./types";
