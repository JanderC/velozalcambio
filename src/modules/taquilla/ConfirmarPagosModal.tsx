import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, CheckCheck, Image as IconoImagen, Loader2, MessageCircle, Search, ShieldCheck, X } from "lucide-react";
import { Modal } from "../../components/common/Modal";
import { ApiError } from "../../api/client";
import { getUrlComprobante } from "../../api/cuentasCorrientes.api";
import { confirmarSolicitudTaquilla, type SolicitudTaquilla, type Taquilla } from "../../api/taquilla.api";
import { formatearMonto, sumarDecimales } from "../../utils/montos";

function dinero(monto: string, codigo: string) {
  const numero = formatearMonto(monto.replace(/^-/, ""));
  return codigo === "COP" ? `$${numero}` : codigo === "VES" ? `Bs. ${numero}` : `${numero} ${codigo}`;
}
const fechaHora = (f: string) => new Date(f).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", hour: "numeric", minute: "2-digit" });
const hora = (f: string) => new Date(f).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" });
const referenciaDe = (s: SolicitudTaquilla) => (s.descripcion ?? "").split(" · ")[1]?.trim() || "—";
/** Cuánto lleva esperando: "hace 25 min", "hace 3 h". */
function espera(f: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(f).getTime()) / 60000));
  if (min < 60) return `hace ${min} min`;
  if (min < 48 * 60) return `hace ${Math.round(min / 60)} h`;
  return `hace ${Math.round(min / 1440)} días`;
}
/** Dónde quedó confirmada: "en Taquilla 2 por Gisbel · 10:42". */
export function textoConfirmada(s: SolicitudTaquilla) {
  return [`Confirmado ${s.confirmado_caja_nombre ? `en ${s.confirmado_caja_nombre}` : "en Confirmaciones"}`, s.confirmado_por_nombre ? `por ${s.confirmado_por_nombre}` : null, s.confirmado_en ? hora(s.confirmado_en) : null]
    .filter(Boolean)
    .join(" · ");
}

type Pestana = "por-confirmar" | "confirmadas";

/**
 * Confirmar pagos: las transferencias que llegaron "por confirmar" (Western, Zelle… tardan en verificarse) juntas en
 * una ventana, con el comprobante a la vista. Se confirman una por una o varias de una vez; cada una queda marcada
 * "Confirmado en Taquilla N" y pasa a la lista para pagarse. La otra pestaña muestra todo lo confirmado hoy y dónde.
 */
export function ConfirmarPagosModal({
  taquilla,
  onCambio,
  onAvisar,
  onCerrar,
}: {
  taquilla: Taquilla;
  onCambio: (t: Taquilla) => void;
  onAvisar: (s: SolicitudTaquilla) => void;
  onCerrar: () => void;
}) {
  const [pestana, setPestana] = useState<Pestana>("por-confirmar");
  const [buscar, setBuscar] = useState("");
  const [medio, setMedio] = useState("");
  const [elegidas, setElegidas] = useState<Set<number>>(new Set());
  const [confirmando, setConfirmando] = useState<Set<number>>(new Set());
  // las que se acaban de confirmar en esta ventana: siguen a la vista, en verde, hasta cerrarla
  const [recien, setRecien] = useState<Map<number, SolicitudTaquilla>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [viendo, setViendo] = useState<SolicitudTaquilla | null>(null);

  const coincide = (s: SolicitudTaquilla) => {
    const t = buscar.trim().toLowerCase();
    if (medio && s.canal_nombre !== medio) return false;
    if (!t) return true;
    return [s.cliente_nombre, s.cliente_telefono, s.cliente_cedula, s.descripcion, s.cliente_referencia, s.registrado_por_nombre].some((v) => (v ?? "").toLowerCase().includes(t));
  };
  const sinConfirmar = useMemo(() => taquilla.pendientes.filter((s) => s.estado_confirmacion === "EN_PROCESO"), [taquilla]);
  // las recién confirmadas se quedan en su lugar (ya no vienen como "en proceso")
  const porConfirmar = useMemo(() => {
    const ids = new Set(sinConfirmar.map((s) => s.id));
    return [...sinConfirmar, ...[...recien.values()].filter((s) => !ids.has(s.id))].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id);
  }, [sinConfirmar, recien]);
  const confirmadas = taquilla.confirmadasHoy ?? [];
  const lista = (pestana === "por-confirmar" ? porConfirmar : confirmadas).filter(coincide);
  const medios = [...new Set((pestana === "por-confirmar" ? porConfirmar : confirmadas).map((s) => s.canal_nombre))].sort();
  const elegibles = lista.filter((s) => !recien.has(s.id));
  const elegidasVisibles = elegibles.filter((s) => elegidas.has(s.id));
  const totales = (filas: SolicitudTaquilla[]) => {
    const m = new Map<string, string>();
    for (const s of filas) m.set(s.moneda_codigo, sumarDecimales(m.get(s.moneda_codigo) ?? "0", s.monto));
    return [...m.entries()].map(([c, t]) => dinero(t, c)).join(" + ");
  };

  // con Esc se cierra primero el comprobante, no toda la ventana
  useEffect(() => {
    if (!viendo) return;
    const alPresionar = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        setViendo(null);
      }
    };
    document.addEventListener("keydown", alPresionar, true);
    return () => document.removeEventListener("keydown", alPresionar, true);
  }, [viendo]);

  async function confirmar(filas: SolicitudTaquilla[]) {
    if (!filas.length) return;
    const pregunta =
      filas.length === 1
        ? `¿Confirmar la transferencia de ${filas[0]!.cliente_nombre} por ${dinero(filas[0]!.monto, filas[0]!.moneda_codigo)}? Queda lista para pagarse.`
        : `¿Confirmar ${filas.length} transferencias por ${totales(filas)}? Quedan listas para pagarse.`;
    if (!window.confirm(pregunta)) return;
    setError(null);
    const fallas: string[] = [];
    let ultima: Taquilla | null = null;
    // de a una: si una falla (ya la confirmó otra taquilla, se anuló) las demás siguen
    for (const s of filas) {
      setConfirmando((c) => new Set(c).add(s.id));
      try {
        ultima = await confirmarSolicitudTaquilla(s.id);
        const confirmada = ultima.confirmadasHoy?.find((x) => x.id === s.id) ?? { ...s, estado_confirmacion: "CONFIRMADA" as const, confirmado_en: new Date().toISOString(), confirmado_caja_nombre: ultima.caja.nombre };
        setRecien((r) => new Map(r).set(s.id, confirmada));
        setElegidas((e) => {
          const n = new Set(e);
          n.delete(s.id);
          return n;
        });
      } catch (e) {
        fallas.push(`${s.cliente_nombre}: ${e instanceof ApiError ? e.message : "error de conexión"}`);
      } finally {
        setConfirmando((c) => {
          const n = new Set(c);
          n.delete(s.id);
          return n;
        });
      }
    }
    if (ultima) onCambio(ultima);
    if (fallas.length) setError(`No se pudieron confirmar: ${fallas.join(" · ")}`);
  }

  const alternar = (id: number) =>
    setElegidas((e) => {
      const n = new Set(e);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const todasElegidas = elegibles.length > 0 && elegidasVisibles.length === elegibles.length;
  const ocupado = confirmando.size > 0;

  return (
    <Modal titulo={`Confirmar pagos · ${taquilla.caja.nombre}`} ancho="ancho" onCerrar={onCerrar}>
      <div className="tqh tqc">
        <div className="tqc-resumen">
          <div className={`tqc-cifra ${sinConfirmar.length ? "pendiente" : "al-dia"}`}>
            <strong>{sinConfirmar.length}</strong>
            <span>por confirmar{sinConfirmar.length ? ` · ${totales(sinConfirmar)}` : ""}</span>
          </div>
          <div className="tqc-cifra hechas">
            <strong>{confirmadas.length}</strong>
            <span>confirmadas hoy</span>
          </div>
          <p>
            <ShieldCheck size={15} /> Confirmá solo cuando el pago ya se vea en la cuenta o el medio (Western, Zelle…) lo haya verificado. Confirmada, pasa a la lista para pagarse.
          </p>
        </div>

        <nav className="tqh-pestanas" role="tablist">
          <button type="button" role="tab" aria-selected={pestana === "por-confirmar"} className={pestana === "por-confirmar" ? "activo" : ""} onClick={() => (setPestana("por-confirmar"), setMedio(""))}>
            Por confirmar <span>{sinConfirmar.length}</span>
          </button>
          <button type="button" role="tab" aria-selected={pestana === "confirmadas"} className={pestana === "confirmadas" ? "activo" : ""} onClick={() => (setPestana("confirmadas"), setMedio(""))}>
            Confirmadas hoy <span>{confirmadas.length}</span>
          </button>
        </nav>

        <div className="tqc-filtros">
          <label className="tqc-buscar">
            <Search size={16} />
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar cliente, cédula, referencia…" autoFocus />
            {buscar && (
              <button type="button" onClick={() => setBuscar("")} aria-label="Borrar búsqueda">
                <X size={14} />
              </button>
            )}
          </label>
          {medios.length > 1 && (
            <div className="tqh-rapidos">
              <button type="button" className={medio === "" ? "activo" : ""} onClick={() => setMedio("")}>
                Todos
              </button>
              {medios.map((m) => (
                <button key={m} type="button" className={medio === m ? "activo" : ""} onClick={() => setMedio(m)}>
                  {m}
                </button>
              ))}
            </div>
          )}
        </div>

        {error && <p className="cc-form-error">{error}</p>}

        {pestana === "por-confirmar" && elegibles.length > 0 && (
          <div className="tqc-barra">
            <label className="tqc-todas">
              <input type="checkbox" checked={todasElegidas} onChange={() => setElegidas(todasElegidas ? new Set() : new Set(elegibles.map((s) => s.id)))} />
              {todasElegidas ? "Quitar todas" : "Elegir todas"}
            </label>
            <button type="button" className="tq-confirmar tqc-varias" disabled={!elegidasVisibles.length || ocupado} onClick={() => void confirmar(elegidasVisibles)}>
              {ocupado ? <Loader2 size={17} className="girando" /> : <CheckCheck size={17} />}
              {elegidasVisibles.length ? `Confirmar ${elegidasVisibles.length} · ${totales(elegidasVisibles)}` : "Elegí las que ya llegaron"}
            </button>
          </div>
        )}

        <div className="tqc-lista">
          {lista.length === 0 && (
            <div className="tqc-vacio">
              <CheckCircle2 size={34} />
              <p>{buscar || medio ? "Nada coincide con la búsqueda." : pestana === "por-confirmar" ? "No hay pagos por confirmar. Todo al día." : "Hoy todavía no se confirmó ninguna transferencia."}</p>
            </div>
          )}
          {lista.map((s) => {
            const hecha = pestana === "confirmadas" ? s : recien.get(s.id);
            const enCurso = confirmando.has(s.id);
            return (
              <article key={s.id} className={`tqc-tarjeta ${hecha ? "confirmada" : ""} ${elegidas.has(s.id) ? "elegida" : ""}`}>
                {!hecha && pestana === "por-confirmar" && <input type="checkbox" className="tqc-check" checked={elegidas.has(s.id)} onChange={() => alternar(s.id)} aria-label={`Elegir a ${s.cliente_nombre}`} />}
                {hecha && <CheckCircle2 size={22} className="tqc-check-hecho" />}
                <div className="tqc-datos">
                  <strong>{s.cliente_nombre}</strong>
                  <span>
                    <span className="tqc-medio">{s.canal_nombre}</span> Ref: <b>{referenciaDe(s)}</b>
                  </span>
                  <small>
                    Cargada {fechaHora(s.fecha)} por {s.registrado_por_nombre}
                    {!hecha && <em> · {espera(s.fecha)}</em>}
                  </small>
                  {hecha && (
                    <span className="tqc-sello">
                      <ShieldCheck size={14} /> {textoConfirmada(hecha)}
                      {pestana === "confirmadas" && <b className={s.pagado_en ? "pagada" : ""}>{s.pagado_en ? `· pagada ${s.pagado_caja_nombre ? `en ${s.pagado_caja_nombre}` : ""}` : "· por pagar"}</b>}
                    </span>
                  )}
                </div>
                <div className="tqc-monto">
                  <span>Recibe</span>
                  <strong>{dinero(s.monto, s.moneda_codigo)}</strong>
                </div>
                <div className="tqc-acciones">
                  {s.tiene_comprobante && (
                    <button type="button" className="tqc-ver" onClick={() => setViendo(s)} title="Ver la imagen del comprobante">
                      <IconoImagen size={15} /> Comprobante
                    </button>
                  )}
                  {!hecha ? (
                    <button type="button" className="tq-confirmar" disabled={ocupado} onClick={() => void confirmar([s])}>
                      {enCurso ? <Loader2 size={17} className="girando" /> : <CheckCircle2 size={17} />} {enCurso ? "Confirmando…" : "Confirmar"}
                    </button>
                  ) : (
                    s.cliente_telefono &&
                    !s.pagado_en && (
                      <button type="button" className="tqc-ver" onClick={() => onAvisar(hecha)} title="Avisarle por WhatsApp que ya puede retirar">
                        <MessageCircle size={15} /> Avisar
                      </button>
                    )
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
      {viendo && <VerComprobante s={viendo} onCerrar={() => setViendo(null)} />}
    </Modal>
  );
}

/** La imagen del comprobante, encima de la lista. */
function VerComprobante({ s, onCerrar }: { s: SolicitudTaquilla; onCerrar: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getUrlComprobante(s.id)
      .then(setUrl)
      .catch((e) => setError((e as Error).message));
  }, [s.id]);
  return (
    <div className="tqc-visor" onClick={onCerrar}>
      <div className="tqc-visor-caja" onClick={(e) => e.stopPropagation()}>
        <header>
          <strong>
            {s.cliente_nombre} · {dinero(s.monto, s.moneda_codigo)}
          </strong>
          <button type="button" onClick={onCerrar} aria-label="Cerrar comprobante">
            <X size={18} />
          </button>
        </header>
        {error ? <p className="cc-form-error">{error}</p> : url ? <img src={url} alt={`Comprobante de ${s.cliente_nombre}`} /> : <p className="tqh-vacio">Cargando…</p>}
      </div>
    </div>
  );
}
