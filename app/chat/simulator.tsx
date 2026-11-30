"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface Contact {
  phone: string;
  name: string;
  label: string;
}

interface ChatState {
  messages: { role: "user" | "assistant"; text: string }[];
  notices: { id: string; text: string }[];
  needsHuman: boolean;
}

const EMPTY: ChatState = { messages: [], notices: [], needsHuman: false };

export function ChatSimulator({ contacts }: { contacts: Contact[] }) {
  const [contact, setContact] = useState<Contact>(
    contacts[0] ?? { phone: "34699999999", name: "Persona nueva", label: "Persona nueva" },
  );
  const [state, setState] = useState<ChatState>(EMPTY);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const windowRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/chat?phone=${contact.phone}`, { cache: "no-store" });
    if (res.ok) setState(await res.json());
  }, [contact.phone]);

  // Recarga cada pocos segundos para ver avisos y respuestas de coordinación.
  useEffect(() => {
    setState(EMPTY);
    void refresh();
    const id = setInterval(refresh, 4000);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    windowRef.current?.scrollTo({ top: windowRef.current.scrollHeight });
  }, [state.messages.length, sending]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setText("");
    setError(null);
    setSending(true);
    setState((s) => ({ ...s, messages: [...s.messages, { role: "user", text: body }] }));
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: contact.phone, name: contact.name, text: body }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Error");
    } catch {
      setError("No se pudo conectar con el servidor.");
    } finally {
      setSending(false);
      await refresh();
    }
  }

  const newPerson = () => {
    const phone = `346${Math.floor(10000000 + Math.random() * 89999999)}`;
    setContact({ phone, name: "Persona nueva", label: `Persona nueva (+${phone})` });
  };

  return (
    <div className="chat">
      <div className="card contacts" style={{ margin: 0 }}>
        <h2>Escribir como…</h2>
        {contacts.map((c) => (
          <button
            key={c.phone}
            type="button"
            className={c.phone === contact.phone ? "" : "secondary"}
            onClick={() => setContact(c)}
          >
            {c.label}
          </button>
        ))}
        <button type="button" className="secondary" onClick={newPerson}>
          + Persona nueva (no es alumno)
        </button>
      </div>

      <div>
        <p className="muted small">
          Conversación de <strong>{contact.label}</strong> · +{contact.phone}
        </p>
        <div className="chat-window" ref={windowRef}>
          {state.notices.map((n) => (
            <div key={n.id} className="bubble notice-bubble">
              Aviso del club: {n.text}
            </div>
          ))}
          {state.messages.map((m, i) => (
            <div key={i} className={`bubble ${m.role === "user" ? "me" : ""}`}>
              {m.text}
            </div>
          ))}
          {sending && <div className="bubble muted">escribiendo…</div>}
          {state.needsHuman && !sending && (
            <div className="bubble notice-bubble">
              Conversación pasada a coordinación: el asistente no responde hasta que se marque como resuelta en el
              panel.
            </div>
          )}
        </div>
        {error && <p className="error">{error}</p>}
        <form className="composer" onSubmit={send}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Escribe un mensaje"
            aria-label="Mensaje"
          />
          <button type="submit" disabled={sending || !text.trim()}>
            Enviar
          </button>
        </form>
      </div>
    </div>
  );
}
