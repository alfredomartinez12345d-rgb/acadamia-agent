import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { MemoryStore } from "../lib/store/memory";
import { DEMO_CLUB_ID, demoClub } from "../lib/store/seed";
import { runTool, toolDefinitions, type ToolContext } from "../lib/agent/tools";
import { handleIncomingMessage, HANDOFF_REPLY, visibleMessages, type CreateMessage } from "../lib/agent/run";
import { cancelSession } from "../lib/domain";
import type { Now } from "../lib/dates";

const NOW: Now = { date: "2026-12-01", time: "09:00", iso: "2026-12-01T08:00:00.000Z" };

function ctx(store: MemoryStore, phone: string, conversationId = "c1"): ToolContext {
  return { store, club: demoClub, phone, conversationId, now: NOW };
}

describe("definiciones de herramientas", () => {
  it("genera esquemas JSON de tipo objeto", () => {
    expect(toolDefinitions.map((t) => t.name)).toEqual([
      "ver_grupos", "mi_ficha", "huecos_recuperacion", "reservar_recuperacion", "apuntar_lista_espera", "pasar_a_humano",
    ]);
    for (const t of toolDefinitions) {
      expect(t.input_schema.type).toBe("object");
      expect(t.input_schema).not.toHaveProperty("$schema");
    }
  });
});

describe("herramientas", () => {
  it("ver_grupos filtra por deporte y público", async () => {
    const store = new MemoryStore();
    const r = await runTool("ver_grupos", { deporte: "tenis", publico: "infantil" }, ctx(store, "34699999999"));
    expect(r.isError).toBe(false);
    const groups = JSON.parse(r.content);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ deporte: "Tenis", publico: "infantil", plazas_libres: expect.any(Number) });
  });

  it("mi_ficha devuelve los dos hijos de un mismo teléfono y nada de otros alumnos", async () => {
    const store = new MemoryStore();
    const r = await runTool("mi_ficha", {}, ctx(store, "34600000006"));
    const { alumnos } = JSON.parse(r.content);
    expect(alumnos.map((a: { nombre: string }) => a.nombre).sort()).toEqual(["Hugo Martín", "Lola Martín"]);
    expect(r.content).not.toContain("Ana");
  });

  it("mi_ficha de alguien que no es alumno devuelve lista vacía", async () => {
    const r = await runTool("mi_ficha", {}, ctx(new MemoryStore(), "34699999999"));
    expect(JSON.parse(r.content)).toEqual({ alumnos: [] });
  });

  it("flujo de recuperación: ver huecos y reservar", async () => {
    const store = new MemoryStore();
    await cancelSession(store, async () => {}, {
      clubId: DEMO_CLUB_ID, groupId: "g-padel-int-m", date: "2026-12-01", reason: "lluvia", now: NOW,
    });
    const c = ctx(store, "34600000001");
    const ficha = JSON.parse((await runTool("mi_ficha", {}, c)).content);
    const recId = ficha.alumnos[0].recuperaciones[0].recuperacion_id;

    const huecos = JSON.parse((await runTool("huecos_recuperacion", { recuperacion_id: recId }, c)).content);
    const option = huecos.opciones[0];
    expect(option.grupo_id).toBe("g-padel-int-s");

    const booking = await runTool(
      "reservar_recuperacion",
      { recuperacion_id: recId, grupo_id: option.grupo_id, fecha: option.fecha },
      c,
    );
    expect(booking.isError).toBe(false);
    expect(JSON.parse(booking.content)).toMatchObject({ reservada: true });
  });

  it("no deja ver ni reservar recuperaciones de otro teléfono", async () => {
    const store = new MemoryStore();
    await cancelSession(store, async () => {}, {
      clubId: DEMO_CLUB_ID, groupId: "g-padel-int-m", date: "2026-12-01", reason: "lluvia", now: NOW,
    });
    const anaMakeup = (await store.listMakeups(DEMO_CLUB_ID)).find((m) => m.student_id === "s-ana")!;
    const intruder = ctx(store, "34600000004");
    const r1 = await runTool("huecos_recuperacion", { recuperacion_id: anaMakeup.id }, intruder);
    const r2 = await runTool(
      "reservar_recuperacion",
      { recuperacion_id: anaMakeup.id, grupo_id: "g-padel-int-s", fecha: "2026-12-05" },
      intruder,
    );
    expect(r1).toMatchObject({ isError: true });
    expect(r2).toMatchObject({ isError: true });
  });

  it("apuntar_lista_espera guarda el teléfono de quien escribe y no duplica", async () => {
    const store = new MemoryStore();
    const input = {
      nombre_alumno: "Nora Pérez", deporte: "padel", nivel: "iniciacion", publico: "infantil",
      disponibilidad: "miércoles por la tarde", notas: "8 años",
    };
    await runTool("apuntar_lista_espera", input, ctx(store, "34655555555"));
    const again = await runTool("apuntar_lista_espera", input, ctx(store, "34655555555"));
    expect(JSON.parse(again.content)).toMatchObject({ ya_estaba: true });
    const list = await store.listWaitlist(DEMO_CLUB_ID);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ phone: "34655555555", status: "esperando" });
  });

  it("devuelve un error legible si los parámetros no son válidos", async () => {
    const r = await runTool("apuntar_lista_espera", { nombre_alumno: "X" }, ctx(new MemoryStore(), "34655555555"));
    expect(r.isError).toBe(true);
    expect(r.content).toMatch(/Parámetros no válidos/);
  });
});

// --- Bucle del agente con un modelo simulado ---

function fakeResponse(
  content: Anthropic.Beta.BetaContentBlock[],
  stop_reason: Anthropic.Beta.BetaMessage["stop_reason"],
): Anthropic.Beta.BetaMessage {
  return {
    id: "msg_test", type: "message", role: "assistant", model: "test", content, stop_reason,
    stop_sequence: null, usage: {} as Anthropic.Beta.BetaUsage, container: null,
    context_management: null, stop_details: null,
  } as unknown as Anthropic.Beta.BetaMessage;
}
const text = (t: string) => ({ type: "text", text: t, citations: null }) as Anthropic.Beta.BetaTextBlock;
const toolUse = (id: string, name: string, input: unknown) =>
  ({ type: "tool_use", id, name, input }) as Anthropic.Beta.BetaToolUseBlock;

function scripted(responses: Anthropic.Beta.BetaMessage[]) {
  const calls: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  const create: CreateMessage = async (params) => {
    calls.push(structuredClone(params));
    const next = responses.shift();
    if (!next) throw new Error("sin más respuestas");
    return next;
  };
  return { create, calls };
}

describe("bucle del agente", () => {
  const msg = (text: string, phone = "34600000001") => ({ club: demoClub, phone, contactName: "Ana", text });

  it("ejecuta herramientas, responde y guarda la conversación solo añadiendo al final", async () => {
    const store = new MemoryStore();
    const { create, calls } = scripted([
      fakeResponse([toolUse("t1", "mi_ficha", {})], "tool_use"),
      fakeResponse([text("¡Hola Ana! Estás en Pádel intermedio martes.")], "end_turn"),
      fakeResponse([text("De nada 🎾")], "end_turn"),
    ]);
    const deps = { store, createMessage: create, now: NOW };

    const r1 = await handleIncomingMessage(deps, msg("hola, ¿en qué grupo estoy?"));
    expect(r1.reply).toContain("Pádel intermedio martes");

    // La segunda llamada lleva el resultado de la herramienta
    const lastTurn = calls[1].messages.at(-1)!;
    expect(lastTurn.role).toBe("user");
    expect(JSON.stringify(lastTurn.content)).toContain("Ana García");

    // Parámetros de la petición
    expect(calls[0]).toMatchObject({
      model: "claude-opus-5-5",
      thinking: { type: "adaptive" },
      fallbacks: "default",
      betas: ["server-side-fallback-2026-07-01"],
    });
    expect(calls[0].messages[0].content).toEqual(
      expect.arrayContaining([expect.objectContaining({ text: expect.stringContaining("2026-12-01") })]),
    );

    // Segundo mensaje: el historial anterior se reenvía intacto (append-only)
    const before = (await store.getLatestConversation(DEMO_CLUB_ID, "34600000001"))!.messages;
    const r2 = await handleIncomingMessage(deps, msg("gracias"));
    expect(r2.reply).toBe("De nada 🎾");
    expect(calls[3 - 1].messages.slice(0, before.length)).toEqual(before);

    const conv = (await store.getLatestConversation(DEMO_CLUB_ID, "34600000001"))!;
    expect(visibleMessages(conv).map((m) => m.text)).toEqual([
      "hola, ¿en qué grupo estoy?",
      "¡Hola Ana! Estás en Pádel intermedio martes.",
      "gracias",
      "De nada 🎾",
    ]);
  });

  it("tras pasar a humano, el asistente deja de responder", async () => {
    const store = new MemoryStore();
    const { create, calls } = scripted([
      fakeResponse([toolUse("t1", "pasar_a_humano", { motivo: "Quiere darse de baja" })], "tool_use"),
      fakeResponse([text("Te paso con coordinación.")], "end_turn"),
    ]);
    const deps = { store, createMessage: create, now: NOW };
    const r1 = await handleIncomingMessage(deps, msg("quiero darme de baja"));
    expect(r1.reply).toBe("Te paso con coordinación.");
    const conv = (await store.getLatestConversation(DEMO_CLUB_ID, "34600000001"))!;
    expect(conv).toMatchObject({ needs_human: true, handoff_reason: "Quiere darse de baja" });

    const r2 = await handleIncomingMessage(deps, msg("¿hola?"));
    expect(r2.reply).toBeNull();
    expect(calls).toHaveLength(2);
  });

  it("si el modelo falla, pasa la conversación a coordinación", async () => {
    const store = new MemoryStore();
    const deps = { store, createMessage: (async () => { throw new Error("caída"); }) as CreateMessage, now: NOW };
    const r = await handleIncomingMessage(deps, msg("hola"));
    expect(r.reply).toBe(HANDOFF_REPLY);
    expect((await store.getLatestConversation(DEMO_CLUB_ID, "34600000001"))!.needs_human).toBe(true);
  });

  it("incluye en el contexto el aviso de cancelación que recibió el alumno", async () => {
    const store = new MemoryStore();
    await store.addOutbox({
      club_id: DEMO_CLUB_ID, phone: "34600000001", kind: "cancelacion",
      text: "Tu clase del martes queda cancelada (lluvia).", status: "simulado", error: null,
    });
    const { create, calls } = scripted([fakeResponse([text("Vale")], "end_turn")]);
    await handleIncomingMessage({ store, createMessage: create, now: NOW }, msg("¿cuándo recupero?"));
    expect(JSON.stringify(calls[0].messages[0].content)).toContain("queda cancelada (lluvia)");
  });

  it("empieza una conversación nueva tras 24 horas", async () => {
    const store = new MemoryStore();
    const { create } = scripted([
      fakeResponse([text("Hola")], "end_turn"),
      fakeResponse([text("Hola de nuevo")], "end_turn"),
    ]);
    const first = await handleIncomingMessage({ store, createMessage: create, now: NOW }, msg("hola"));
    const later: Now = { date: "2026-12-03", time: "09:00", iso: "2026-12-03T08:00:00.000Z" };
    const second = await handleIncomingMessage({ store, createMessage: create, now: later }, msg("hola"));
    expect(second.conversationId).not.toBe(first.conversationId);
  });
});
