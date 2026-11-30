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

type New<T> = Omit<T, "id" | "created_at">;

/**
 * Acceso a datos. Hay dos implementaciones:
 * - MemoryStore: datos de ejemplo en memoria, para probar sin configurar nada.
 * - SupabaseStore: la base de datos real.
 */
export interface Store {
  getClub(clubId: string): Promise<Club | null>;
  getClubByWhatsappNumber(phoneNumberId: string): Promise<Club | null>;

  listGroups(clubId: string): Promise<Group[]>;
  listStudents(clubId: string): Promise<Student[]>;
  findStudentsByPhone(clubId: string, phone: string): Promise<Student[]>;
  /** Solo inscripciones activas */
  listEnrollments(clubId: string): Promise<Enrollment[]>;

  listCancellations(clubId: string, fromDate: string): Promise<Cancellation[]>;
  addCancellation(c: New<Cancellation>): Promise<Cancellation>;

  listMakeups(clubId: string): Promise<Makeup[]>;
  addMakeups(items: Omit<Makeup, "id">[]): Promise<Makeup[]>;
  updateMakeup(id: string, patch: Partial<Omit<Makeup, "id" | "club_id">>): Promise<void>;

  listWaitlist(clubId: string): Promise<WaitlistEntry[]>;
  addWaitlistEntry(e: New<WaitlistEntry>): Promise<WaitlistEntry>;
  updateWaitlistEntry(id: string, patch: Partial<Pick<WaitlistEntry, "status" | "notes">>): Promise<void>;

  getLatestConversation(clubId: string, phone: string): Promise<Conversation | null>;
  createConversation(c: Omit<Conversation, "id">): Promise<Conversation>;
  updateConversation(
    id: string,
    patch: Partial<Pick<Conversation, "messages" | "last_message_at" | "needs_human" | "handoff_reason" | "contact_name">>,
  ): Promise<void>;
  listConversations(clubId: string, opts?: { needsHuman?: boolean; limit?: number }): Promise<Conversation[]>;

  addOutbox(o: New<OutboxMessage>): Promise<OutboxMessage>;
  updateOutbox(id: string, patch: Partial<Pick<OutboxMessage, "status" | "error">>): Promise<void>;
  listOutbox(clubId: string, opts?: { phone?: string; since?: string; limit?: number }): Promise<OutboxMessage[]>;
}
