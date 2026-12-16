import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, History, Search, X } from "lucide-react";
import { getHistorialModulo, type EstadoHistorial, type FilaHistorial, type HistorialModulo } from "../../api/cuentasCorrientes.api";
import { formatearMonto } from "../../utils/montos";
import "../cajaFuerte/libroCaja.css";
import "./historialConfirmaciones.css";

const hoyBogota = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());

const ESTADOS: Record<EstadoHistorial, string> = {
  EN_PROCESO: "En proceso",
  POR_PAGAR: "Por pagar",
  PAGADA: "Pagada",
  ANULADA: "Anulada",
  OK: "Registrada",
};

/** 1500.5 -> 1.500,50 (o sin decimales si son ceros) */
function cifra(valor: string) {
  const v = valor.replace(/^-/, "");
  const [entero = "0", decimal = ""] = v.split(".");
  const dec = decimal.replace(/0+$/, "").slice(0, 2);
  return `${formatearMonto(entero)}${dec ? `,${dec.padEnd(2, "0")}` : ""}`;
}

function fechaYHora(fecha: string) {
  const d = new Date(fecha);
  return {
    dia: d.toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", year: "2-digit" }),
    hora: d.toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" }),
  };
}

function conResaltado(texto: string, buscar: string): ReactNode {
  const q = buscar.trim();
  const i = q ? texto.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return texto;
  return (
    <>
      {texto.slice(0, i)}
      <mark>{texto.slice(i, i + q.length)}</mark>
      {texto.slice(i + q.length)}
    </>
  );
}

/** "Compra Nequi · 12345678 Juan (1.000 USD a 3.900)" → operación y referencia por separado */
function partes(descripcion: string) {
  const i = descripcion.indexOf(" · ");
  return i < 0 ? { operacion: descripcion, referencia: "" } : { operacion: descripcion.slice(0, i), referencia: descripcion.slice(i + 3) };
}

function textoOperacion(f: FilaHistorial) {
  if (!f.cantidad_base || !f.tasa) return null;
  const cantidad = `${cifra(f.cantidad_base)}${f.moneda_base ? ` ${f.moneda_base}` : ""}`;
  return f.tasa_es_porcentaje ? `${cantidad} · ${cifra(String(Number(f.tasa) * 100))}%` : `${cantidad} × ${cifra(f.tasa)}`;
}

const nombreMedio = (m: string | null) => (m ? m.replace(/_/g, " ").toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()) : "");

/**
 * Historial de Confirmaciones a pantalla completa: todas las confirmaciones del día (o de un rango), fila por fila como en
 * Caja Fuerte, con filtros. Marca las posibles dobles: mismo cliente con el mismo monto, o el mismo número de referencia.
 */
export function HistorialConfirmaciones({ onCerrar, onAbrirCuenta }: { onCerrar: () => void; onAbrirCuenta: (cuentaId: number) => void }) {
  const [desde, setDesde] = useState(hoyBogota);
  const [hasta, setHasta] = useState(hoyBogota);
  const [buscar, setBuscar] = useState("");
  const [buscarYa, setBuscarYa] = useState("");
  const [medio, setMedio] = useState("");
  const [estado, setEstado] = useState<EstadoHistorial | "">("");
  const [usuarioId, setUsuarioId] = useState<number | "">("");
  const [soloDobles, setSoloDobles] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<HistorialModulo | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pedido = useRef(0);

  // la búsqueda espera a que se deje de escribir
  useEffect(() => {
    const t = setTimeout(() => setBuscarYa(buscar), 350);
    return () => clearTimeout(t);
  }, [buscar]);
  useEffect(() => setPagina(1), [desde, hasta, buscarYa, medio, estado, usuarioId, soloDobles]);

  useEffect(() => {
    if (!desde || !hasta) return;
    const n = ++pedido.current;
    setCargando(true);
    setError(null);
    getHistorialModulo({ modulo: "CAJA", desde, hasta, buscar: buscarYa, medio, estado, usuarioId, soloDobles, pagina, porPagina: 100 })
      .then((d) => n === pedido.current && setDatos(d))
      .catch((e: Error) => n === pedido.current && setError(e.message || "No se pudo cargar el historial"))
      .finally(() => n === pedido.current && setCargando(false));
  }, [desde, hasta, buscarYa, medio, estado, usuarioId, soloDobles, pagina]);

  // Escape cierra
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [onCerrar]);

  const filas = datos?.filas ?? [];
  const pag = datos?.paginacion;

  return (
    <div className="hc-fondo" onClick={onCerrar}>
      <div className="hc-caja" role="dialog" aria-modal="true" aria-label="Historial de confirmaciones" onClick={(e) => e.stopPropagation()}>
        <div className="hc-encabezado">
          <h3>
            <History size={18} /> Historial de confirmaciones
          </h3>
          <button className="hc-cerrar" onClick={onCerrar} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div className="lc-barra hc-filtros">
          <label className="hc-fecha">
            Desde
            <input type="date" value={desde} max={hoyBogota()} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label className="hc-fecha">
            Hasta
            <input type="date" value={hasta} max={hoyBogota()} onChange={(e) => setHasta(e.target.value)} />
          </label>
          <div className="lc-buscar">
            <Search size={16} />
            <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar cliente, teléfono, referencia o quién la hizo" autoFocus />
            {buscar && (
              <button onClick={() => setBuscar("")} aria-label="Borrar búsqueda">
                ×
              </button>
            )}
          </div>
          <select value={medio} onChange={(e) => setMedio(e.target.value)} aria-label="Medio">
            <option value="">Todos los medios</option>
            {(datos?.medios ?? []).map((m) => (
              <option key={m} value={m}>
                {nombreMedio(m)}
              </option>
            ))}
          </select>
          <select value={estado} onChange={(e) => setEstado(e.target.value as EstadoHistorial | "")} aria-label="Estado">
            <option value="">Todos los estados</option>
            {(Object.keys(ESTADOS) as EstadoHistorial[]).map((k) => (
              <option key={k} value={k}>
                {ESTADOS[k]}
              </option>
            ))}
          </select>
          <select value={usuarioId} onChange={(e) => setUsuarioId(e.target.value ? Number(e.target.value) : "")} aria-label="Quién la hizo">
            <option value="">Todos los usuarios</option>
            {(datos?.usuarios ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.nombre}
              </option>
            ))}
          </select>
          <button type="button" className={`hc-dobles ${soloDobles ? "activo" : ""}`} onClick={() => setSoloDobles((v) => !v)} aria-pressed={soloDobles}>
            <AlertTriangle size={15} /> Posibles dobles{datos ? ` (${datos.dobles})` : ""}
          </button>
        </div>

        <div className="hc-resumen">
          <span>
            <b>{pag?.total ?? 0}</b> confirmaciones
          </span>
          {(datos?.totales ?? []).map((t) => (
            <span key={t.moneda}>
              <span className={`lc-moneda lc-moneda-${t.moneda.toLowerCase()}`}>{t.moneda}</span> le debemos <b>{cifra(t.entra ?? "0")}</b> · nos deben{" "}
              <b>{cifra(t.sale ?? "0")}</b>
            </span>
          ))}
          {!!datos?.dobles && !soloDobles && <span className="hc-aviso-dobles">Hay {datos.dobles} filas que pueden ser dobles: están marcadas en rojo.</span>}
        </div>

        {error && <p className="hc-error">{error}</p>}

        <div className={`lc-marco hc-marco ${cargando ? "cargando" : ""}`}>
          <table className="lc-tabla">
            <thead>
              <tr>
                <th className="lc-col-fecha">Fecha y hora</th>
                <th>Cliente</th>
                <th>Operación</th>
                <th className="lc-col-desc">Referencia · quién envió</th>
                <th>Medio</th>
                <th>Cantidad · tasa</th>
                <th className="lc-num">Monto</th>
                <th>Estado</th>
                <th>Hizo</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const fh = fechaYHora(f.fecha);
                const { operacion, referencia } = partes(f.descripcion);
                const doble = f.doble_monto || f.doble_ref;
                const motivo = [f.doble_ref && "el mismo número de referencia", f.doble_monto && "el mismo cliente con el mismo monto"].filter(Boolean).join(" y ");
                return (
                  <tr key={f.id} className={`${doble ? "hc-doble" : ""} ${f.estado === "ANULADA" ? "hc-anulada" : ""}`}>
                    <td className="lc-col-fecha">
                      {fh.dia} <span className="lc-col-hora">{fh.hora}</span>
                    </td>
                    <td className="lc-cliente">
                      <button type="button" className="hc-cliente" onClick={() => onAbrirCuenta(f.cuenta_id)} title="Abrir la hoja de este cliente">
                        {conResaltado(f.cliente, buscarYa)}
                      </button>
                      {doble && (
                        <span className="hc-marca-doble" title={`Posible doble: hay otra confirmación con ${motivo}`}>
                          ¿Doble?
                        </span>
                      )}
                    </td>
                    <td>{conResaltado(operacion, buscarYa)}</td>
                    <td className="lc-col-desc" title={referencia}>
                      {referencia ? conResaltado(referencia, buscarYa) : <span className="lc-gris">—</span>}
                    </td>
                    <td>{nombreMedio(f.medio) || <span className="lc-gris">—</span>}</td>
                    <td className="lc-operacion">{textoOperacion(f) ?? <span className="lc-gris">—</span>}</td>
                    <td className={`lc-num ${f.monto.startsWith("-") ? "lc-egreso" : "lc-ingreso"}`}>
                      <span className={`lc-moneda lc-moneda-${f.moneda.toLowerCase()}`}>{f.moneda}</span> {f.monto.startsWith("-") ? "−" : ""}
                      {cifra(f.monto)}
                    </td>
                    <td>
                      <span className={`hc-estado hc-estado-${f.estado.toLowerCase()}`}>{ESTADOS[f.estado]}</span>
                    </td>
                    <td className="lc-usuario">{f.usuario ? conResaltado(f.usuario, buscarYa) : "—"}</td>
                  </tr>
                );
              })}
              {filas.length === 0 && (
                <tr>
                  <td colSpan={9} className="lc-vacio">
                    {cargando ? "Cargando…" : soloDobles ? "No hay posibles dobles en estas fechas." : "No hay confirmaciones en estas fechas con esos filtros."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {pag && pag.paginas > 1 && (
          <div className="hc-paginas">
            <button type="button" disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)}>
              <ChevronLeft size={16} /> Anterior
            </button>
            <span>
              Página {pag.pagina} de {pag.paginas}
            </span>
            <button type="button" disabled={pagina >= pag.paginas} onClick={() => setPagina((p) => p + 1)}>
              Siguiente <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
