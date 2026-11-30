import { randomUUID } from "node:crypto";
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
import { demoClub, demoEnrollments, demoGroups, demoStudents } from "./seed";

interface Data {
  clubs: Club[];
  groups: Group[];
  students: Student[];
  enrollments: Enrollment[];
  cancellations: Cancellation[];
  makeups: Makeup[];
  waitlist: WaitlistEntry[];
  conversations: Conversation[];
  outbox: OutboxMessage[];
}

const clone = <T>(v: T): T => structuredClone(v);

/** Datos en memoria. Se pierden al reiniciar el servidor. */
export class MemoryStore implements Store {
  private d: Data;

  constructor(data?: Partial<Data>) {
    this.d = {
      clubs: [clone(demoClub)],
      groups: clone(demoGroups),
      students: clone(demoStudents),
      enrollments: clone(demoEnrollments),
      cancellations: [],
      makeups: [],
      waitlist: [],
      conversations: [],
      outbox: [],
      ...data,
    };
  }

  async getClub(clubId: string) {
    return clone(this.d.clubs.find((c) => c.id === clubId) ?? null);
  }
  async getClubByWhatsappNumber(phoneNumberId: string) {
    return clone(this.d.clubs.find((c) => c.whatsapp_phone_number_id === phoneNumberId) ?? null);
  }

  async listGroups(clubId: string) {
    return clone(this.d.groups.filter((g) => g.club_id === clubId));
  }
  async listStudents(clubId: string) {
    return clone(this.d.students.filter((s) => s.club_id === clubId));
  }
  async findStudentsByPhone(clubId: string, phone: string) {
    return clone(this.d.students.filter((s) => s.club_id === clubId && s.phone === phone));
  }
  async listEnrollments(clubId: string) {
    return clone(this.d.enrollments.filter((e) => e.club_id === clubId && e.active));
  }

  async listCancellations(clubId: string, fromDate: string) {
    return clone(this.d.cancellations.filter((c) => c.club_id === clubId && c.date >= fromDate));
  }
  async addCancellation(c: Omit<Cancellation, "id" | "created_at">) {
    const row: Cancellation = { ...c, id: randomUUID(), created_at: new Date().toISOString() };
    this.d.cancellations.push(row);
    return clone(row);
  }

  async listMakeups(clubId: string) {
    return clone(this.d.makeups.filter((m) => m.club_id === clubId));
  }
  async addMakeups(items: Omit<Makeup, "id">[]) {
    const rows = items.map((m) => ({ ...m, id: randomUUID() }));
    this.d.makeups.push(...rows);
    return clone(rows);
  }
  async updateMakeup(id: string, patch: Partial<Makeup>) {
    const m = this.d.makeups.find((x) => x.id === id);
    if (m) Object.assign(m, patch);
  }

  async listWaitlist(clubId: string) {
    return clone(this.d.waitlist.filter((w) => w.club_id === clubId));
  }
  async addWaitlistEntry(e: Omit<WaitlistEntry, "id" | "created_at">) {
    const row: WaitlistEntry = { ...e, id: randomUUID(), created_at: new Date().toISOString() };
    this.d.waitlist.push(row);
    return clone(row);
  }
  async updateWaitlistEntry(id: string, patch: Partial<WaitlistEntry>) {
    const w = this.d.waitlist.find((x) => x.id === id);
    if (w) Object.assign(w, patch);
  }

  async getLatestConversation(clubId: string, phone: string) {
    const list = this.d.conversations
      .filter((c) => c.club_id === clubId && c.phone === phone)
      .sort((a, b) => b.started_at.localeCompare(a.started_at));
    return clone(list[0] ?? null);
  }
  async createConversation(c: Omit<Conversation, "id">) {
    const row: Conversation = { ...clone(c), id: randomUUID() };
    this.d.conversations.push(row);
    return clone(row);
  }
  async updateConversation(id: string, patch: Partial<Conversation>) {
    const c = this.d.conversations.find((x) => x.id === id);
    if (c) Object.assign(c, clone(patch));
  }
  async listConversations(clubId: string, opts: { needsHuman?: boolean; limit?: number } = {}) {
    return clone(
      this.d.conversations
        .filter((c) => c.club_id === clubId && (opts.needsHuman === undefined || c.needs_human === opts.needsHuman))
        .sort((a, b) => b.last_message_at.localeCompare(a.last_message_at))
        .slice(0, opts.limit ?? 50),
    );
  }

  async addOutbox(o: Omit<OutboxMessage, "id" | "created_at">) {
    const row: OutboxMessage = { ...o, id: randomUUID(), created_at: new Date().toISOString() };
    this.d.outbox.push(row);
    return clone(row);
  }
  async updateOutbox(id: string, patch: Partial<OutboxMessage>) {
    const o = this.d.outbox.find((x) => x.id === id);
    if (o) Object.assign(o, patch);
  }
  async listOutbox(clubId: string, opts: { phone?: string; since?: string; limit?: number } = {}) {
    return clone(
      this.d.outbox
        .filter(
          (o) =>
            o.club_id === clubId &&
            (!opts.phone || o.phone === opts.phone) &&
            (!opts.since || o.created_at > opts.since),
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, opts.limit ?? 50),
    );
  }
}
