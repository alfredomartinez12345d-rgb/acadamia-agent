import { connection } from "next/server";
import { getStore, panelClubId, usingDemoData } from "@/lib/store";
import { expireMakeups, groupOccupancy, upcomingSessions, waitlistMatches } from "@/lib/domain";
import { formatDate, nowInMadrid, weekdayName } from "@/lib/dates";
import { LEVEL_LABEL, SPORT_LABEL } from "@/lib/types";
import { visibleMessages } from "@/lib/agent/run";
import { whatsappConfigured } from "@/lib/whatsapp";
import {
  cancelSessionAction,
  notifyWaitlistAction,
  replyAction,
  resolveHandoffAction,
  updateWaitlistStatusAction,
} from "./actions";

const KIND_LABEL = { cancelacion: "cancelación", lista_espera: "lista de espera", respuesta: "respuesta" } as const;
const REASONS = ["lluvia", "pista no disponible", "profesor ausente", "torneo en el club"];

export default async function PanelPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  await connection();
  const { ok, error } = await searchParams;
  const store = getStore();
  const clubId = panelClubId();
  const now = nowInMadrid();
  const club = await store.getClub(clubId);

  if (!club) {
    return (
      <div className="card">
        <h1>Club no encontrado</h1>
        <p>Revisa la variable CLUB_ID: debe ser el id de un club de la tabla <code>clubs</code>.</p>
      </div>
    );
  }

  await expireMakeups(store, clubId, now);
  const [sessions, occupancy, waitlist, handoffs, outbox] = await Promise.all([
    upcomingSessions(store, clubId, now, 7),
    groupOccupancy(store, clubId),
    store.listWaitlist(clubId),
    store.listConversations(clubId, { needsHuman: true }),
    store.listOutbox(clubId, { limit: 15 }),
  ]);
  const groupName = (id: string | null) => occupancy.find((o) => o.group.id === id)?.group.name ?? "—";
  const openWaitlist = waitlist.filter((w) => w.status === "esperando" || w.status === "avisado");

  return (
    <>
      <h1>{club.name}</h1>
      <p className="muted">
        {formatDate(now.date)}, {now.time}
      </p>

      {usingDemoData() && (
        <div className="notice">
          Estás usando <strong>datos de ejemplo en memoria</strong> (se borran al reiniciar). Configura Supabase en
          <code> .env.local</code> para usar datos reales.
        </div>
      )}
      {!whatsappConfigured() && (
        <div className="notice">
          WhatsApp no está conectado: los avisos se guardan como <em>simulados</em>. Pruébalos en el{" "}
          <a href="/chat">simulador</a>.
        </div>
      )}
      {ok && <div className="notice">{ok}</div>}
      {error && <div className="notice error">{error}</div>}

      <section className="card">
        <h2>Necesitan respuesta de coordinación ({handoffs.length})</h2>
        {handoffs.length === 0 && <p className="muted">Nada pendiente. El asistente se está encargando de todo.</p>}
        {handoffs.map((c) => (
          <div key={c.id} className="handoff">
            <strong>{c.contact_name ?? c.phone}</strong> <span className="muted small">+{c.phone}</span>
            <p>
              <span className="badge red">Motivo</span> {c.handoff_reason}
            </p>
            <div className="transcript small">
              {visibleMessages(c)
                .slice(-6)
                .map((m, i) => (
                  <p key={i}>
                    <strong>{m.role === "user" ? "Cliente" : "Asistente"}:</strong> {m.text}
                  </p>
                ))}
            </div>
            <form action={replyAction} className="inline">
              <input type="hidden" name="conversationId" value={c.id} />
              <input name="text" placeholder="Escribe tu respuesta…" style={{ flex: 1, minWidth: 200 }} />
              <button type="submit">Responder</button>
            </form>
            <form action={resolveHandoffAction} className="inline" style={{ marginTop: 6 }}>
              <input type="hidden" name="conversationId" value={c.id} />
              <button type="submit" className="secondary">
                Resuelto: devolver al asistente
              </button>
            </form>
          </div>
        ))}
      </section>

      <section className="card">
        <h2>Próximas clases (7 días)</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Día</th>
                <th>Grupo</th>
                <th>Ocupación</th>
                <th>Cancelar (avisa y crea recuperaciones)</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={`${s.group.id}-${s.date}`}>
                  <td>
                    {formatDate(s.date)}
                    <br />
                    <span className="muted small">{s.group.start_time}</span>
                  </td>
                  <td>
                    {s.group.name}
                    <br />
                    <span className="muted small">
                      {s.group.coach_name} · {s.group.court}
                    </span>
                  </td>
                  <td>
                    {s.cancelled ? (
                      <span className="badge red">Cancelada</span>
                    ) : (
                      <>
                        {s.enrolled + s.makeups_booked}/{s.group.capacity}
                        {s.makeups_booked > 0 && (
                          <span className="muted small"> ({s.makeups_booked} recup.)</span>
                        )}
                      </>
                    )}
                  </td>
                  <td>
                    {!s.cancelled && (
                      <form action={cancelSessionAction} className="inline">
                        <input type="hidden" name="groupId" value={s.group.id} />
                        <input type="hidden" name="date" value={s.date} />
                        <select name="reason" aria-label="Motivo">
                          {REASONS.map((r) => (
                            <option key={r}>{r}</option>
                          ))}
                        </select>
                        <button type="submit" className="secondary">
                          Cancelar
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>Grupos y plazas</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Grupo</th>
                <th>Horario</th>
                <th>Alumnos</th>
                <th>En espera</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {occupancy.map(({ group: g, enrolled, free }) => {
                const matches = waitlistMatches(g, waitlist).length;
                return (
                  <tr key={g.id}>
                    <td>
                      {g.name}
                      <br />
                      <span className="muted small">
                        {SPORT_LABEL[g.sport]} · {LEVEL_LABEL[g.level]} · {g.audience}
                      </span>
                    </td>
                    <td>
                      {weekdayName(g.weekday)} {g.start_time}
                    </td>
                    <td>
                      {enrolled}/{g.capacity}{" "}
                      {free > 0 ? <span className="badge green">{free} {free === 1 ? "libre" : "libres"}</span> : <span className="badge">completo</span>}
                    </td>
                    <td>{matches}</td>
                    <td>
                      {free > 0 && matches > 0 && (
                        <form action={notifyWaitlistAction}>
                          <input type="hidden" name="groupId" value={g.id} />
                          <button type="submit">Avisar lista de espera</button>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>Lista de espera ({openWaitlist.length})</h2>
        {openWaitlist.length === 0 ? (
          <p className="muted">Vacía. El asistente apunta aquí a los interesados que escriben por WhatsApp.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Busca</th>
                  <th>Disponibilidad</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {openWaitlist.map((w) => (
                  <tr key={w.id}>
                    <td>
                      {w.name}
                      <br />
                      <span className="muted small">+{w.phone}</span>
                    </td>
                    <td>
                      {SPORT_LABEL[w.sport]} · {LEVEL_LABEL[w.level]} · {w.audience}
                      {w.preferred_group_id && (
                        <>
                          <br />
                          <span className="muted small">Prefiere: {groupName(w.preferred_group_id)}</span>
                        </>
                      )}
                      {w.notes && (
                        <>
                          <br />
                          <span className="muted small">{w.notes}</span>
                        </>
                      )}
                    </td>
                    <td>{w.availability}</td>
                    <td>
                      <form action={updateWaitlistStatusAction} className="inline">
                        <input type="hidden" name="id" value={w.id} />
                        <select name="status" defaultValue={w.status} aria-label="Estado">
                          <option value="esperando">esperando</option>
                          <option value="avisado">avisado</option>
                          <option value="inscrito">inscrito</option>
                          <option value="descartado">descartado</option>
                        </select>
                        <button type="submit" className="secondary">
                          Guardar
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Últimos avisos enviados</h2>
        {outbox.length === 0 ? (
          <p className="muted">Todavía no se ha enviado ningún aviso.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Para</th>
                  <th>Tipo</th>
                  <th>Mensaje</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {outbox.map((o) => (
                  <tr key={o.id}>
                    <td className="small">+{o.phone}</td>
                    <td className="small">{KIND_LABEL[o.kind]}</td>
                    <td className="small">{o.text}</td>
                    <td>
                      <span className={`badge ${o.status === "error" ? "red" : o.status === "enviado" ? "green" : ""}`}>
                        {o.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
