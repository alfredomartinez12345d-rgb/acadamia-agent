import type { Club, Enrollment, Group, Student } from "../types";

// Datos de ejemplo para probar sin base de datos. Club, alumnos y teléfonos
// son inventados.

export const DEMO_CLUB_ID = "00000000-0000-0000-0000-000000000001";

export const demoClub: Club = {
  id: DEMO_CLUB_ID,
  name: "Club Demo Pádel & Tenis",
  whatsapp_phone_number_id: null,
  makeup_valid_days: 30,
  info: `Dirección: Calle del Ejemplo 12, Madrid.
Horario de recepción: lunes a viernes de 9:00 a 21:00, sábados de 9:00 a 14:00.
Escuela de pádel y tenis para adultos y niños (desde 5 años).
Grupos de máximo 4 alumnos en pádel y 6 en tenis, una hora por semana.
Precio orientativo: 45 €/mes adultos, 40 €/mes infantil. Matrícula: 20 € (una vez).
Clase de prueba gratuita para alumnos nuevos, sujeta a hueco en un grupo de su nivel.
Recuperaciones: si el club cancela una clase (lluvia, pista no disponible...), el alumno puede recuperarla en otro grupo de su mismo deporte, nivel y edad durante los 30 días siguientes, si hay hueco. Las faltas del alumno no se recuperan.
Material: el club presta palas y raquetas en las clases de iniciación.
Pagos: domiciliación mensual. Para cambios de pago o bajas, habla con coordinación.`,
};

const g = (
  id: string,
  name: string,
  sport: Group["sport"],
  level: Group["level"],
  audience: Group["audience"],
  weekday: number,
  start_time: string,
  coach_name: string,
  capacity: number,
  court: string,
): Group => ({
  id,
  club_id: DEMO_CLUB_ID,
  name,
  sport,
  level,
  audience,
  weekday,
  start_time,
  duration_min: 60,
  court,
  coach_name,
  capacity,
  monthly_price_eur: audience === "infantil" ? 40 : 45,
  active: true,
});

export const demoGroups: Group[] = [
  g("g-padel-ini-l", "Pádel iniciación lunes", "padel", "iniciacion", "adultos", 1, "19:00", "Lucía", 4, "Pista 1"),
  g("g-padel-ini-j", "Pádel iniciación jueves", "padel", "iniciacion", "adultos", 4, "20:00", "Lucía", 4, "Pista 2"),
  g("g-padel-int-m", "Pádel intermedio martes", "padel", "intermedio", "adultos", 2, "20:00", "Marcos", 4, "Pista 1"),
  g("g-padel-int-s", "Pádel intermedio sábado", "padel", "intermedio", "adultos", 6, "10:00", "Marcos", 4, "Pista 3"),
  g("g-padel-inf-x", "Pádel infantil miércoles", "padel", "iniciacion", "infantil", 3, "17:30", "Lucía", 4, "Pista 2"),
  g("g-tenis-inf-m", "Tenis infantil martes", "tenis", "iniciacion", "infantil", 2, "17:30", "Javier", 6, "Pista tenis 1"),
  g("g-tenis-inf-j", "Tenis infantil jueves", "tenis", "iniciacion", "infantil", 4, "17:30", "Javier", 6, "Pista tenis 1"),
  g("g-tenis-adu-v", "Tenis adultos viernes", "tenis", "intermedio", "adultos", 5, "19:00", "Javier", 6, "Pista tenis 2"),
];

const s = (
  id: string,
  full_name: string,
  phone: string,
  sport: Student["sport"],
  level: Student["level"],
  guardian_name: string | null = null,
): Student => ({ id, club_id: DEMO_CLUB_ID, full_name, phone, guardian_name, sport, level, notes: null });

export const demoStudents: Student[] = [
  s("s-ana", "Ana García", "34600000001", "padel", "intermedio"),
  s("s-pedro", "Pedro López", "34600000002", "padel", "intermedio"),
  s("s-marta", "Marta Ruiz", "34600000003", "padel", "intermedio"),
  s("s-luis", "Luis Fernández", "34600000004", "padel", "iniciacion"),
  s("s-carmen", "Carmen Díaz", "34600000005", "padel", "iniciacion"),
  // Dos hermanos con el mismo teléfono (el de su madre)
  s("s-hugo", "Hugo Martín", "34600000006", "tenis", "iniciacion", "Elena Martín"),
  s("s-lola", "Lola Martín", "34600000006", "tenis", "iniciacion", "Elena Martín"),
  s("s-dani", "Daniel Sánchez", "34600000007", "tenis", "iniciacion", "Raúl Sánchez"),
  s("s-irene", "Irene Gómez", "34600000008", "tenis", "intermedio"),
];

const e = (student_id: string, group_id: string): Enrollment => ({
  id: `e-${student_id}-${group_id}`,
  club_id: DEMO_CLUB_ID,
  student_id,
  group_id,
  active: true,
});

export const demoEnrollments: Enrollment[] = [
  e("s-ana", "g-padel-int-m"),
  e("s-pedro", "g-padel-int-m"),
  e("s-marta", "g-padel-int-m"),
  e("s-marta", "g-padel-int-s"),
  e("s-luis", "g-padel-ini-l"),
  e("s-carmen", "g-padel-ini-l"),
  e("s-hugo", "g-tenis-inf-m"),
  e("s-lola", "g-tenis-inf-m"),
  e("s-dani", "g-tenis-inf-j"),
  e("s-irene", "g-tenis-adu-v"),
];
