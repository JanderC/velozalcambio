import { api, ApiError } from "./client";
import { leerEventos } from "../components/asistente/sse";

export interface EstadoAsistente {
  /** Cómo se llama la asistente (la constante vive en el servidor). */
  nombre: string;
  /** Cómo le habla a quien está conectado: su primer nombre. */
  trato: string;
  /** Si el servidor ya puede conversar (clave de la IA y sus tablas). */
  configured: boolean;
}

/** Algo que se va a guardar cuando el dueño toque «Confirmar». */
export interface BorradorSofia {
  id: string;
  summary: string;
  details: { filas: { etiqueta: string; valor: string }[]; avisos: string[] };
  /** Cuánto dura antes de vencer. */
  minutos: number;
}

export type EventoChat =
  | { tipo: "conversation"; id: string; nueva: boolean }
  | { tipo: "tool"; nombre: string }
  | { tipo: "text"; delta: string }
  | { tipo: "draft"; borrador: BorradorSofia }
  | { tipo: "error"; error: string }
  | { tipo: "done" };

export const asistenteApi = {
  // 403 para todo el que no sea uno de los dueños: el panel no muestra nada
  estado: () => api.get<EstadoAsistente>("/assistant/status"),
  confirmar: (id: string) => api.post<{ avisos: string[] }>(`/assistant/drafts/${id}/confirm`),
  cancelar: (id: string) => api.post(`/assistant/drafts/${id}/cancel`),

  /** Manda un mensaje y va entregando la respuesta a medida que llega. */
  async chat(cuerpo: { message: string; conversationId?: string; voice?: boolean }, alEvento: (e: EventoChat) => void, signal: AbortSignal) {
    const token = localStorage.getItem("token");
    const r = await fetch(`${import.meta.env.VITE_API_URL}/assistant/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(cuerpo),
      signal,
    });
    if (!r.ok || !r.body) {
      const datos = (await r.json().catch(() => null)) as { error?: string } | null;
      throw new ApiError(r.status, datos?.error ?? `Error ${r.status}`);
    }
    const lector = r.body.getReader();
    const decodificador = new TextDecoder();
    let resto = "";
    let cerrado = false;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      const leido = leerEventos(resto + decodificador.decode(value, { stream: true }));
      resto = leido.resto;
      for (const { evento, datos } of leido.eventos) {
        const d = datos as Record<string, never>;
        if (evento === "done" || evento === "error") cerrado = true;
        if (evento === "draft") alEvento({ tipo: "draft", borrador: datos as BorradorSofia });
        else alEvento({ ...d, tipo: evento } as unknown as EventoChat);
      }
    }
    if (!cerrado) throw new ApiError(502, "Se cortó la respuesta antes de terminar. Inténtalo otra vez.");
  },
};
