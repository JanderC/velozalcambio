import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, MoreHorizontal, Plus } from "lucide-react";
import type { BancoDelSistema } from "../../api/capital.api";
import { formatearMonto, leerNumero } from "../../utils/montos";
import type { AccionBanco } from "./BancoAccionModal";
import { BANCOS_VE, textoDato } from "./DatosBancoModal";
import logoBdv from "../../assets/bancos/bdv.png";

// El logo de cada banco de Venezuela (por su código); los que no tienen, sus iniciales
const LOGOS: Record<string, string> = { "0102": logoBdv };
const CORTOS: Record<string, string> = { "0102": "BDV", "0108": "BBVA", "0134": "BAN", "0105": "MER", "0191": "BNC", "0172": "BAM", "0114": "BCB", "0174": "BPL" };

/** Una cuenta de bolívares en una fila: el banco (logo), sus últimos 4 dígitos y el pago móvil. */
function identidadBs(b: BancoDelSistema) {
  const cuenta = b.datos?.find((d) => d.tipo === "CUENTA");
  const pago = b.datos?.find((d) => d.tipo === "PAGO_MOVIL");
  const codigo = cuenta?.banco ?? pago?.banco ?? null;
  return {
    codigo,
    banco: codigo ? (BANCOS_VE.find(([c]) => c === codigo)?.[1] ?? codigo) : null,
    digitos: cuenta?.numero ? cuenta.numero.slice(-4) : null,
    completa: cuenta?.numero && cuenta.numero.length === 20 ? `${cuenta.numero.slice(0, 4)}-${cuenta.numero.slice(4, 8)}-${cuenta.numero.slice(8, 10)}-${cuenta.numero.slice(10)}` : null,
    pagoMovil: pago?.telefono ? `0${pago.telefono.slice(0, 3)}-${pago.telefono.slice(3)}` : null,
  };
}
function LogoBanco({ codigo }: { codigo: string | null }) {
  if (codigo && LOGOS[codigo]) return <img className="cap-logo-banco" src={LOGOS[codigo]} alt="" aria-hidden="true" />;
  return <span className="cap-logo-banco cap-logo-iniciales">{(codigo && CORTOS[codigo]) ?? "Bs"}</span>;
}

const pesos = (n: number) => `${n < 0 ? "−" : ""}$${formatearMonto(String(Math.round(Math.abs(n))))}`;
const conDecimales = (n: number) => `${n < 0 ? "−" : ""}${formatearMonto(Math.abs(n).toFixed(2))}`;
export function conPuntos(escrito: string) {
  let t = escrito.replace(/[^\d.,-]/g, "");
  const negativo = t.startsWith("-");
  t = t.replace(/-/g, "");
  if (!t.includes(",") && t.endsWith(".")) t = `${t.slice(0, -1)},`;
  const coma = t.indexOf(",");
  const entero = (coma === -1 ? t : t.slice(0, coma)).replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  const decimal = coma === -1 ? "" : t.slice(coma + 1).replace(/\D/g, "").slice(0, 2);
  if (!entero && coma === -1) return negativo ? "-" : "";
  return (negativo ? "-" : "") + formatearMonto(entero || "0") + (coma === -1 ? "" : `,${decimal}`);
}

/** Lo que tiene una cuenta en su moneda (las viejas de pesos no traen moneda). */
export const saldoDe = (b: BancoDelSistema, moneda: string) => Number(b.saldos.find((x) => x.codigo === moneda)?.monto ?? 0);

/** El menú de una cuenta: las acciones, sin ocupar espacio en la fila. */
export function MenuBanco({ onAccion }: { onAccion: (a: AccionBanco) => void }) {
  const elegir = (e: React.MouseEvent, a: AccionBanco) => {
    const menu = e.currentTarget.closest("details");
    if (menu) menu.open = false;
    onAccion(a);
  };
  return (
    <details className="cap-menu">
      <summary aria-label="Acciones de la cuenta" title="Acciones de la cuenta">
        <MoreHorizontal size={16} />
      </summary>
      <div className="cap-menu-lista">
        <button type="button" onClick={(e) => elegir(e, "libro")}>
          <b>Libro contable y estado de cuenta</b>
        </button>
        <button type="button" onClick={(e) => elegir(e, "movimiento")}>
          Ingreso o egreso (fondeo)
        </button>
        <button type="button" onClick={(e) => elegir(e, "traslado")}>
          Pasar a otra cuenta
        </button>
        <button type="button" onClick={(e) => elegir(e, "saldo")}>
          Cargar saldo real
        </button>
        <button type="button" onClick={(e) => elegir(e, "titular")}>
          Titular y firma (contratos)
        </button>
        <button type="button" onClick={(e) => elegir(e, "editar")}>
          Editar cuenta (4 dígitos, pago móvil)
        </button>
        <button type="button" onClick={(e) => elegir(e, "datos")}>
          Más cuentas y pagos móviles
        </button>
        <button type="button" onClick={(e) => elegir(e, "historial")}>
          Ver movimientos
        </button>
        <button type="button" className="cap-menu-eliminar" onClick={(e) => elegir(e, "eliminar")}>
          Eliminar cuenta
        </button>
      </div>
    </details>
  );
}

/**
 * Las cuentas de banco de una moneda (Bancolombia y Nequi en pesos, o las de bolívares), en un cuadro compacto: lo que
 * dice el sistema y, para el cierre de la noche, lo que hay de verdad en cada una (se registran todas de una vez).
 * Las demás acciones de cada cuenta van en su menú (⋯).
 */
export function CuadroBancos({
  titulo,
  color,
  moneda,
  bancos,
  soloLectura,
  tasaAPesos,
  tasaEscrita,
  onTasa,
  onAccion,
  onCrear,
  onCierre,
  orden = [],
  onOrdenar,
  children,
}: {
  titulo: string;
  color: string;
  moneda: "COP" | "VES";
  bancos: BancoDelSistema[];
  soloLectura: boolean;
  tasaAPesos?: number; // bolívares: pesos por bolívar, para el total en pesos
  tasaEscrita?: string; // la tasa como se escribe (la misma de arriba, "Pesos por bolívar")
  onTasa?: (v: string) => void;
  onAccion: (accion: AccionBanco, bancoId: number) => void;
  onCrear: () => void; // abre el formulario de la cuenta nueva
  onCierre: (valores: { bancoId: number; saldo: string }[]) => Promise<boolean>;
  orden?: number[]; // ids de las cuentas en el orden elegido (las que no están, al final)
  onOrdenar?: (ids: number[]) => void;
  children?: ReactNode; // lo que se anota a mano (personas, otras cuentas fuera del sistema)
}) {
  const [cierre, setCierre] = useState<Record<number, string>>({});
  // en el orden elegido con las flechas
  const pos = (id: number) => {
    const i = orden.indexOf(id);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  bancos = [...bancos].sort((a, b) => pos(a.id) - pos(b.id) || a.id - b.id);
  const mover = (i: number, paso: -1 | 1) => {
    const j = i + paso;
    if (!onOrdenar || j < 0 || j >= bancos.length) return;
    const ids = bancos.map((b) => b.id);
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    // se conserva el orden de las cuentas de la otra tabla
    onOrdenar([...ids, ...orden.filter((id) => !ids.includes(id))]);
  };
  const [registrando, setRegistrando] = useState(false);
  const fmt = (n: number) => (moneda === "COP" ? pesos(n) : `Bs ${conDecimales(n)}`);
  const total = bancos.reduce((s, b) => s + saldoDe(b, moneda), 0);
  const escritos = bancos
    .map((b) => ({ banco: b, valor: cierre[b.id]?.trim() ? leerNumero(cierre[b.id]!) : null }))
    .filter((x): x is { banco: BancoDelSistema; valor: string } => x.valor !== null);
  const totalCierre = bancos.reduce((s, b) => {
    const v = cierre[b.id]?.trim() ? leerNumero(cierre[b.id]!) : null;
    return s + (v !== null ? Number(v) : saldoDe(b, moneda));
  }, 0);

  async function registrar() {
    setRegistrando(true);
    const ok = await onCierre(escritos.map((x) => ({ bancoId: x.banco.id, saldo: x.valor })));
    if (ok) setCierre({});
    setRegistrando(false);
  }

  return (
    <section className={`cap-bloque ${color} cap-bancos cap-bancos-${moneda.toLowerCase()}`}>
      <h2>{titulo}</h2>
      <div className="cap-tabla">
        <table>
          <thead>
            <tr>
              <th>Cuenta</th>
              {moneda === "VES" && <th>Nº de cuenta</th>}
              {moneda === "VES" && <th>Pago móvil</th>}
              <th className="num">{moneda === "VES" ? "Hay" : "Sistema"}</th>
              {!soloLectura && <th className="num">Cierre</th>}
              {!soloLectura && <th />}
            </tr>
          </thead>
          <tbody>
            {bancos.map((b, i) => {
              const enSistema = saldoDe(b, moneda);
              const escrito = cierre[b.id]?.trim() ? leerNumero(cierre[b.id]!) : null;
              const diferencia = escrito !== null ? Number(escrito) - enSistema : 0;
              return (
                <tr key={b.id} className={moneda === "VES" ? "cap-fila-bs" : ""}>
                  {moneda === "VES" ? (
                    (() => {
                      const id = identidadBs(b);
                      return (
                        <>
                          <td className="cap-banco-nombre cap-bs-cuenta" title={[id.banco, id.pagoMovil ? `Pago móvil ${id.pagoMovil}` : null].filter(Boolean).join(" · ") || undefined}>
                            <LogoBanco codigo={id.codigo} />
                            <span>{b.nombre}</span>
                          </td>
                          <td className="cap-bs-digitos" title={id.completa ?? undefined}>
                            {id.digitos ? <b>···· {id.digitos}</b> : <span className="cap-bs-sin">sin cuenta</span>}
                            {id.digitos && !id.completa && <small className="cap-bs-incompleta">solo 4 dígitos</small>}
                          </td>
                          <td className="cap-bs-telefono">{id.pagoMovil ?? <span className="cap-bs-sin">sin pago móvil</span>}</td>
                        </>
                      );
                    })()
                  ) : (
                    <td className="cap-banco-nombre">
                      {b.nombre}
                      {/* con qué se reconoce en los captures de Confirmaciones */}
                      {!!b.datos?.length && <small className="cap-banco-datos">{b.datos.map((d) => textoDato(d)).join(" · ")}</small>}
                    </td>
                  )}
                  <td className="num">{fmt(enSistema)}</td>
                  {!soloLectura && (
                    <td className="num cap-banco-cierre">
                      <input
                        value={cierre[b.id] ?? ""}
                        onChange={(e) => setCierre((c) => ({ ...c, [b.id]: conPuntos(e.target.value) }))}
                        inputMode="decimal"
                        placeholder="lo que hay"
                        aria-label={`Lo que hay hoy en ${b.nombre}`}
                      />
                      {escrito !== null && Math.abs(diferencia) >= 0.005 && (
                        <small className={diferencia > 0 ? "cap-pos" : "cap-neg"}>
                          {diferencia > 0 ? "+" : "−"}
                          {fmt(Math.abs(diferencia)).replace("−", "")}
                        </small>
                      )}
                    </td>
                  )}
                  {!soloLectura && (
                    <td className="cap-menu-celda">
                      {onOrdenar && (
                        <span className="cap-mover">
                          <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} aria-label="Subir" title="Subir">
                            <ArrowUp size={13} />
                          </button>
                          <button type="button" onClick={() => mover(i, 1)} disabled={i === bancos.length - 1} aria-label="Bajar" title="Bajar">
                            <ArrowDown size={13} />
                          </button>
                        </span>
                      )}
                      <MenuBanco onAccion={(a) => onAccion(a, b.id)} />
                    </td>
                  )}
                </tr>
              );
            })}
            {bancos.length === 0 && (
              <tr>
                <td colSpan={6} className="cap-vacio">
                  Todavía no hay cuentas.
                </td>
              </tr>
            )}
            {!soloLectura && (
              <tr className="cap-agregar">
                <td colSpan={6}>
                  <button type="button" onClick={onCrear}>
                    <Plus size={13} /> Agregar cuenta
                  </button>
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td>{moneda === "VES" ? `Hay en total (${bancos.length} ${bancos.length === 1 ? "cuenta" : "cuentas"})` : "Total en las cuentas"}</td>
              {moneda === "VES" && <td />}
              {moneda === "VES" && <td />}
              <td className="num">{fmt(total)}</td>
              {!soloLectura && <td className="num">{escritos.length ? fmt(totalCierre) : ""}</td>}
              {!soloLectura && <td />}
            </tr>
            {moneda === "VES" && (
              <tr className="cap-fila-oscura">
                <td>En pesos {tasaAPesos ? `(Bs × ${formatearMonto(String(tasaAPesos))})` : "(escribí la tasa)"}</td>
                <td colSpan={2} className="num">
                  {onTasa && !soloLectura ? (
                    <label className="cap-tasa-total">
                      Tasa
                      <input value={tasaEscrita ?? ""} onChange={(e) => onTasa(conPuntos(e.target.value))} inputMode="decimal" placeholder="3,30" aria-label="Pesos por bolívar" />
                    </label>
                  ) : null}
                </td>
                <td className="num">{pesos(total * (tasaAPesos ?? 0))}</td>
                {!soloLectura && <td />}
                {!soloLectura && <td />}
              </tr>
            )}
          </tfoot>
        </table>
      </div>
      {!soloLectura && escritos.length > 0 && (
        <div className="cap-cierre-barra">
          <span>
            Cierre: {escritos.length} {escritos.length === 1 ? "cuenta" : "cuentas"} con lo que hay de verdad. Las diferencias quedan anotadas como movimiento de cada cuenta.
          </span>
          <button type="button" onClick={() => void registrar()} disabled={registrando}>
            <Check size={15} /> {registrando ? "Registrando…" : "Registrar cierre"}
          </button>
        </div>
      )}
      {children}
    </section>
  );
}
