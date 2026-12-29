// El oído de la asistente: el reconocimiento de voz del navegador (Chrome, Edge y Safari; Firefox no lo tiene).

interface Reconocimiento {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

const clase = () => {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: new () => Reconocimiento; webkitSpeechRecognition?: new () => Reconocimiento };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export const puedeOir = () => !!clase();

const ERRORES: Record<string, string> = {
  "not-allowed": "No tengo permiso para usar el micrófono. Actívalo en el candado de la barra del navegador.",
  "service-not-allowed": "No tengo permiso para usar el micrófono. Actívalo en el candado de la barra del navegador.",
  "audio-capture": "No encuentro un micrófono en este equipo.",
  "no-speech": "No te escuché. Toca el micrófono e inténtalo otra vez.",
  network: "El reconocimiento de voz necesita internet.",
};

export interface Escucha {
  /** Deja de oír y entrega lo que alcanzó a entender. */
  parar(): void;
  /** Deja de oír y no entrega nada. */
  cancelar(): void;
}

export function escuchar({ alOir, alTerminar, alFallar }: { alOir(texto: string): void; alTerminar(texto: string): void; alFallar(mensaje: string): void }): Escucha | null {
  const Clase = clase();
  if (!Clase) return null;
  const r = new Clase();
  r.lang = "es-CO";
  r.continuous = false;
  r.interimResults = true;
  r.maxAlternatives = 1;
  let dicho = "";
  let cancelada = false;
  let fallo = false;
  r.onresult = (e) => {
    dicho = Array.from(e.results, (x) => x[0]?.transcript ?? "").join(" ").replace(/\s+/g, " ").trim();
    if (!cancelada) alOir(dicho);
  };
  r.onerror = (e) => {
    if (cancelada || e.error === "aborted") return;
    fallo = true;
    alFallar(ERRORES[e.error] ?? "No pude escucharte. Inténtalo otra vez.");
  };
  r.onend = () => {
    if (!cancelada && !fallo) alTerminar(dicho);
  };
  try {
    r.start();
  } catch {
    alFallar("No pude abrir el micrófono. Inténtalo otra vez.");
    return null;
  }
  return {
    parar: () => r.stop(),
    cancelar: () => {
      cancelada = true;
      r.abort();
    },
  };
}
