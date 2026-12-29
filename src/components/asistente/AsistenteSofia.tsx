import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Heart, Maximize2, Minus, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import { asistenteApi, type EstadoAsistente } from "../../api/asistente.api";
import { ApiError } from "../../api/client";
import { useTaquillas } from "../../hooks/useTaquillas";
import type { EstadoAvatar } from "./avatar3d";
import Chat, { type Entrante } from "./Chat";
import { alTocar, animo, listaParaAyudar, marcarSaludo, presentacion, saludo, saludoPendiente } from "./mensajes";
import { callar, hablar, puedeHablar } from "./voz";
import { AYUDA, interpretarOrden } from "./navegacion";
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

  // al abrir el chat se vuelve a preguntar: pudo quedar conectada sin que se recargara la página
  const refrescar = useCallback(() => {
    asistenteApi.estado().then(setInfo, () => {});
  }, []);

  return info ? <Sofia key={usuarioId} info={info} usuarioId={usuarioId} onRefrescar={refrescar} /> : null;
}

function Sofia({ info, usuarioId, onRefrescar }: { info: EstadoAsistente; usuarioId: number; onRefrescar(): void }) {
  const [abierta, setAbierta] = useState(false);
  const [usada, setUsada] = useState(false); // el chat se monta al primer toque y luego solo se esconde
  const [enChat, setEnChat] = useState<EstadoAvatar>("idle");
  const [entrante, setEntrante] = useState<Entrante | null>(null);
  const [globo, setGlobo] = useState<string | null>(null);
  const [hablando, setHablando] = useState(false);
  const [silencio, setSilencio] = useState(() => memoria.getItem("sofia:silencio") === "1");
  const [pequena, setPequena] = useState(() => memoria.getItem("sofia:pequena") === "1");
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const taquillas = useTaquillas();
  // En WhatsApp esa esquina tiene la lista de chats: ahí se hace a un lado
  const enChats = pathname.startsWith("/whatsapp");
  const chica = pequena || enChats;

  const silencioRef = useRef(silencio);
  const porDecir = useRef<(() => void) | null>(null); // lo que espera el primer toque en la página
  const ultimoToque = useRef(Date.now()); // para no hablarle a una sala vacía
  const alEntregar = useRef<(() => void) | null>(null); // se llama cuando el mensaje ya se oyó (o se leyó)
  const saludando = useRef("");
  const relojGlobo = useRef<ReturnType<typeof setTimeout>>();
  const toques = useRef(0);
  const animos = useRef(Math.floor(Math.random() * 1000)); // empieza en cualquiera y va rotando
  const abiertaRef = useRef(abierta);
  abiertaRef.current = abierta;
  const entrantes = useRef(0);
  const decirEnChat = useCallback((texto: string, voz = true) => setEntrante({ n: ++entrantes.current, texto, decir: voz }), []);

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
    // breve: un aviso de paso («Listo: Confirmaciones»), que no se quede tapando la ventana
    (texto: string, entregar?: () => void, breve = false) => {
      // con el chat abierto, lo que tenga que decir lo dice ahí
      if (abiertaRef.current) {
        decirEnChat(texto);
        entregar?.();
        return;
      }
      interrumpir();
      clearTimeout(relojGlobo.current);
      alEntregar.current = entregar ?? null;
      setGlobo(texto);
      if (silencioRef.current || !puedeHablar()) {
        entregado();
        esconderEn(breve ? 2500 : 6000 + texto.length * 60);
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
            esconderEn(breve ? 1200 : 7000);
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
    [decirEnChat, entregado, esconderEn, interrumpir]
  );

  // Al irse a una ventana el chat se esconde y calla lo que sonaba: el aviso se dice justo después
  const [anuncio, setAnuncio] = useState<{ texto: string } | null>(null);
  useEffect(() => {
    if (anuncio) decir(anuncio.texto, undefined, true);
  }, [anuncio, decir]);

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
  function abrirChat() {
    // lo que estaba en el globo o esperando a sonar pasa al chat; la primera vez, además, te recibe
    const pendiente = !!porDecir.current;
    const primero = globo ?? (usada ? null : info.configured ? listaParaAyudar(info.trato) : alTocar(info.trato, toques.current++));
    porDecir.current = null;
    clearTimeout(relojGlobo.current);
    entregado();
    setGlobo(null);
    setUsada(true);
    setAbierta(true);
    // si ya se estaba oyendo, no se repite en voz alta
    if (primero) decirEnChat(primero, !hablando && (pendiente || !globo));
    onRefrescar();
  }
  function cerrarChat() {
    setAbierta(false);
    interrumpir();
  }
  // el «−» del chat: lo quita y la deja pequeña en la esquina
  function minimizar() {
    cerrarChat();
    ponerPequena(true);
  }
  function tocarPersonaje() {
    if (abierta) return interrumpir();
    abrirChat();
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

  /** «Llévame a…»: se hace aquí mismo, sin IA y al instante. null = no era una orden de ir a un sitio. */
  function ordenar(texto: string, continua: boolean) {
    const orden = interpretarOrden(texto, { ruta: pathname, taquillas: taquillas.filter((t) => t.activo) });
    if (!orden) return null;
    if (orden.tipo === "ayuda") return { respuesta: AYUDA, cierra: false };
    if (orden.tipo === "cerrar") {
      cerrarChat();
      return { respuesta: "Aquí quedo.", cierra: true };
    }
    let respuesta = "Listo, volví atrás.";
    if (orden.tipo === "ir") {
      navigate(orden.ruta, { state: { pedido: orden.pedido }, replace: orden.ruta === pathname });
      respuesta = `Listo: ${orden.nombre}${orden.pedido.buscar ? `, buscando «${orden.pedido.buscar}»` : ""}.`;
    } else if ((window.history.state as { idx?: number } | null)?.idx) navigate(-1);
    else navigate("/");
    // el chat se quita para dejar ver la ventana; en computador y con conversación continua se queda escuchando
    const cierra = !continua || window.matchMedia("(max-width: 768px)").matches;
    if (cierra) {
      cerrarChat();
      setAnuncio({ texto: respuesta });
    }
    return { respuesta, cierra };
  }

  return (
    <aside className={`sofia${abierta ? " abierta" : chica ? " chica" : ""}${hablando ? " hablando" : ""}`} aria-label={`Asistente ${info.nombre}`}>
      <div className="sofia-cuerpo">
        <span className="sofia-halo" aria-hidden="true" />
        <button type="button" className="sofia-avatar" onClick={tocarPersonaje} title={info.nombre} aria-label={abierta ? info.nombre : `Abrir el chat con ${info.nombre}`}>
          <Suspense fallback={<span className="sofia-letra">{info.nombre[0]}</span>}>
            <Personaje estado={hablando ? "hablando" : abierta ? enChat : "idle"} inicial={info.nombre[0] ?? ""} />
          </Suspense>
        </button>
        {!chica && !abierta && <span className="sofia-nombre">{info.nombre}</span>}
        {!abierta && (
          <div className="sofia-botones">
            <button type="button" className="sofia-animo" onClick={() => decir(animo(info.trato, animos.current++, Math.random()))} title="Dime algo bonito" aria-label="Dime algo bonito">
              <Heart size={14} />
            </button>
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
            {pequena && !enChats && (
              <button type="button" onClick={() => ponerPequena(false)} title="Hacerla grande" aria-label="Hacerla grande">
                <Maximize2 size={13} />
              </button>
            )}
          </div>
        )}
      </div>
      {globo && !abierta && (
        <div className="sofia-globo" role="status">
          <p>{globo}</p>
          <button type="button" onClick={cerrarGlobo} aria-label="Cerrar el mensaje">
            <X size={14} />
          </button>
        </div>
      )}
      {usada && <Chat info={info} abierto={abierta} silencio={silencio} entrante={entrante} onSilencio={alternarSilencio} onCerrar={cerrarChat} onMinimizar={minimizar} onEstado={setEnChat} onOrden={ordenar} />}
    </aside>
  );
}
