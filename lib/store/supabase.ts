import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Store } from "./types";
import type {
  Cancellation,
  Club,
  Conversation,
  Enrollment,
  Group,
  Makeup,
  OutboxMessage,
  Student,
  WaitlistEntry,
} from "../types";

function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Supabase: ${res.error.message}`);
  return res.data as T;
}

/** Postgres devuelve numeric como texto; lo pasamos a número. */
function toGroup(row: Group): Group {
  return { ...row, monthly_price_eur: row.monthly_price_eur === null ? null : Number(row.monthly_price_eur) };
}

/**
 * Implementación sobre Supabase. Solo se usa en el servidor con la service
 * role key, así que todas las consultas filtran por club_id explícitamente.
 */
export class SupabaseStore implements Store {
  private db: SupabaseClient;

  constructor(url: string, serviceRoleKey: string) {
    this.db = createClient(url, serviceRoleKey, { auth: { persistSession: false } });
  }

  async getClub(clubId: string) {
    return must(await this.db.from("clubs").select("*").eq("id", clubId).maybeSingle()) as Club | null;
  }
  async getClubByWhatsappNumber(phoneNumberId: string) {
    return must(
      await this.db.from("clubs").select("*").eq("whatsapp_phone_number_id", phoneNumberId).maybeSingle(),
    ) as Club | null;
  }

  async listGroups(clubId: string) {
    const rows = must(await this.db.from("groups").select("*").eq("club_id", clubId).order("weekday").order("start_time"));
    return (rows as Group[]).map(toGroup);
  }
  async listStudents(clubId: string) {
    return must(await this.db.from("students").select("*").eq("club_id", clubId).order("full_name")) as Student[];
  }
  async findStudentsByPhone(clubId: string, phone: string) {
    return must(await this.db.from("students").select("*").eq("club_id", clubId).eq("phone", phone)) as Student[];
  }
  async listEnrollments(clubId: string) {
    return must(await this.db.from("enrollments").select("*").eq("club_id", clubId).eq("active", true)) as Enrollment[];
  }

  async listCancellations(clubId: string, fromDate: string) {
    return must(
      await this.db.from("cancellations").select("*").eq("club_id", clubId).gte("date", fromDate),
    ) as Cancellation[];
  }
  async addCancellation(c: Omit<Cancellation, "id" | "created_at">) {
    return must(await this.db.from("cancellations").insert(c).select().single()) as Cancellation;
  }

  async listMakeups(clubId: string) {
    return must(await this.db.from("makeups").select("*").eq("club_id", clubId)) as Makeup[];
  }
  async addMakeups(items: Omit<Makeup, "id">[]) {
    if (items.length === 0) return [];
    return must(await this.db.from("makeups").insert(items).select()) as Makeup[];
  }
  async updateMakeup(id: string, patch: Partial<Makeup>) {
    must(await this.db.from("makeups").update(patch).eq("id", id));
  }

  async listWaitlist(clubId: string) {
    return must(
      await this.db.from("waitlist").select("*").eq("club_id", clubId).order("created_at"),
    ) as WaitlistEntry[];
  }
  async addWaitlistEntry(e: Omit<WaitlistEntry, "id" | "created_at">) {
    return must(await this.db.from("waitlist").insert(e).select().single()) as WaitlistEntry;
  }
  async updateWaitlistEntry(id: string, patch: Partial<WaitlistEntry>) {
    must(await this.db.from("waitlist").update(patch).eq("id", id));
  }

  async getLatestConversation(clubId: string, phone: string) {
    return must(
      await this.db
        .from("conversations")
        .select("*")
        .eq("club_id", clubId)
        .eq("phone", phone)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ) as Conversation | null;
  }
  async createConversation(c: Omit<Conversation, "id">) {
    return must(await this.db.from("conversations").insert(c).select().single()) as Conversation;
  }
  async updateConversation(id: string, patch: Partial<Conversation>) {
    must(await this.db.from("conversations").update(patch).eq("id", id));
  }
  async listConversations(clubId: string, opts: { needsHuman?: boolean; limit?: number } = {}) {
    let q = this.db.from("conversations").select("*").eq("club_id", clubId);
    if (opts.needsHuman !== undefined) q = q.eq("needs_human", opts.needsHuman);
    return must(await q.order("last_message_at", { ascending: false }).limit(opts.limit ?? 50)) as Conversation[];
  }

  async addOutbox(o: Omit<OutboxMessage, "id" | "created_at">) {
    return must(await this.db.from("outbox").insert(o).select().single()) as OutboxMessage;
  }
  async updateOutbox(id: string, patch: Partial<OutboxMessage>) {
    must(await this.db.from("outbox").update(patch).eq("id", id));
  }
  async listOutbox(clubId: string, opts: { phone?: string; since?: string; limit?: number } = {}) {
    let q = this.db.from("outbox").select("*").eq("club_id", clubId);
    if (opts.phone) q = q.eq("phone", opts.phone);
    if (opts.since) q = q.gt("created_at", opts.since);
    return must(await q.order("created_at", { ascending: false }).limit(opts.limit ?? 50)) as OutboxMessage[];
  }
}
