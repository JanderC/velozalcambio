import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Check, Mic, Minus, SendHorizontal, Square, SquarePen, Volume2, VolumeX, X } from "lucide-react";
import { asistenteApi, type BorradorSofia, type EstadoAsistente } from "../../api/asistente.api";
import { ApiError } from "../../api/client";
import type { EstadoAvatar } from "./avatar3d";
import { listaParaAyudar, sinIa } from "./mensajes";
import { escuchar, puedeOir, type Escucha } from "./oido";
import { callar, crearHablante, puedeHablar } from "./voz";

type EstadoTarjeta = "PENDIENTE" | "ENVIANDO" | "CONFIRMADO" | "CANCELADO" | "ERROR" | "VENCIDO";
interface Tarjeta extends BorradorSofia {
  estado: EstadoTarjeta;
  vence: number;
  nota?: string;
}
interface DeElla {
  id: number;
  de: "ella";
  texto: string;
  tarjetas: Tarjeta[];
  escribiendo?: boolean;
  haciendo?: string;
  error?: string;
}
type Mensaje = DeElla | { id: number; de: "yo"; texto: string } | { id: number; de: "aviso"; texto: string };

/** Algo que ella dice sin que le hayan preguntado (el saludo del día). */
export interface Entrante {
  n: number;
  texto: string;
  decir: boolean;
}

const SUGERENCIAS = ["¿Cómo va el día?", "¿Cuánto hay en caja?", "¿Quién nos debe?", "¿Qué tasa hay hoy?"];

interface Props {
  info: EstadoAsistente;
  abierto: boolean;
  silencio: boolean;
  entrante: Entrante | null;
  onSilencio(): void;
  onCerrar(): void;
  onMinimizar(): void;
  onEstado(estado: EstadoAvatar): void;
  /** «Llévame a…» se atiende sin IA. null = no era eso y sigue a la IA. */
  onOrden(texto: string, continua: boolean): { respuesta: string; cierra: boolean } | null;
}

export default function Chat({ info, abierto, silencio, entrante, onSilencio, onCerrar, onMinimizar, onEstado, onOrden }: Props) {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [entrada, setEntrada] = useState("");
  const [ocupada, setOcupada] = useState(false);
  const [oyendo, setOyendo] = useState(false);
  const [hablando, setHablando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [continua, setContinua] = useState(() => localStorage.getItem("sofia:continua") === "1");
  const [, setTic] = useState(0);

  const contador = useRef(0);
  const conversacion = useRef<string>();
  const peticion = useRef<AbortController | null>(null);
  const oido = useRef<Escucha | null>(null);
  const vez = useRef(0);
  const vistoEntrante = useRef(0);
  const lista = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  // lo que miran las respuestas que llegan después, sin quedarse con valores viejos
  const ahora = useRef({ silencio, continua, abierto, configurada: info.configured });
  ahora.current = { silencio, continua, abierto, configurada: info.configured };
  const enviarRef = useRef<(texto: string, porVoz: boolean) => void>(() => {});

  const nuevoId = () => ++contador.current;
  const cambiar = useCallback((id: number, f: (m: DeElla) => DeElla) => {
    setMensajes((ms) => ms.map((m) => (m.id === id && m.de === "ella" ? f(m) : m)));
  }, []);

  const dejarDeOir = useCallback(() => {
    oido.current?.cancelar();
    oido.current = null;
    setOyendo(false);
  }, []);

  const oir = useCallback(() => {
    callar(); // que no se oiga a sí misma
    setAviso(null);
    oido.current?.cancelar();
    oido.current = escuchar({
      alOir: setEntrada,
      alTerminar: (texto) => {
        oido.current = null;
        setOyendo(false);
        if (texto) enviarRef.current(texto, true);
      },
      alFallar: (mensaje) => {
        oido.current = null;
        setOyendo(false);
        setAviso(mensaje);
      },
    });
    setOyendo(!!oido.current);
  }, []);

  // En conversación continua vuelve a abrir el micrófono cuando termina de contestar a algo que se le dijo hablando
  const seguirOyendo = useCallback(() => {
    if (ahora.current.continua && ahora.current.abierto) oir();
  }, [oir]);

  const nuevoHablante = useCallback(
    (porVoz: boolean) => {
      if (ahora.current.silencio || !puedeHablar()) return null;
      return crearHablante({
        alEmpezar: () => setHablando(true),
        alTerminar: () => {
          setHablando(false);
          if (porVoz) seguirOyendo();
        },
        alCortar: () => setHablando(false),
        alBloquear: () => setHablando(false),
      });
    },
    [seguirOyendo]
  );
  const decirYa = useCallback(
    (texto: string, porVoz = false) => {
      const h = nuevoHablante(porVoz);
      if (h) {
        h.agregar(texto);
        h.cerrar();
      } else if (porVoz) seguirOyendo();
    },
    [nuevoHablante, seguirOyendo]
  );

  async function enviar(texto: string, porVoz = false) {
    const limpio = texto.trim().slice(0, 2000);
    if (!limpio) return;
    // ir a una ventana no pasa por la IA: se hace al instante, aunque esté contestando otra cosa
    const orden = onOrden(limpio, continua);
    if (orden) {
      dejarDeOir();
      callar();
      setEntrada("");
      setAviso(null);
      const pedido = { id: nuevoId(), de: "yo" as const, texto: limpio };
      const hecho = { id: nuevoId(), de: "ella" as const, texto: orden.respuesta, tarjetas: [] };
      setMensajes((ms) => [...ms, pedido, hecho]);
      if (!orden.cierra) decirYa(orden.respuesta, porVoz);
      return;
    }
    if (peticion.current) return;
    dejarDeOir();
    callar();
    setEntrada("");
    setAviso(null);
    const yo = { id: nuevoId(), de: "yo" as const, texto: limpio };
    const id = nuevoId();
    if (!ahora.current.configurada) {
      const respuesta = sinIa(info.trato, vez.current++);
      setMensajes((ms) => [...ms, yo, { id, de: "ella", texto: respuesta, tarjetas: [] }]);
      decirYa(respuesta, porVoz);
      return;
    }

    setMensajes((ms) => [...ms, yo, { id, de: "ella", texto: "", tarjetas: [], escribiendo: true }]);
    const control = new AbortController();
    peticion.current = control;
    setOcupada(true);
    const hablante = nuevoHablante(porVoz);
    let conversacionNueva: string | undefined;
    let completo = false;
    // si el mensaje no termina, el servidor no lo guarda y sus borradores quedan cancelados
    const fallado = (m: DeElla, error: string): DeElla => ({
      ...m,
      error,
      tarjetas: m.tarjetas.map((t) => (t.estado === "PENDIENTE" ? { ...t, estado: "CANCELADO", nota: "El mensaje no terminó." } : t)),
    });
    try {
      await asistenteApi.chat(
        { message: limpio, conversationId: conversacion.current, voice: porVoz },
        (e) => {
          if (e.tipo === "conversation") {
            if (conversacion.current && e.id !== conversacion.current) {
              const corte = { id: nuevoId(), de: "aviso" as const, texto: "Empecé una conversación nueva" };
              setMensajes((ms) => ms.flatMap((m) => (m.id === yo.id ? [corte, m] : [m])));
            }
            conversacionNueva = e.id;
          } else if (e.tipo === "tool") cambiar(id, (m) => ({ ...m, haciendo: e.nombre }));
          else if (e.tipo === "text") {
            cambiar(id, (m) => ({ ...m, texto: m.texto + e.delta, haciendo: undefined }));
            if (!ahora.current.silencio) hablante?.agregar(e.delta);
          } else if (e.tipo === "draft") {
            const tarjeta: Tarjeta = { ...e.borrador, estado: "PENDIENTE", vence: Date.now() + e.borrador.minutos * 60_000 };
            cambiar(id, (m) => ({ ...m, tarjetas: [...m.tarjetas, tarjeta] }));
          } else if (e.tipo === "error") cambiar(id, (m) => fallado(m, e.error));
          else {
            completo = true;
            conversacion.current = conversacionNueva;
          }
        },
        control.signal
      );
    } catch (err) {
      const motivo = control.signal.aborted ? "Detenido." : err instanceof ApiError ? err.message : "No pude conectarme. Revisa el internet e inténtalo otra vez.";
      cambiar(id, (m) => fallado(m, motivo));
    } finally {
      cambiar(id, (m) => ({ ...m, escribiendo: false, haciendo: undefined }));
      if (peticion.current === control) {
        peticion.current = null;
        setOcupada(false);
      }
      hablante?.cerrar();
      if (!hablante && porVoz && completo) seguirOyendo();
    }
  }
  enviarRef.current = (texto, porVoz) => void enviar(texto, porVoz);

  async function decidir(mensajeId: number, borradorId: string, que: "confirmar" | "cancelar") {
    const poner = (cambios: Partial<Tarjeta>) =>
      cambiar(mensajeId, (m) => ({ ...m, tarjetas: m.tarjetas.map((t) => (t.id === borradorId ? { ...t, ...cambios } : t)) }));
    poner({ estado: "ENVIANDO", nota: undefined });
    try {
      if (que === "cancelar") {
        await asistenteApi.cancelar(borradorId);
        return poner({ estado: "CANCELADO" });
      }
      const r = await asistenteApi.confirmar(borradorId);
      poner({ estado: "CONFIRMADO", nota: r.avisos.join(" ") || undefined });
      decirYa("Listo, quedó guardado.");
    } catch (err) {
      const sinRespuesta = !(err instanceof ApiError) || (err.status >= 500 && err.message === `Error ${err.status}`);
      if (que === "cancelar") poner({ estado: "PENDIENTE", nota: "No se pudo cancelar. Inténtalo otra vez." });
      else poner({ estado: "ERROR", nota: sinRespuesta ? "No hubo respuesta: revisa en el panel si quedó hecho antes de repetirlo." : (err as ApiError).message });
    }
  }

  function empezarDeNuevo() {
    peticion.current?.abort();
    peticion.current = null;
    setOcupada(false);
    dejarDeOir();
    callar();
    conversacion.current = undefined;
    setAviso(null);
    setEntrada("");
    setMensajes([{ id: nuevoId(), de: "ella", texto: listaParaAyudar(info.trato), tarjetas: [] }]);
  }

  useEffect(() => {
    if (!entrante || entrante.n === vistoEntrante.current) return;
    vistoEntrante.current = entrante.n;
    setMensajes((ms) => [...ms, { id: nuevoId(), de: "ella", texto: entrante.texto, tarjetas: [] }]);
    if (entrante.decir) decirYa(entrante.texto);
  }, [entrante, decirYa]);

  useEffect(() => onEstado(oyendo ? "escuchando" : hablando ? "hablando" : ocupada ? "pensando" : "idle"), [oyendo, hablando, ocupada, onEstado]);
  useEffect(() => {
    if (silencio) callar();
  }, [silencio]);
  useEffect(() => {
    if (!abierto) {
      dejarDeOir();
      callar();
    } else if (window.matchMedia("(pointer: fine)").matches) campo.current?.focus(); // en el teléfono no abre el teclado solo
  }, [abierto, dejarDeOir]);
  useEffect(
    () => () => {
      peticion.current?.abort();
      oido.current?.cancelar();
      callar();
    },
    []
  );
  useEffect(() => {
    lista.current?.scrollTo({ top: lista.current.scrollHeight });
  }, [mensajes, abierto]);

  // las tarjetas vencen solas
  const hayPendientes = mensajes.some((m) => m.de === "ella" && m.tarjetas.some((t) => t.estado === "PENDIENTE"));
  useEffect(() => {
    if (!hayPendientes) return;
    const i = setInterval(() => setTic((x) => x + 1), 15_000);
    return () => clearInterval(i);
  }, [hayPendientes]);

  function alEscribir(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Enter" || e.shiftKey) return;
    e.preventDefault();
    void enviar(entrada);
  }
  function alEnviar(e: FormEvent) {
    e.preventDefault();
    void enviar(entrada);
  }
  function ponerContinua(si: boolean) {
    setContinua(si);
    localStorage.setItem("sofia:continua", si ? "1" : "0");
  }

  const estado = oyendo ? "Te escucho…" : hablando ? "Hablando…" : ocupada ? "Pensando…" : "Tu asistente";

  return (
    <div className="sofia-chat" hidden={!abierto} role="dialog" aria-label={`Chat con ${info.nombre}`} onKeyDown={(e) => e.key === "Escape" && onCerrar()}>
      <header>
        <div>
          <strong>{info.nombre}</strong>
          <span>{estado}</span>
        </div>
        <button type="button" className={silencio ? "silencio" : ""} onClick={onSilencio} aria-pressed={silencio} title={silencio ? "Activar la voz" : "Silenciar"} aria-label={silencio ? "Activar la voz" : "Silenciar"}>
          {silencio ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
        <button type="button" onClick={empezarDeNuevo} title="Conversación nueva" aria-label="Conversación nueva">
          <SquarePen size={17} />
        </button>
        <button type="button" onClick={onMinimizar} title="Minimizar" aria-label="Minimizar">
          <Minus size={18} />
        </button>
        <button type="button" onClick={onCerrar} title="Cerrar" aria-label="Cerrar el chat">
          <X size={18} />
        </button>
      </header>

      <div className="sofia-mensajes" ref={lista} aria-live="polite">
        {mensajes.map((m) =>
          m.de === "aviso" ? (
            <p key={m.id} className="sofia-separador">
              {m.texto}
            </p>
          ) : m.de === "yo" ? (
            <div key={m.id} className="sofia-msj yo">
              {m.texto}
            </div>
          ) : (
            <div key={m.id} className="sofia-msj ella">
              {m.texto && <Texto t={m.texto} />}
              {m.escribiendo && (
                <p className="sofia-haciendo">
                  {m.haciendo ?? (m.texto ? "" : "Pensando…")}
                  <span className="sofia-puntos" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </p>
              )}
              {m.tarjetas.map((t) => (
                <TarjetaBorrador key={t.id} t={t} onDecidir={(que) => void decidir(m.id, t.id, que)} />
              ))}
              {m.error && <p className="sofia-error">{m.error}</p>}
            </div>
          )
        )}
        {info.configured && !mensajes.some((m) => m.de === "yo") && (
          <div className="sofia-sugerencias">
            {SUGERENCIAS.map((s) => (
              <button key={s} type="button" onClick={() => void enviar(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {aviso && <p className="sofia-aviso">{aviso}</p>}
      {!puedeOir() && <p className="sofia-aviso">Este navegador no reconoce la voz: escríbeme. Con Chrome o Edge también puedes hablarme.</p>}
      <form onSubmit={alEnviar}>
        {puedeOir() && (
          <button
            type="button"
            className={`sofia-microfono${oyendo ? " oyendo" : ""}`}
            onClick={oyendo ? () => oido.current?.parar() : oir}
            disabled={ocupada}
            title={oyendo ? "Ya terminé" : "Hablarle"}
            aria-label={oyendo ? "Ya terminé de hablar" : "Hablarle"}
          >
            {oyendo ? <Square size={16} /> : <Mic size={19} />}
          </button>
        )}
        <textarea ref={campo} rows={1} maxLength={2000} value={entrada} onChange={(e) => setEntrada(e.target.value)} onKeyDown={alEscribir} placeholder={oyendo ? "Te escucho…" : "Escríbele o encárgale algo"} aria-label="Mensaje" />
        {ocupada ? (
          <button type="button" onClick={() => peticion.current?.abort()} title="Detener" aria-label="Detener la respuesta">
            <Square size={15} />
          </button>
        ) : (
          <button type="submit" disabled={!entrada.trim()} title="Enviar" aria-label="Enviar">
            <SendHorizontal size={18} />
          </button>
        )}
      </form>
      {puedeOir() && (
        <label className="sofia-continua" title="Vuelve a escucharte cuando termine de contestar">
          <input type="checkbox" checked={continua} onChange={(e) => ponerContinua(e.target.checked)} />
          Conversación continua
        </label>
      )}
    </div>
  );
}

const RESULTADO: Record<EstadoTarjeta, string> = {
  PENDIENTE: "",
  ENVIANDO: "",
  CONFIRMADO: "✓ Guardado.",
  CANCELADO: "Cancelado: no se hizo nada.",
  ERROR: "No se hizo.",
  VENCIDO: "Venció sin confirmar: pídemelo otra vez.",
};

function TarjetaBorrador({ t, onDecidir }: { t: Tarjeta; onDecidir(que: "confirmar" | "cancelar"): void }) {
  const estado: EstadoTarjeta = t.estado === "PENDIENTE" && Date.now() > t.vence ? "VENCIDO" : t.estado;
  const abierta = estado === "PENDIENTE" || estado === "ENVIANDO";
  return (
    <div className={`sofia-tarjeta ${estado.toLowerCase()}`}>
      <strong>{t.summary}</strong>
      <dl>
        {t.details.filas.map((f, i) => (
          <div key={i}>
            <dt>{f.etiqueta}</dt>
            <dd>{f.valor}</dd>
          </div>
        ))}
      </dl>
      {t.details.avisos.map((a, i) => (
        <p key={i} className="sofia-ojo">
          {a}
        </p>
      ))}
      {abierta && t.nota && <p className="sofia-ojo">{t.nota}</p>}
      {abierta ? (
        <div className="sofia-decidir">
          <button type="button" onClick={() => onDecidir("confirmar")} disabled={estado === "ENVIANDO"}>
            <Check size={17} /> {estado === "ENVIANDO" ? "Un momento…" : "Confirmar"}
          </button>
          <button type="button" onClick={() => onDecidir("cancelar")} disabled={estado === "ENVIANDO"}>
            Cancelar
          </button>
        </div>
      ) : (
        <p className="sofia-resultado">
          {/* si el error ya dice que se revise en el panel, no se afirma que no se hizo */}
          {estado === "ERROR" && t.nota ? t.nota : `${RESULTADO[estado]}${t.nota ? ` ${t.nota}` : ""}`}
        </p>
      )}
    </div>
  );
}

/** Lo mínimo de formato: viñetas y negritas. Nunca se interpreta HTML. */
function Texto({ t }: { t: string }) {
  const negritas = (s: string): ReactNode[] => s.split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : p));
  return (
    <>
      {t.split("\n").map((linea, i) => {
        const vineta = /^\s*[-*•]\s+/.test(linea);
        return (
          <span key={i} className={vineta ? "sofia-vineta" : "sofia-linea"}>
            {negritas(linea.replace(/^\s*[-*•]\s+/, "").replace(/^#{1,6}\s+/, ""))}
          </span>
        );
      })}
    </>
  );
}
