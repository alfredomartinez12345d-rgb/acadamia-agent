import { NextResponse } from "next/server";
import { z } from "zod";
import { getStore, panelClubId } from "@/lib/store";
import { handleIncomingMessage, visibleMessages } from "@/lib/agent/run";
import { normalizePhone } from "@/lib/dates";

// Simulador: hace lo mismo que el webhook de WhatsApp pero desde el navegador.
// Protegido por proxy.ts igual que el panel.

const Body = z.object({
  phone: z.string(),
  name: z.string().max(80).optional(),
  text: z.string().min(1).max(2000),
});

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Petición no válida" }, { status: 400 });
  const phone = normalizePhone(parsed.data.phone);
  if (phone.length < 8) return NextResponse.json({ error: "Teléfono no válido" }, { status: 400 });

  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    return NextResponse.json({ error: "Falta ANTHROPIC_API_KEY en .env.local" }, { status: 500 });
  }

  const store = getStore();
  const club = await store.getClub(panelClubId());
  if (!club) return NextResponse.json({ error: "Club no encontrado (revisa CLUB_ID)" }, { status: 500 });

  const result = await handleIncomingMessage(
    { store },
    { club, phone, contactName: parsed.data.name || null, text: parsed.data.text },
  );
  return NextResponse.json(result);
}

/** Transcripción visible y avisos recibidos por un teléfono. */
export async function GET(request: Request) {
  const phone = normalizePhone(new URL(request.url).searchParams.get("phone") ?? "");
  const store = getStore();
  const clubId = panelClubId();
  const [conv, outbox] = await Promise.all([
    store.getLatestConversation(clubId, phone),
    store.listOutbox(clubId, { phone, limit: 20 }),
  ]);
  return NextResponse.json({
    messages: conv ? visibleMessages(conv) : [],
    needsHuman: conv?.needs_human ?? false,
    notices: outbox
      .filter((o) => o.kind !== "respuesta")
      .reverse()
      .map((o) => ({ id: o.id, text: o.text, at: o.created_at })),
  });
}
