import { MemoryStore } from "./memory";
import { SupabaseStore } from "./supabase";
import { DEMO_CLUB_ID } from "./seed";
import type { Store } from "./types";

export type { Store } from "./types";

// Un único store por proceso. En desarrollo Next recarga módulos, así que lo
// guardamos en globalThis para que los datos en memoria no se pierdan.
const g = globalThis as unknown as { __store?: Store };

export function getStore(): Store {
  if (!g.__store) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    g.__store = url && key ? new SupabaseStore(url, key) : new MemoryStore();
  }
  return g.__store;
}

export function usingDemoData(): boolean {
  return !(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/** Club que gestiona el panel. Con datos de ejemplo, el club demo. */
export function panelClubId(): string {
  return process.env.CLUB_ID || DEMO_CLUB_ID;
}
