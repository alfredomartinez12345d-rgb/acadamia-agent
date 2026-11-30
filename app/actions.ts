"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getStore, panelClubId } from "@/lib/store";
import { cancelSession, DomainError, notifyWaitlistForGroup } from "@/lib/domain";
import { makeNotify } from "@/lib/notify";
import { nowInMadrid } from "@/lib/dates";
import { sendText, whatsappConfigured } from "@/lib/whatsapp";

function done(message: string, isError = false): never {
  revalidatePath("/");
  redirect(`/?${isError ? "error" : "ok"}=${encodeURIComponent(message)}`);
}

async function guard(fn: () => Promise<string>): Promise<never> {
  let message: string;
  try {
    message = await fn();
  } catch (err) {
    if (err instanceof DomainError) done(err.message, true);
    console.error(err);
    done("Ha ocurrido un error. Revisa los logs del servidor.", true);
  }
  done(message);
}

export async function cancelSessionAction(formData: FormData) {
  await guard(async () => {
    const store = getStore();
    const reason = String(formData.get("reason") || "").trim() || "motivo no indicado";
    const { notified } = await cancelSession(store, makeNotify(store), {
      clubId: panelClubId(),
      groupId: String(formData.get("groupId")),
      date: String(formData.get("date")),
      reason,
      now: nowInMadrid(),
    });
    return `Clase cancelada. Avisados ${notified} alumnos con su recuperación.`;
  });
}

export async function notifyWaitlistAction(formData: FormData) {
  await guard(async () => {
    const store = getStore();
    const { notified } = await notifyWaitlistForGroup(store, makeNotify(store), {
      clubId: panelClubId(),
      groupId: String(formData.get("groupId")),
    });
    return notified ? `Avisadas ${notified} personas de la lista de espera.` : "No hay nadie en espera para ese grupo.";
  });
}

export async function updateWaitlistStatusAction(formData: FormData) {
  await guard(async () => {
    const status = String(formData.get("status"));
    if (!["esperando", "avisado", "inscrito", "descartado"].includes(status)) throw new DomainError("Estado no válido.");
    await getStore().updateWaitlistEntry(String(formData.get("id")), {
      status: status as "esperando" | "avisado" | "inscrito" | "descartado",
    });
    return "Lista de espera actualizada.";
  });
}

/** Coordinación responde en una conversación que el asistente le pasó. */
export async function replyAction(formData: FormData) {
  await guard(async () => {
    const store = getStore();
    const clubId = panelClubId();
    const text = String(formData.get("text") || "").trim();
    if (!text) throw new DomainError("Escribe un mensaje.");
    const conv = (await store.listConversations(clubId, { needsHuman: true })).find(
      (c) => c.id === String(formData.get("conversationId")),
    );
    if (!conv) throw new DomainError("Conversación no encontrada.");
    const club = await store.getClub(clubId);

    let status: "enviado" | "simulado" | "error" = "simulado";
    let error: string | null = null;
    if (whatsappConfigured() && club?.whatsapp_phone_number_id) {
      try {
        await sendText(club.whatsapp_phone_number_id, conv.phone, text);
        status = "enviado";
      } catch (err) {
        status = "error";
        error = String(err).slice(0, 500);
      }
    }
    await store.addOutbox({ club_id: clubId, phone: conv.phone, kind: "respuesta", text, status, error });
    if (status === "error") throw new DomainError(`No se pudo enviar por WhatsApp: ${error}`);

    // Se añade a la transcripción para que el asistente sepa qué se ha dicho.
    await store.updateConversation(conv.id, {
      messages: [...conv.messages, { role: "assistant", content: [{ type: "text", text: `[Coordinación] ${text}` }] }],
      last_message_at: new Date().toISOString(),
    });
    return status === "enviado" ? "Respuesta enviada." : "Respuesta guardada (WhatsApp no configurado: envío simulado).";
  });
}

/** Devuelve la conversación al asistente. */
export async function resolveHandoffAction(formData: FormData) {
  await guard(async () => {
    await getStore().updateConversation(String(formData.get("conversationId")), {
      needs_human: false,
      handoff_reason: null,
    });
    return "Conversación devuelta al asistente.";
  });
}
