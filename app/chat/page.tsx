import { connection } from "next/server";
import { getStore, panelClubId } from "@/lib/store";
import { ChatSimulator, type Contact } from "./simulator";

export default async function ChatPage() {
  await connection();
  const students = await getStore().listStudents(panelClubId());

  // Un contacto por teléfono (los hermanos comparten el de su madre o padre).
  const contacts = new Map<string, Contact>();
  for (const s of students) {
    const existing = contacts.get(s.phone);
    const label = s.guardian_name ? `${s.guardian_name} (de ${s.full_name.split(" ")[0]})` : s.full_name;
    if (existing) existing.label = `${existing.label.replace(/\)$/, "")} y ${s.full_name.split(" ")[0]})`;
    else contacts.set(s.phone, { phone: s.phone, name: s.guardian_name ?? s.full_name, label });
  }

  return (
    <>
      <h1>Simulador de WhatsApp</h1>
      <p className="muted">
        Escribe como si fueras un alumno o alguien interesado. El asistente responde igual que lo haría por WhatsApp.
      </p>
      <ChatSimulator contacts={[...contacts.values()].slice(0, 20)} />
    </>
  );
}
