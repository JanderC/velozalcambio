import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Minus, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import { asistenteApi, type EstadoAsistente } from "../../api/asistente.api";
import { ApiError } from "../../api/client";
import { alTocar, marcarSaludo, presentacion, saludo, saludoPendiente } from "./mensajes";
import { callar, hablar, puedeHablar } from "./voz";
import "./asistente.css";

// El 3D pesa: se descarga aparte, y solo cuando el servidor ya dijo que este usuario la ve
const Personaje = lazy(() => import("./Personaje"));

const memoria = {
  getItem: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      // modo privado: solo no se recuerda
    }
  },
};

export default function AsistenteSofia({ usuarioId }: { usuarioId: number }) {
  const [info, setInfo] = useState<EstadoAsistente | null>(null);

  useEffect(() => {
    let vivo = true;
    let reloj: ReturnType<typeof setTimeout> | undefined;
    setInfo(null);
    const consultar = (intento: number) =>
      asistenteApi.estado().then(
        (d) => vivo && setInfo(d),
        (e) => {
          // 401/403: no es para este usuario. Otra falla (se está publicando, sin internet): se reintenta
          const noEsParaEl = e instanceof ApiError && (e.status === 401 || e.status === 403);
          if (vivo && !noEsParaEl && intento < 4) reloj = setTimeout(() => consultar(intento + 1), 20_000 * (intento + 1));
        }
      );
    consultar(0);
    return () => {
      vivo = false;
      clearTimeout(reloj);
    };
  }, [usuarioId]);

  return info ? <Sofia key={usuarioId} info={info} usuarioId={usuarioId} /> : null;
}

function Sofia({ info, usuarioId }: { info: EstadoAsistente; usuarioId: number }) {
  const [globo, setGlobo] = useState<string | null>(null);
  const [hablando, setHablando] = useState(false);
  const [silencio, setSilencio] = useState(() => memoria.getItem("sofia:silencio") === "1");
  const [pequena, setPequena] = useState(() => memoria.getItem("sofia:pequena") === "1");
  // En WhatsApp esa esquina tiene la lista de chats: ahí se hace a un lado
  const enChats = useLocation().pathname.startsWith("/whatsapp");
  const chica = pequena || enChats;

  const silencioRef = useRef(silencio);
  const porDecir = useRef<(() => void) | null>(null); // lo que espera el primer toque en la página
  const ultimoToque = useRef(Date.now()); // para no hablarle a una sala vacía
  const alEntregar = useRef<(() => void) | null>(null); // se llama cuando el mensaje ya se oyó (o se leyó)
  const saludando = useRef("");
  const relojGlobo = useRef<ReturnType<typeof setTimeout>>();
  const toques = useRef(0);

  const entregado = useCallback(() => {
    alEntregar.current?.();
    alEntregar.current = null;
  }, []);
  const esconderEn = useCallback((ms: number) => {
    clearTimeout(relojGlobo.current);
    relojGlobo.current = setTimeout(() => setGlobo(null), ms);
  }, []);
  const interrumpir = useCallback(() => {
    porDecir.current = null;
    callar();
    setHablando(false);
  }, []);

  const decir = useCallback(
    (texto: string, entregar?: () => void) => {
      interrumpir();
      clearTimeout(relojGlobo.current);
      alEntregar.current = entregar ?? null;
      setGlobo(texto);
      if (silencioRef.current || !puedeHablar()) {
        entregado();
        esconderEn(6000 + texto.length * 60);
        return;
      }
      const sonar = () => {
        porDecir.current = null;
        hablar(texto, {
          alEmpezar: () => {
            setHablando(true);
            entregado();
          },
          alTerminar: () => {
            setHablando(false);
            esconderEn(7000);
          },
          alBloquear: () => {
            setHablando(false);
            porDecir.current = sonar;
          },
        });
      };
      // El navegador no deja hablar hasta que la persona toque la página (si entró con el botón, ya la tocó). Y una
      // pestaña que quedó abierta desde ayer no saluda sola: espera a que alguien vuelva a usarla
      if (navigator.userActivation?.hasBeenActive && Date.now() - ultimoToque.current < 120_000) sonar();
      else porDecir.current = sonar;
    },
    [entregado, esconderEn, interrumpir]
  );

  useEffect(() => {
    const alTocarLaPagina = (e: Event) => {
      ultimoToque.current = Date.now();
      // lo que se toca dentro de la asistente lo maneja ella
      if (e.target instanceof Element && e.target.closest(".sofia")) return;
      porDecir.current?.();
    };
    const eventos = ["click", "keydown", "touchend"] as const;
    eventos.forEach((n) => window.addEventListener(n, alTocarLaPagina, true));
    return () => eventos.forEach((n) => window.removeEventListener(n, alTocarLaPagina, true));
  }, []);

  // Se presenta la primera vez y saluda al empezar la mañana, la tarde y la noche, aunque la pestaña quede abierta
  useEffect(() => {
    const revisar = () => {
      if (document.visibilityState !== "visible") return;
      const p = saludoPendiente(memoria, usuarioId, new Date());
      if (!p) return;
      const cual = `${p.tipo}:${p.fecha}:${p.momento}`;
      if (saludando.current === cual) return;
      saludando.current = cual;
      const texto = p.tipo === "presentacion" ? presentacion(info.nombre, info.trato) : saludo(info.trato, p.momento, p.fecha);
      decir(texto, () => marcarSaludo(memoria, usuarioId, p));
    };
    const inicio = setTimeout(revisar, 900); // que la pantalla termine de cargar
    const reloj = setInterval(revisar, 60_000);
    document.addEventListener("visibilitychange", revisar);
    return () => {
      clearTimeout(inicio);
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", revisar);
    };
  }, [decir, info, usuarioId]);

  useEffect(
    () => () => {
      clearTimeout(relojGlobo.current);
      callar();
    },
    []
  );

  function ponerPequena(si: boolean) {
    setPequena(si);
    memoria.setItem("sofia:pequena", si ? "1" : "0");
  }
  function tocarPersonaje() {
    if (pequena && !enChats) ponerPequena(false);
    if (porDecir.current) return porDecir.current();
    if (pequena && !enChats) return;
    if (hablando) {
      interrumpir();
      return esconderEn(3000);
    }
    decir(alTocar(info.trato, toques.current++));
  }
  function alternarSilencio() {
    const si = !silencio;
    setSilencio(si);
    silencioRef.current = si;
    memoria.setItem("sofia:silencio", si ? "1" : "0");
    if (si) {
      interrumpir();
      entregado();
      esconderEn(8000);
    }
  }
  function cerrarGlobo() {
    interrumpir();
    entregado();
    setGlobo(null);
  }

  return (
    <aside className={`sofia${chica ? " chica" : ""}${hablando ? " hablando" : ""}`} aria-label={`Asistente ${info.nombre}`}>
      <div className="sofia-cuerpo">
        <span className="sofia-halo" aria-hidden="true" />
        <button type="button" className="sofia-avatar" onClick={tocarPersonaje} title={info.nombre} aria-label={`Hablar con ${info.nombre}`}>
          <Suspense fallback={<span className="sofia-letra">{info.nombre[0]}</span>}>
            <Personaje estado={hablando ? "hablando" : "idle"} inicial={info.nombre[0] ?? ""} />
          </Suspense>
        </button>
        {!chica && <span className="sofia-nombre">{info.nombre}</span>}
        <div className="sofia-botones">
          <button type="button" className={silencio ? "silencio" : ""} onClick={alternarSilencio} aria-pressed={silencio} title={silencio ? "Activar la voz" : "Silenciar"} aria-label={silencio ? "Activar la voz" : "Silenciar"}>
            {silencio ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          {!chica && (
            <>
              <button type="button" onClick={() => decir(presentacion(info.nombre, info.trato))} title="Que se presente otra vez" aria-label="Que se presente otra vez">
                <RotateCcw size={14} />
              </button>
              <button
                type="button"
                onClick={() => {
                  cerrarGlobo();
                  ponerPequena(true);
                }}
                title="Hacerla pequeña"
                aria-label="Hacerla pequeña"
              >
                <Minus size={15} />
              </button>
            </>
          )}
        </div>
      </div>
      {globo && (
        <div className="sofia-globo" role="status">
          <p>{globo}</p>
          <button type="button" onClick={cerrarGlobo} aria-label="Cerrar el mensaje">
            <X size={14} />
          </button>
        </div>
      )}
    </aside>
  );
}
