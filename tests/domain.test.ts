import { describe, expect, it } from "vitest";
import { MemoryStore } from "../lib/store/memory";
import { DEMO_CLUB_ID } from "../lib/store/seed";
import {
  bookMakeup,
  cancelSession,
  DomainError,
  expireMakeups,
  makeupOptions,
  notifyWaitlistForGroup,
  upcomingSessions,
  type Notify,
} from "../lib/domain";
import { addDays, isoWeekday, nowInMadrid, type Now } from "../lib/dates";

// Martes 1 de diciembre de 2026, 9:00 en Madrid.
const NOW: Now = { date: "2026-12-01", time: "09:00", iso: "2026-12-01T08:00:00.000Z" };

function setup() {
  const store = new MemoryStore();
  const sent: { phone: string; kind: string; text: string }[] = [];
  const notify: Notify = async ({ phone, kind, text }) => {
    sent.push({ phone, kind, text });
  };
  return { store, sent, notify };
}

describe("fechas", () => {
  it("calcula el día de la semana (1 = lunes)", () => {
    expect(isoWeekday("2026-11-30")).toBe(1);
    expect(isoWeekday("2026-12-01")).toBe(2);
    expect(isoWeekday("2026-12-06")).toBe(7);
  });
  it("convierte a hora de Madrid, también con cambio de día", () => {
    expect(nowInMadrid(new Date("2026-12-01T23:30:00Z"))).toMatchObject({ date: "2026-12-02", time: "00:30" });
    expect(nowInMadrid(new Date("2026-07-01T22:30:00Z"))).toMatchObject({ date: "2026-07-02", time: "00:30" });
  });
});

describe("próximas clases", () => {
  it("incluye las clases de los próximos días con sus plazas libres", async () => {
    const { store } = setup();
    const sessions = await upcomingSessions(store, DEMO_CLUB_ID, NOW, 7);
    const tuesday = sessions.find((s) => s.group.id === "g-padel-int-m" && s.date === "2026-12-01");
    expect(tuesday).toMatchObject({ enrolled: 3, free_spots: 1, cancelled: false });
    // 8 grupos, uno por semana cada uno
    expect(sessions).toHaveLength(8);
  });

  it("no incluye clases de hoy que ya han empezado", async () => {
    const { store } = setup();
    const late = { ...NOW, time: "20:30" };
    const sessions = await upcomingSessions(store, DEMO_CLUB_ID, late, 7);
    expect(sessions.some((s) => s.group.id === "g-padel-int-m" && s.date === "2026-12-01")).toBe(false);
  });
});

describe("cancelar clase", () => {
  it("crea recuperaciones y avisa a cada alumno inscrito", async () => {
    const { store, sent, notify } = setup();
    const res = await cancelSession(store, notify, {
      clubId: DEMO_CLUB_ID, groupId: "g-padel-int-m", date: "2026-12-01", reason: "lluvia", now: NOW,
    });
    expect(res.notified).toBe(3);
    expect(sent.map((s) => s.phone).sort()).toEqual(["34600000001", "34600000002", "34600000003"]);
    expect(sent[0].text).toContain("lluvia");

    const makeups = await store.listMakeups(DEMO_CLUB_ID);
    expect(makeups).toHaveLength(3);
    expect(makeups[0]).toMatchObject({ status: "pendiente", expires_on: addDays("2026-12-01", 30) });

    const sessions = await upcomingSessions(store, DEMO_CLUB_ID, NOW, 7);
    const s = sessions.find((x) => x.group.id === "g-padel-int-m" && x.date === "2026-12-01");
    expect(s).toMatchObject({ cancelled: true, free_spots: 0 });
  });

  it("a los padres les habla de la clase de su hijo", async () => {
    const { store, sent, notify } = setup();
    await cancelSession(store, notify, {
      clubId: DEMO_CLUB_ID, groupId: "g-tenis-inf-m", date: "2026-12-01", reason: "lluvia", now: NOW,
    });
    // Hugo y Lola comparten el teléfono de su madre: dos avisos, uno por hijo
    expect(sent).toHaveLength(2);
    expect(sent[0].text).toMatch(/^Hola Elena, la clase de (Hugo|Lola)/);
  });

  it("rechaza fechas pasadas, días sin clase y cancelar dos veces", async () => {
    const { store, notify } = setup();
    const base = { clubId: DEMO_CLUB_ID, groupId: "g-padel-int-m", reason: "lluvia", now: NOW };
    await expect(cancelSession(store, notify, { ...base, date: "2026-11-24" })).rejects.toThrow(DomainError);
    await expect(cancelSession(store, notify, { ...base, date: "2026-12-02" })).rejects.toThrow(/no tiene clase/);
    await cancelSession(store, notify, { ...base, date: "2026-12-08" });
    await expect(cancelSession(store, notify, { ...base, date: "2026-12-08" })).rejects.toThrow(/ya está cancelada/);
  });
});

describe("recuperaciones", () => {
  async function withMakeup() {
    const ctx = setup();
    await cancelSession(ctx.store, ctx.notify, {
      clubId: DEMO_CLUB_ID, groupId: "g-padel-int-m", date: "2026-12-01", reason: "lluvia", now: NOW,
    });
    const makeups = await ctx.store.listMakeups(DEMO_CLUB_ID);
    const ana = makeups.find((m) => m.student_id === "s-ana")!;
    const pedro = makeups.find((m) => m.student_id === "s-pedro")!;
    return { ...ctx, ana, pedro };
  }

  it("ofrece solo clases del mismo deporte, nivel y edad, con hueco y que no sean suyas", async () => {
    const { store, ana } = await withMakeup();
    const options = await makeupOptions(store, DEMO_CLUB_ID, ana, NOW);
    expect(options.length).toBeGreaterThan(0);
    for (const o of options) {
      expect(o.group.id).toBe("g-padel-int-s"); // el único otro grupo de pádel intermedio adultos
      expect(o.free_spots).toBeGreaterThan(0);
    }
  });

  it("no ofrece a Marta su propio grupo del sábado", async () => {
    const { store } = await withMakeup();
    const marta = (await store.listMakeups(DEMO_CLUB_ID)).find((m) => m.student_id === "s-marta")!;
    expect(await makeupOptions(store, DEMO_CLUB_ID, marta, NOW)).toHaveLength(0);
  });

  it("reserva, ocupa la plaza y no deja reservar dos veces", async () => {
    const { store, ana } = await withMakeup();
    const args = { clubId: DEMO_CLUB_ID, groupId: "g-padel-int-s", date: "2026-12-05", now: NOW };
    await bookMakeup(store, { ...args, makeupId: ana.id, allowedStudentIds: ["s-ana"] });

    const sat = (await upcomingSessions(store, DEMO_CLUB_ID, NOW, 7)).find(
      (s) => s.group.id === "g-padel-int-s" && s.date === "2026-12-05",
    );
    expect(sat).toMatchObject({ enrolled: 1, makeups_booked: 1, free_spots: 2 });

    await expect(
      bookMakeup(store, { ...args, makeupId: ana.id, allowedStudentIds: ["s-ana"] }),
    ).rejects.toThrow(/ya está reservada/);
  });

  it("no deja reservar la recuperación de otra persona", async () => {
    const { store, pedro } = await withMakeup();
    await expect(
      bookMakeup(store, {
        clubId: DEMO_CLUB_ID, makeupId: pedro.id, groupId: "g-padel-int-s", date: "2026-12-05",
        allowedStudentIds: ["s-ana"], now: NOW,
      }),
    ).rejects.toThrow(/No encuentro/);
  });

  it("no deja reservar en una clase llena", async () => {
    const { store, ana, pedro, notify } = await withMakeup();
    // El sábado 5 hay 3 huecos: los ocupamos con otras dos recuperaciones y un alumno nuevo
    const base = { clubId: DEMO_CLUB_ID, groupId: "g-padel-int-s", date: "2026-12-05", now: NOW };
    await bookMakeup(store, { ...base, makeupId: ana.id, allowedStudentIds: ["s-ana"] });
    await bookMakeup(store, { ...base, makeupId: pedro.id, allowedStudentIds: ["s-pedro"] });
    // Cancelamos otra clase para crear otra recuperación de pádel intermedio
    await cancelSession(store, notify, { ...base, groupId: "g-padel-int-m", date: "2026-12-08", reason: "lluvia" });
    const extra = (await store.listMakeups(DEMO_CLUB_ID)).filter((m) => m.origin_date === "2026-12-08");
    const pedroExtra = extra.find((m) => m.student_id === "s-pedro")!;
    // Una alumna de fuera ocupa la última plaza
    await store.addMakeups([{ ...pedroExtra, student_id: "s-irene", status: "reservada", booked_group_id: "g-padel-int-s", booked_date: "2026-12-05" }]);
    const ana2 = extra.find((m) => m.student_id === "s-ana")!;
    await expect(
      bookMakeup(store, { ...base, date: "2026-12-12", makeupId: ana2.id, allowedStudentIds: ["s-ana"] }),
    ).resolves.toBeDefined(); // otra semana sí hay hueco
    await expect(
      bookMakeup(store, { ...base, makeupId: pedroExtra.id, allowedStudentIds: ["s-pedro"] }),
    ).rejects.toThrow(/no está disponible/);
  });

  it("no deja reservar dos recuperaciones del mismo alumno en la misma clase", async () => {
    const { store, ana, notify } = await withMakeup();
    const base = { clubId: DEMO_CLUB_ID, groupId: "g-padel-int-s", date: "2026-12-05", now: NOW };
    await bookMakeup(store, { ...base, makeupId: ana.id, allowedStudentIds: ["s-ana"] });
    await cancelSession(store, notify, { ...base, groupId: "g-padel-int-m", date: "2026-12-08", reason: "lluvia" });
    const ana2 = (await store.listMakeups(DEMO_CLUB_ID)).find(
      (m) => m.student_id === "s-ana" && m.origin_date === "2026-12-08",
    )!;
    await expect(
      bookMakeup(store, { ...base, makeupId: ana2.id, allowedStudentIds: ["s-ana"] }),
    ).rejects.toThrow(/no está disponible/);
  });

  it("caduca las recuperaciones vencidas", async () => {
    const { store } = await withMakeup();
    await expireMakeups(store, DEMO_CLUB_ID, { ...NOW, date: "2027-01-15" });
    const statuses = new Set((await store.listMakeups(DEMO_CLUB_ID)).map((m) => m.status));
    expect([...statuses]).toEqual(["caducada"]);
  });
});

describe("lista de espera", () => {
  it("avisa solo a quien encaja y como mucho tantos como plazas libres", async () => {
    const { store, sent, notify } = setup();
    const entry = (name: string, phone: string, level: "intermedio" | "avanzado") =>
      store.addWaitlistEntry({
        club_id: DEMO_CLUB_ID, name, phone, sport: "padel", level, audience: "adultos",
        availability: "tardes", preferred_group_id: null, notes: null, status: "esperando",
      });
    await entry("Sara Uno", "34611111111", "intermedio");
    await entry("Tomás Dos", "34622222222", "intermedio");
    await entry("Vera Tres", "34633333333", "avanzado");

    // Pádel intermedio martes: 3/4, así que una plaza
    const res = await notifyWaitlistForGroup(store, notify, { clubId: DEMO_CLUB_ID, groupId: "g-padel-int-m" });
    expect(res.notified).toBe(1);
    expect(sent[0]).toMatchObject({ phone: "34611111111", kind: "lista_espera" });
    const statuses = (await store.listWaitlist(DEMO_CLUB_ID)).map((w) => w.status);
    expect(statuses).toEqual(["avisado", "esperando", "esperando"]);
  });
});
