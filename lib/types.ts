// Tipos del dominio. Los nombres de campo coinciden con las columnas de la
// base de datos (snake_case) para no tener que traducirlos en cada consulta.

export type Sport = "padel" | "tenis";
export type Level = "iniciacion" | "intermedio" | "avanzado" | "competicion";
export type Audience = "adultos" | "infantil";

export interface Club {
  id: string;
  name: string;
  /** Información que el agente puede contar: dirección, precios, normas... */
  info: string;
  /** ID del número de WhatsApp Business (lo da Meta) para enrutar mensajes. */
  whatsapp_phone_number_id: string | null;
  /** Días que tiene un alumno para usar una recuperación. */
  makeup_valid_days: number;
}

export interface Group {
  id: string;
  club_id: string;
  name: string;
  sport: Sport;
  level: Level;
  audience: Audience;
  /** 1 = lunes ... 7 = domingo */
  weekday: number;
  /** "HH:MM" en hora de Madrid */
  start_time: string;
  duration_min: number;
  court: string | null;
  coach_name: string | null;
  capacity: number;
  monthly_price_eur: number | null;
  active: boolean;
}

export interface Student {
  id: string;
  club_id: string;
  full_name: string;
  /** Solo dígitos, con prefijo de país: 34600111222 */
  phone: string;
  guardian_name: string | null;
  sport: Sport;
  level: Level;
  notes: string | null;
}

export interface Enrollment {
  id: string;
  club_id: string;
  student_id: string;
  group_id: string;
  active: boolean;
}

export interface Cancellation {
  id: string;
  club_id: string;
  group_id: string;
  /** "YYYY-MM-DD" */
  date: string;
  reason: string;
  created_at: string;
}

export type MakeupStatus = "pendiente" | "reservada" | "usada" | "caducada";

export interface Makeup {
  id: string;
  club_id: string;
  student_id: string;
  origin_group_id: string;
  origin_date: string;
  expires_on: string;
  status: MakeupStatus;
  booked_group_id: string | null;
  booked_date: string | null;
}

export type WaitlistStatus = "esperando" | "avisado" | "inscrito" | "descartado";

export interface WaitlistEntry {
  id: string;
  club_id: string;
  name: string;
  phone: string;
  sport: Sport;
  level: Level;
  audience: Audience;
  availability: string;
  preferred_group_id: string | null;
  notes: string | null;
  status: WaitlistStatus;
  created_at: string;
}

export interface Conversation {
  id: string;
  club_id: string;
  phone: string;
  contact_name: string | null;
  /**
   * Transcripción completa en formato de la API de Claude. Solo se añaden
   * mensajes al final (nunca se editan los anteriores).
   */
  messages: unknown[];
  needs_human: boolean;
  handoff_reason: string | null;
  started_at: string;
  last_message_at: string;
}

export type OutboxStatus = "pendiente" | "enviado" | "simulado" | "error";

export interface OutboxMessage {
  id: string;
  club_id: string;
  phone: string;
  kind: "cancelacion" | "lista_espera" | "respuesta";
  text: string;
  status: OutboxStatus;
  error: string | null;
  created_at: string;
}

/** Una clase concreta: un grupo en una fecha. */
export interface Session {
  group: Group;
  date: string;
  cancelled: boolean;
  enrolled: number;
  makeups_booked: number;
  free_spots: number;
}

export const LEVEL_LABEL: Record<Level, string> = {
  iniciacion: "Iniciación",
  intermedio: "Intermedio",
  avanzado: "Avanzado",
  competicion: "Competición",
};

export const SPORT_LABEL: Record<Sport, string> = { padel: "Pádel", tenis: "Tenis" };
