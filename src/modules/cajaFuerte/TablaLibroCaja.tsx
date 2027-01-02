import { Fragment, useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import type { CorreccionCaja, DatosMovimientoCaja, MovimientoCajaFuerte } from "../../api/cajaFuerte.api";
import { formatearMonto } from "../../utils/montos";
import "./libroCaja.css";

const SIMBOLO: Record<string, string> = { USD: "US$", COP: "$", EUR: "€" };

/** 1500 -> 1.500,00 */
function fijo(valor: string) {
  const v = valor.replace(/^-/, "");
  const [entero = "0", decimal = ""] = v.split(".");
  return `${formatearMonto(entero)},${`${decimal}00`.slice(0, 2)}`;
}
const dinero = (valor: string, codigo: string) => `${SIMBOLO[codigo] ?? ""} ${fijo(valor)}`.trim();

function fechaYHora(fecha: string) {
  const d = new Date(fecha);
  return {
    dia: d.toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", year: "2-digit" }),
    hora: d.toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" }),
  };
}

/** "50.000 VES × 3,1" · "390.000 COP ÷ 3.900" · "1.000 USD · comisión 4%" */
function textoOperacion(m: MovimientoCajaFuerte) {
  const o = m.operacion;
  if (!o?.cantidad) return null;
  const cantidad = `${formatearMonto(o.cantidad)}${o.moneda ? ` ${o.moneda}` : ""}`;
  if (o.comisionPct) return `${cantidad} · comisión ${formatearMonto(o.comisionPct)}%`;
  return o.tasa ? `${cantidad} ${o.divide ? "÷" : "×"} ${formatearMonto(o.tasa)}` : cantidad;
}

const resumen = (d: DatosMovimientoCaja) => `${d.tipo === "INGRESO" ? "Ingreso" : "Egreso"} ${dinero(d.monto, d.moneda)} · ${d.concepto}`;

/** Quién corrigió, cuándo, por qué y cómo estaba antes. */
function Historial({ lista }: { lista: CorreccionCaja[] }) {
  return (
    <ul className="lc-historial">
      {lista.map((c, i) => {
        const f = fechaYHora(c.fecha);
        return (
          <li key={i}>
            <b>
              {c.accion === "ELIMINADO" ? "Eliminado" : "Editado"} por {c.usuario ?? "—"}
            </b>{" "}
            el {f.dia} {f.hora} · Motivo: {c.motivo}
            <span>Antes: {resumen(c.antes)}</span>
            {c.despues && <span>Quedó: {resumen(c.despues)}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** Resalta lo buscado dentro del texto. */
function conResaltado(texto: string, buscar: string): ReactNode {
  const q = buscar.trim();
  if (!q) return texto;
  const i = texto.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return texto;
  return (
    <>
      {texto.slice(0, i)}
      <mark>{texto.slice(i, i + q.length)}</mark>
      {texto.slice(i + q.length)}
    </>
  );
}

/** El monto con la moneda al lado: [USD] 100,00 */
function ConMoneda({ monto, codigo }: { monto: string; codigo: string }) {
  return (
    <>
      <span className={`lc-moneda lc-moneda-${codigo.toLowerCase()}`}>{codigo}</span> {fijo(monto)}
    </>
  );
}

const ORIGEN: Record<MovimientoCajaFuerte["origen"], string> = {
  CLIENTE: "Cliente",
  VENTANILLA: "Ventanilla",
  ENTRE_CAJAS: "Entre cajas",
  MANUAL: "Manual",
};

/**
 * Los movimientos de una caja como hoja de Excel: una fila por movimiento, con fecha y hora, cliente, descripción,
 * ingreso o egreso, la operación (cantidad y tasa), cómo quedó el saldo de esa moneda y quién lo hizo.
 */
export function TablaLibroCaja({
  movimientos,
  buscar = "",
  resaltados,
  cargando,
  vacio,
  onCorregir,
}: {
  movimientos: MovimientoCajaFuerte[];
  buscar?: string;
  resaltados?: Set<number>;
  cargando?: boolean;
  vacio: string;
  onCorregir?: (m: MovimientoCajaFuerte) => void; // solo para quien tiene el permiso
}) {
  const [abierto, setAbierto] = useState<number | null>(null);
  return (
    <div className={`lc-marco ${cargando ? "cargando" : ""}`}>
      <table className="lc-tabla">
        <thead>
          <tr>
            <th className="lc-col-fecha">Fecha y hora</th>
            <th>Cliente</th>
            <th className="lc-col-desc">Descripción</th>
            <th className="lc-num">Ingreso</th>
            <th className="lc-num">Egreso</th>
            <th>Operación · tasa</th>
            <th className="lc-num">Saldo</th>
            <th>Hizo</th>
          </tr>
        </thead>
        <tbody>
          {movimientos.map((m) => {
            const f = fechaYHora(m.fecha);
            const saldo = m.codigo === "USD" ? m.saldoUsd : m.codigo === "COP" ? m.saldoCop : m.saldoEur;
            const operacion = textoOperacion(m);
            return (
              <Fragment key={m.id}>
              <tr className={`${resaltados?.has(m.id) ? "lc-nuevo" : ""} ${m.anulado ? "lc-anulado" : ""}`}>
                <td className="lc-col-fecha">
                  {f.dia} <span className="lc-col-hora">{f.hora}</span>
                </td>
                <td className="lc-cliente">{m.cliente ? conResaltado(m.cliente, buscar) : <span className="lc-gris">—</span>}</td>
                <td className="lc-col-desc" title={m.concepto}>
                  <span className={`lc-origen lc-origen-${m.origen.toLowerCase()}`}>{ORIGEN[m.origen]}</span>
                  {!!m.historial?.length && (
                    <button type="button" className={`lc-marca ${m.anulado ? "eliminado" : ""}`} onClick={() => setAbierto((a) => (a === m.id ? null : m.id))} aria-expanded={abierto === m.id} title="Ver quién lo cambió y cómo estaba">
                      {m.anulado ? "Eliminado" : "Editado"}
                    </button>
                  )}
                  {conResaltado(m.concepto, buscar)}
                </td>
                <td className="lc-num lc-ingreso">{m.tipo === "INGRESO" && <ConMoneda monto={m.anulado ? (m.historial?.at(-1)?.antes.monto ?? m.monto) : m.monto} codigo={m.codigo} />}</td>
                <td className="lc-num lc-egreso">{m.tipo === "EGRESO" && <ConMoneda monto={m.anulado ? (m.historial?.at(-1)?.antes.monto ?? m.monto) : m.monto} codigo={m.codigo} />}</td>
                <td className="lc-operacion">{operacion ?? <span className="lc-gris">—</span>}</td>
                <td className="lc-num lc-saldo">{saldo != null ? dinero(saldo, m.codigo) : "—"}</td>
                <td className="lc-usuario">
                  {conResaltado(m.usuario, buscar)}
                  {onCorregir && m.corregible && (
                    <button type="button" className="lc-corregir" onClick={() => onCorregir(m)} aria-label="Corregir o eliminar este movimiento" title="Corregir o eliminar">
                      <Pencil size={14} />
                    </button>
                  )}
                </td>
              </tr>
              {abierto === m.id && !!m.historial?.length && (
                <tr className="lc-fila-historial">
                  <td colSpan={8}>
                    <Historial lista={m.historial} />
                  </td>
                </tr>
              )}
              </Fragment>
            );
          })}
          {movimientos.length === 0 && (
            <tr>
              <td colSpan={8} className="lc-vacio">
                {cargando ? "Cargando…" : vacio}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
