import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { Store } from "../store/types";
import type { Club, Student } from "../types";
import { LEVEL_LABEL, SPORT_LABEL } from "../types";
import { formatDate, weekdayName, type Now } from "../dates";
import { bookMakeup, DomainError, groupOccupancy, makeupOptions } from "../domain";

export interface ToolContext {
  store: Store;
  club: Club;
  /** Teléfono de quien escribe (solo dígitos) */
  phone: string;
  conversationId: string;
  now: Now;
}

const sport = z.enum(["padel", "tenis"]);
const level = z.enum(["iniciacion", "intermedio", "avanzado", "competicion"]);
const audience = z.enum(["adultos", "infantil"]);

interface ToolDef<S extends z.ZodObject> {
  name: string;
  description: string;
  schema: S;
  run: (input: z.infer<S>, ctx: ToolContext) => Promise<unknown>;
}

const tool = <S extends z.ZodObject>(def: ToolDef<S>) => def;

const sessionView = (s: { group: { id: string; name: string; start_time: string; coach_name: string | null }; date: string; free_spots: number }) => ({
  grupo_id: s.group.id,
  grupo: s.group.name,
  fecha: s.date,
  dia: formatDate(s.date),
  hora: s.group.start_time,
  profesor: s.group.coach_name,
  plazas_libres: s.free_spots,
});

async function studentsOfCaller(ctx: ToolContext): Promise<Student[]> {
  return ctx.store.findStudentsByPhone(ctx.club.id, ctx.phone);
}

const TOOLS = [
  tool({
    name: "ver_grupos",
    description:
      "Lista los grupos de la escuela con día, hora, nivel, profesor, precio y plazas fijas libres. Úsala para orientar a interesados o responder dudas de horarios. Los filtros son opcionales.",
    schema: z.object({
      deporte: sport.optional(),
      nivel: level.optional(),
      publico: audience.optional().describe("adultos o infantil"),
    }),
    run: async (input, ctx) => {
      const rows = await groupOccupancy(ctx.store, ctx.club.id);
      return rows
        .filter(({ group: g }) =>
          (!input.deporte || g.sport === input.deporte) &&
          (!input.nivel || g.level === input.nivel) &&
          (!input.publico || g.audience === input.publico))
        .map(({ group: g, free }) => ({
          grupo_id: g.id,
          nombre: g.name,
          deporte: SPORT_LABEL[g.sport],
          nivel: LEVEL_LABEL[g.level],
          publico: g.audience,
          dia: weekdayName(g.weekday),
          hora: g.start_time,
          duracion_min: g.duration_min,
          profesor: g.coach_name,
          precio_mes_eur: g.monthly_price_eur,
          plazas_libres: free,
        }));
    },
  }),

  tool({
    name: "mi_ficha",
    description:
      "Devuelve los alumnos asociados al teléfono de quien escribe, sus grupos y sus recuperaciones pendientes o reservadas. Si la lista está vacía, quien escribe no es alumno todavía.",
    schema: z.object({}),
    run: async (_input, ctx) => {
      const students = await studentsOfCaller(ctx);
      if (students.length === 0) return { alumnos: [] };
      const [groups, enrollments, makeups] = await Promise.all([
        ctx.store.listGroups(ctx.club.id),
        ctx.store.listEnrollments(ctx.club.id),
        ctx.store.listMakeups(ctx.club.id),
      ]);
      const groupName = (id: string | null) => groups.find((g) => g.id === id)?.name ?? "?";
      return {
        alumnos: students.map((s) => ({
          alumno_id: s.id,
          nombre: s.full_name,
          tutor: s.guardian_name,
          deporte: SPORT_LABEL[s.sport],
          nivel: LEVEL_LABEL[s.level],
          grupos: enrollments
            .filter((e) => e.student_id === s.id)
            .map((e) => groups.find((g) => g.id === e.group_id))
            .filter((g) => !!g)
            .map((g) => ({ grupo_id: g.id, nombre: g.name, dia: weekdayName(g.weekday), hora: g.start_time })),
          recuperaciones: makeups
            .filter((m) => m.student_id === s.id && (m.status === "pendiente" || m.status === "reservada"))
            .filter((m) => m.status === "reservada" || m.expires_on >= ctx.now.date)
            .map((m) => ({
              recuperacion_id: m.id,
              estado: m.status,
              clase_cancelada: `${groupName(m.origin_group_id)}, ${formatDate(m.origin_date)}`,
              caduca: formatDate(m.expires_on),
              reservada_en: m.booked_date ? `${groupName(m.booked_group_id)}, ${formatDate(m.booked_date)}` : null,
            })),
        })),
      };
    },
  }),

  tool({
    name: "huecos_recuperacion",
    description:
      "Para una recuperación pendiente, devuelve las clases de los próximos 14 días (mismo deporte, nivel y edad) con hueco libre y dentro del plazo.",
    schema: z.object({ recuperacion_id: z.string() }),
    run: async (input, ctx) => {
      const students = await studentsOfCaller(ctx);
      const makeup = (await ctx.store.listMakeups(ctx.club.id)).find(
        (m) => m.id === input.recuperacion_id && students.some((s) => s.id === m.student_id),
      );
      if (!makeup) throw new DomainError("No encuentro esa recuperación para este teléfono.");
      if (makeup.status !== "pendiente") throw new DomainError(`Esa recuperación ya está ${makeup.status}.`);
      const options = await makeupOptions(ctx.store, ctx.club.id, makeup, ctx.now);
      return { caduca: formatDate(makeup.expires_on), opciones: options.map(sessionView) };
    },
  }),

  tool({
    name: "reservar_recuperacion",
    description:
      "Reserva una recuperación en una clase concreta. Úsala solo después de que la persona haya elegido la clase. grupo_id y fecha (YYYY-MM-DD) deben venir de huecos_recuperacion.",
    schema: z.object({
      recuperacion_id: z.string(),
      grupo_id: z.string(),
      fecha: z.string().describe("YYYY-MM-DD"),
    }),
    run: async (input, ctx) => {
      const students = await studentsOfCaller(ctx);
      const { session } = await bookMakeup(ctx.store, {
        clubId: ctx.club.id,
        makeupId: input.recuperacion_id,
        groupId: input.grupo_id,
        date: input.fecha,
        allowedStudentIds: students.map((s) => s.id),
        now: ctx.now,
      });
      return { reservada: true, clase: sessionView(session), pista: session.group.court };
    },
  }),

  tool({
    name: "apuntar_lista_espera",
    description:
      "Apunta a una persona interesada en la lista de espera. Se guarda con el teléfono de quien escribe. Coordinación le contactará cuando haya plaza.",
    schema: z.object({
      nombre_alumno: z.string().min(2),
      deporte: sport,
      nivel: level.describe("Si no lo sabe, iniciacion"),
      publico: audience,
      disponibilidad: z.string().describe("Días y horas que le vienen bien, en palabras de la persona"),
      grupo_preferido_id: z.string().optional().describe("Si ha elegido un grupo concreto de ver_grupos"),
      notas: z.string().optional().describe("Edad del niño, experiencia previa, etc."),
    }),
    run: async (input, ctx) => {
      const groups = await ctx.store.listGroups(ctx.club.id);
      const preferred = input.grupo_preferido_id && groups.some((g) => g.id === input.grupo_preferido_id)
        ? input.grupo_preferido_id
        : null;
      const existing = (await ctx.store.listWaitlist(ctx.club.id)).find(
        (w) => w.phone === ctx.phone && w.name.toLowerCase() === input.nombre_alumno.toLowerCase() && w.status === "esperando",
      );
      if (existing) return { apuntado: true, ya_estaba: true };
      await ctx.store.addWaitlistEntry({
        club_id: ctx.club.id,
        name: input.nombre_alumno,
        phone: ctx.phone,
        sport: input.deporte,
        level: input.nivel,
        audience: input.publico,
        availability: input.disponibilidad,
        preferred_group_id: preferred,
        notes: input.notas ?? null,
        status: "esperando",
      });
      return { apuntado: true };
    },
  }),

  tool({
    name: "pasar_a_humano",
    description:
      "Avisa a coordinación para que una persona continúe la conversación. A partir de aquí el asistente deja de responder en este chat hasta que coordinación lo marque como resuelto.",
    schema: z.object({ motivo: z.string().describe("Resumen breve para coordinación: quién es y qué necesita") }),
    run: async (input, ctx) => {
      await ctx.store.updateConversation(ctx.conversationId, { needs_human: true, handoff_reason: input.motivo });
      return { avisado: true };
    },
  }),
];

/** Definiciones para la API de Claude, generadas a partir de los esquemas Zod. */
export const toolDefinitions: Anthropic.Beta.BetaTool[] = TOOLS.map((t) => {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(t.schema) as Record<string, unknown>;
  return {
    name: t.name,
    description: t.description,
    input_schema: schema as Anthropic.Beta.BetaTool.InputSchema,
  };
});

/** Ejecuta una herramienta. Nunca lanza: los errores vuelven al modelo como texto. */
export async function runTool(
  name: string,
  input: unknown,
  ctx: ToolContext,
): Promise<{ content: string; isError: boolean }> {
  const def = TOOLS.find((t) => t.name === name);
  if (!def) return { content: `Herramienta desconocida: ${name}`, isError: true };
  const parsed = def.schema.safeParse(input ?? {});
  if (!parsed.success) {
    return { content: `Parámetros no válidos: ${z.prettifyError(parsed.error)}`, isError: true };
  }
  try {
    // El tipo exacto de cada herramienta se pierde al meterlas en un array.
    const result = await (def.run as (i: unknown, c: ToolContext) => Promise<unknown>)(parsed.data, ctx);
    return { content: JSON.stringify(result), isError: false };
  } catch (err) {
    if (err instanceof DomainError) return { content: err.message, isError: true };
    console.error(`[agent] error en ${name}`, err);
    return { content: "Error interno al consultar los datos. Ofrece pasar con coordinación.", isError: true };
  }
}
