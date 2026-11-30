import type { Notify } from "./domain";
import type { Store } from "./store/types";
import { sendTemplate, sendText, whatsappConfigured } from "./whatsapp";

/**
 * Avisos que el club envía por iniciativa propia (cancelaciones, lista de
 * espera). Se guardan siempre en la bandeja de salida; si WhatsApp no está
 * configurado quedan como "simulado" y se ven en el panel.
 */
export function makeNotify(store: Store): Notify {
  return async ({ club, phone, kind, text }) => {
    const row = await store.addOutbox({ club_id: club.id, phone, kind, text, status: "pendiente", error: null });
    if (!whatsappConfigured() || !club.whatsapp_phone_number_id) {
      await store.updateOutbox(row.id, { status: "simulado" });
      return;
    }
    try {
      const template = process.env.WHATSAPP_NOTIFY_TEMPLATE;
      if (template) {
        await sendTemplate(club.whatsapp_phone_number_id, phone, template, process.env.WHATSAPP_TEMPLATE_LANG || "es", text);
      } else {
        await sendText(club.whatsapp_phone_number_id, phone, text);
      }
      await store.updateOutbox(row.id, { status: "enviado" });
    } catch (err) {
      await store.updateOutbox(row.id, { status: "error", error: String(err).slice(0, 500) });
    }
  };
}
