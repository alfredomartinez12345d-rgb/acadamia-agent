import type { Store } from "./store/types";
import type { Club, Group, Makeup, OutboxMessage, Session, Student, WaitlistEntry } from "./types";
import { LEVEL_LABEL, SPORT_LABEL } from "./types";
import { addDays, formatDate, isoWeekday, isValidDate, type Now } from "./dates";

/** Envía (o simula) un mensaje y lo registra en la bandeja de salida. */
export type Notify = (msg: { club: Club; phone: string; kind: OutboxMessage["kind"]; text: string }) => Promise<void>;

export const SESSION_LOOKAHEAD_DAYS = 14;

export function describeGroup(g: Group): string {
  const coach = g.coach_name ? `, con ${g.coach_name}` : "";
  return `${g.name} (${SPORT_LABEL[g.sport]} ${LEVEL_LABEL[g.level].toLowerCase()}, ${g.audience}${coach})`;
}

/**
 * Clases concretas en los próximos días con sus plazas libres.
 * Las clases de hoy que ya han empezado no se incluyen.
 */
export async function upcomingSessions(
  store: Store,
  clubId: string,
  now: Now,
  days = SESSION_LOOKAHEAD_DAYS,
): Promise<Session[]> {
  const [groups, enrollments, cancellations, makeups] = await Promise.all([
    store.listGroups(clubId),
    store.listEnrollments(clubId),
    store.listCancellations(clubId, now.date),
    store.listMakeups(clubId),
  ]);

  const enrolledByGroup = new Map<string, number>();
  for (const e of enrollments) enrolledByGroup.set(e.group_id, (enrolledByGroup.get(e.group_id) ?? 0) + 1);
  const cancelled = new Set(cancellations.map((c) => `${c.group_id}|${c.date}`));
  const bookedBySession = new Map<string, number>();
  for (const m of makeups) {
    if (m.status === "reservada" && m.booked_group_id && m.booked_date) {
      const k = `${m.booked_group_id}|${m.booked_date}`;
      bookedBySession.set(k, (bookedBySession.get(k) ?? 0) + 1);
    }
  }

  const sessions: Session[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(now.date, i);
    const weekday = isoWeekday(date);
    for (const group of groups) {
      if (!group.active || group.weekday !== weekday) continue;
      if (i === 0 && group.start_time <= now.time) continue;
      const key = `${group.id}|${date}`;
      const enrolled = enrolledByGroup.get(group.id) ?? 0;
      const makeupsBooked = bookedBySession.get(key) ?? 0;
      const isCancelled = cancelled.has(key);
      sessions.push({
        group,
        date,
        cancelled: isCancelled,
        enrolled,
        makeups_booked: makeupsBooked,
        free_spots: isCancelled ? 0 : Math.max(0, group.capacity - enrolled - makeupsBooked),
      });
    }
  }
  return sessions.sort((a, b) => (a.date + a.group.start_time).localeCompare(b.date + b.group.start_time));
}

/** Plazas fijas libres por grupo (para altas nuevas, no recuperaciones). */
export async function groupOccupancy(store: Store, clubId: string) {
  const [groups, enrollments] = await Promise.all([store.listGroups(clubId), store.listEnrollments(clubId)]);
  return groups
    .filter((g) => g.active)
    .map((group) => {
      const enrolled = enrollments.filter((e) => e.group_id === group.id).length;
      return { group, enrolled, free: Math.max(0, group.capacity - enrolled) };
    });
}

/** Marca como caducadas las recuperaciones pendientes vencidas. */
export async function expireMakeups(store: Store, clubId: string, now: Now): Promise<void> {
  const makeups = await store.listMakeups(clubId);
  await Promise.all(
    makeups
      .filter((m) => m.status === "pendiente" && m.expires_on < now.date)
      .map((m) => store.updateMakeup(m.id, { status: "caducada" })),
  );
}

export class DomainError extends Error {}

/**
 * Cancela una clase (por lluvia, pista ocupada...). Crea una recuperación para
 * cada alumno inscrito y les avisa por WhatsApp.
 */
export async function cancelSession(
  store: Store,
  notify: Notify,
  args: { clubId: string; groupId: string; date: string; reason: string; now: Now },
): Promise<{ notified: number }> {
  const { clubId, groupId, date, reason, now } = args;
  if (!isValidDate(date)) throw new DomainError("Fecha no válida.");
  if (date < now.date) throw new DomainError("No se puede cancelar una clase pasada.");
  const [club, groups, enrollments, students, cancellations] = await Promise.all([
    store.getClub(clubId),
    store.listGroups(clubId),
    store.listEnrollments(clubId),
    store.listStudents(clubId),
    store.listCancellations(clubId, date),
  ]);
  const group = groups.find((g) => g.id === groupId);
  if (!club || !group) throw new DomainError("Grupo no encontrado.");
  if (group.weekday !== isoWeekday(date)) throw new DomainError("Ese grupo no tiene clase ese día.");
  if (cancellations.some((c) => c.group_id === groupId && c.date === date)) {
    throw new DomainError("Esa clase ya está cancelada.");
  }

  await store.addCancellation({ club_id: clubId, group_id: groupId, date, reason });

  const enrolledStudents = enrollments
    .filter((e) => e.group_id === groupId)
    .map((e) => students.find((s) => s.id === e.student_id))
    .filter((s): s is Student => !!s);

  const expires = addDays(date, club.makeup_valid_days);
  await store.addMakeups(
    enrolledStudents.map((s) => ({
      club_id: clubId,
      student_id: s.id,
      origin_group_id: groupId,
      origin_date: date,
      expires_on: expires,
      status: "pendiente" as const,
      booked_group_id: null,
      booked_date: null,
    })),
  );

  for (const s of enrolledStudents) {
    const who = s.guardian_name ? `${s.guardian_name.split(" ")[0]}, la clase de ${s.full_name.split(" ")[0]}` : `${s.full_name.split(" ")[0]}, tu clase`;
    await notify({
      club,
      phone: s.phone,
      kind: "cancelacion",
      text:
        `Hola ${who} de ${group.name} del ${formatDate(date)} a las ${group.start_time} queda cancelada (${reason}). ` +
        `Tienes una recuperación hasta el ${formatDate(expires)}. Responde a este mensaje y te buscamos hueco.`,
    });
  }
  return { notified: enrolledStudents.length };
}

/** Entradas de la lista de espera que encajan con un grupo. */
export function waitlistMatches(group: Group, entries: WaitlistEntry[]): WaitlistEntry[] {
  return entries.filter(
    (w) =>
      w.status === "esperando" &&
      (w.preferred_group_id === group.id ||
        (w.preferred_group_id === null &&
          w.sport === group.sport &&
          w.level === group.level &&
          w.audience === group.audience)),
  );
}

/** Avisa a la lista de espera de que hay plaza en un grupo. */
export async function notifyWaitlistForGroup(
  store: Store,
  notify: Notify,
  args: { clubId: string; groupId: string; max?: number },
): Promise<{ notified: number }> {
  const [club, occupancy, waitlist] = await Promise.all([
    store.getClub(args.clubId),
    groupOccupancy(store, args.clubId),
    store.listWaitlist(args.clubId),
  ]);
  const row = occupancy.find((o) => o.group.id === args.groupId);
  if (!club || !row) throw new DomainError("Grupo no encontrado.");
  if (row.free === 0) throw new DomainError("Ese grupo no tiene plazas libres.");

  const { group } = row;
  const targets = waitlistMatches(group, waitlist).slice(0, args.max ?? row.free);
  for (const w of targets) {
    await notify({
      club,
      phone: w.phone,
      kind: "lista_espera",
      text:
        `Hola ${w.name.split(" ")[0]}, se ha quedado libre una plaza en ${group.name} ` +
        `(${["lunes", "martes", "miércoles", "jueves", "viernes", "sábados", "domingos"][group.weekday - 1]} a las ${group.start_time}). ` +
        `Si te interesa, responde a este mensaje y coordinación te confirma la plaza.`,
    });
    await store.updateWaitlistEntry(w.id, { status: "avisado" });
  }
  return { notified: targets.length };
}

/** Clases disponibles para recuperar una clase concreta. */
export async function makeupOptions(
  store: Store,
  clubId: string,
  makeup: Makeup,
  now: Now,
): Promise<Session[]> {
  const [groups, enrollments] = await Promise.all([store.listGroups(clubId), store.listEnrollments(clubId)]);
  const origin = groups.find((g) => g.id === makeup.origin_group_id);
  if (!origin) return [];
  const ownGroups = new Set(enrollments.filter((e) => e.student_id === makeup.student_id).map((e) => e.group_id));
  // Clases donde este alumno ya tiene otra recuperación reservada
  const alreadyBooked = new Set(
    (await store.listMakeups(clubId))
      .filter((m) => m.student_id === makeup.student_id && m.status === "reservada")
      .map((m) => `${m.booked_group_id}|${m.booked_date}`),
  );
  const sessions = await upcomingSessions(store, clubId, now);
  return sessions.filter(
    (s) =>
      !s.cancelled &&
      s.free_spots > 0 &&
      s.date <= makeup.expires_on &&
      !ownGroups.has(s.group.id) &&
      !alreadyBooked.has(`${s.group.id}|${s.date}`) &&
      s.group.sport === origin.sport &&
      s.group.level === origin.level &&
      s.group.audience === origin.audience,
  );
}

/** Reserva una recuperación en una clase concreta, comprobando todas las reglas. */
export async function bookMakeup(
  store: Store,
  args: { clubId: string; makeupId: string; groupId: string; date: string; allowedStudentIds: string[]; now: Now },
): Promise<{ makeup: Makeup; session: Session }> {
  const makeups = await store.listMakeups(args.clubId);
  const makeup = makeups.find((m) => m.id === args.makeupId);
  if (!makeup || !args.allowedStudentIds.includes(makeup.student_id)) {
    throw new DomainError("No encuentro esa recuperación para este teléfono.");
  }
  if (makeup.status !== "pendiente") throw new DomainError(`Esa recuperación ya está ${makeup.status}.`);
  if (makeup.expires_on < args.now.date) throw new DomainError("Esa recuperación ha caducado.");

  const options = await makeupOptions(store, args.clubId, makeup, args.now);
  const session = options.find((s) => s.group.id === args.groupId && s.date === args.date);
  if (!session) {
    throw new DomainError("Esa clase no está disponible para esta recuperación (sin hueco, otro nivel o fuera de plazo).");
  }
  // Nota: entre la comprobación y la escritura otra persona podría coger la
  // última plaza. Con pocos alumnos es improbable; en Supabase se puede
  // blindar con una función SQL que bloquee la fila.
  await store.updateMakeup(makeup.id, { status: "reservada", booked_group_id: args.groupId, booked_date: args.date });
  return { makeup: { ...makeup, status: "reservada", booked_group_id: args.groupId, booked_date: args.date }, session };
}
