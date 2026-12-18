import { useEffect, useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { Modal } from "../../components/common/Modal";
import { ApiError } from "../../api/client";
import { buscarDeudores, movimientoDeudaTaquilla, type CodigoTaquilla, type Deudor, type Taquilla } from "../../api/taquilla.api";
import { formatearMonto, leerNumero, sumarDecimales } from "../../utils/montos";
import "../cuentasPorCobrarPagar/cuentasPorCobrar.css";

const MONEDAS: { codigo: CodigoTaquilla; nombre: string }[] = [
  { codigo: "COP", nombre: "Pesos" },
  { codigo: "USD", nombre: "Dólares" },
  { codigo: "EUR", nombre: "Euros" },
];
const dinero = (v: string, codigo: string) => (codigo === "COP" ? `$${formatearMonto(v, "COP")}` : `${formatearMonto(v)} ${codigo}`);

/**
 * Deudas y préstamos desde la taquilla (Cuentas por Cobrar): el cliente vino a pagar lo que debe (el efectivo entra a
 * la caja y su deuda baja) o se le prestó (sale de la caja y su deuda sube). Queda en su contabilidad.
 */
export function DeudasTaquillaModal({ onHecho, onCerrar }: { onHecho: (t: Taquilla, resumen: string) => void; onCerrar: () => void }) {
  const [buscar, setBuscar] = useState("");
  const [resultados, setResultados] = useState<Deudor[] | null>(null);
  const [elegido, setElegido] = useState<Deudor | null>(null);
  const [tipo, setTipo] = useState<"PAGO" | "PRESTAMO">("PAGO");
  const [moneda, setMoneda] = useState<CodigoTaquilla>("COP");
  const [monto, setMonto] = useState("");
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (buscar.trim().length < 2) return setResultados(null);
    let vigente = true;
    const espera = setTimeout(() => {
      buscarDeudores(buscar.trim())
        .then((l) => vigente && setResultados(l))
        .catch(() => vigente && setResultados([]));
    }, 250);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [buscar]);

  function elegir(d: Deudor) {
    setElegido(d);
    setError(null);
    if (d.moneda_codigo && MONEDAS.some((m) => m.codigo === d.moneda_codigo)) setMoneda(d.moneda_codigo as CodigoTaquilla);
    // si debe, lo normal es que venga a pagar; si no debe nada, que se le preste
    const debe = d.saldo_actual && /[1-9]/.test(d.saldo_actual) && !d.saldo_actual.startsWith("-");
    setTipo(debe ? "PAGO" : "PRESTAMO");
    if (debe && d.moneda_codigo && MONEDAS.some((m) => m.codigo === d.moneda_codigo)) setMonto(formatearMonto(d.saldo_actual!));
  }

  // lo que debe en la moneda elegida (de sus cuentas por cobrar) y cómo queda
  const deudaEn = (resultados ?? []).find((r) => r.tercero_id === elegido?.tercero_id && r.moneda_codigo === moneda)?.saldo_actual ?? (elegido?.moneda_codigo === moneda ? elegido.saldo_actual : null) ?? "0";
  const cuanto = leerNumero(monto)?.replace(/^-/, "") ?? null;
  const queda = cuanto && /[1-9]/.test(cuanto) ? sumarDecimales(deudaEn, tipo === "PAGO" ? `-${cuanto}` : cuanto) : null;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!elegido) return setError("Elegí el cliente.");
    if (!cuanto || !/[1-9]/.test(cuanto)) return setError("Escribí el monto.");
    setEnviando(true);
    try {
      const r = await movimientoDeudaTaquilla({ terceroId: elegido.tercero_id, monedaCodigo: moneda, monto: cuanto, tipo, ...(nota.trim() ? { nota: nota.trim() } : {}) });
      const saldo = r.saldoNuevo;
      onHecho(
        r.taquilla,
        `${tipo === "PAGO" ? `${elegido.nombre} pagó ${dinero(cuanto, moneda)} (entró a la caja)` : `Se le prestaron ${dinero(cuanto, moneda)} a ${elegido.nombre} (salió de la caja)`}. ${
          saldo.startsWith("-") ? `Le debemos ${dinero(saldo.slice(1), moneda)}.` : /[1-9]/.test(saldo) ? `Queda debiendo ${dinero(saldo, moneda)}.` : "Quedó en cero."
        }`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal titulo="Deudas y préstamos" onCerrar={onCerrar}>
      <form className="cc-modal tq-deudas" onSubmit={guardar}>
        {!elegido ? (
          <>
            <label className="tq-deudas-buscar">
              <Search size={16} />
              <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar cliente por nombre, teléfono o cédula" autoFocus aria-label="Buscar cliente" />
            </label>
            {resultados === null ? (
              <p className="cc-modal-nota">Escribí al menos 2 letras. Salen primero los que deben (Cuentas por Cobrar).</p>
            ) : resultados.length === 0 ? (
              <p className="cc-modal-nota">Ningún cliente coincide.</p>
            ) : (
              <ul className="tq-deudas-lista">
                {resultados.map((d) => (
                  <li key={`${d.tercero_id}-${d.cuenta_id ?? "x"}`}>
                    <button type="button" onClick={() => elegir(d)}>
                      <span>
                        <b>{d.nombre}</b>
                        <small>{[d.identificacion && `C.I. ${d.identificacion}`, d.telefono].filter(Boolean).join(" · ") || " "}</small>
                      </span>
                      {d.saldo_actual && d.moneda_codigo && /[1-9]/.test(d.saldo_actual) ? (
                        <strong className={d.saldo_actual.startsWith("-") ? "favor" : ""}>
                          {d.saldo_actual.startsWith("-") ? "le debo " : "debe "}
                          {dinero(d.saldo_actual.replace(/^-/, ""), d.moneda_codigo)}
                        </strong>
                      ) : (
                        <small>sin deuda</small>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            <p className="cxc-pago-total tq-deudas-cliente">
              <span>
                {elegido.nombre}{" "}
                <button type="button" onClick={() => setElegido(null)}>
                  cambiar
                </button>
              </span>
              <strong>{/[1-9]/.test(deudaEn) ? `${deudaEn.startsWith("-") ? "le debo" : "debe"} ${dinero(deudaEn.replace(/^-/, ""), moneda)}` : `sin deuda en ${moneda}`}</strong>
            </p>
            <div className="cc-chips" role="radiogroup" aria-label="Qué pasó">
              <button type="button" role="radio" aria-checked={tipo === "PAGO"} className={tipo === "PAGO" ? "activo" : ""} onClick={() => setTipo("PAGO")}>
                Pagó su deuda (entra a la caja)
              </button>
              <button type="button" role="radio" aria-checked={tipo === "PRESTAMO"} className={tipo === "PRESTAMO" ? "activo" : ""} onClick={() => setTipo("PRESTAMO")}>
                Se le prestó (sale de la caja)
              </button>
            </div>
            <div className="tq-deudas-monto">
              <label>
                Monto
                <input value={monto} onChange={(e) => setMonto(e.target.value)} inputMode="decimal" placeholder="0" autoFocus autoComplete="off" />
              </label>
              <label>
                Moneda
                <select value={moneda} onChange={(e) => setMoneda(e.target.value as CodigoTaquilla)}>
                  {MONEDAS.map((m) => (
                    <option key={m.codigo} value={m.codigo}>
                      {m.nombre}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Nota (opcional)
              <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="ej. abono, préstamo para…" maxLength={120} autoComplete="off" />
            </label>
            {queda && (
              <p className="cc-modal-nota">
                {queda.startsWith("-") ? `Quedaría a su favor ${dinero(queda.slice(1), moneda)}.` : /[1-9]/.test(queda) ? `Queda debiendo ${dinero(queda, moneda)}.` : "Queda en cero."}
              </p>
            )}
            {error && <p className="cc-form-error">{error}</p>}
            <div className="cc-form-acciones">
              <button type="button" className="cc-btn-secundario" onClick={onCerrar}>
                Cancelar
              </button>
              <button type="submit" className="cc-guardar" disabled={enviando}>
                {enviando ? "Registrando…" : tipo === "PAGO" ? "Registrar pago" : "Registrar préstamo"}
              </button>
            </div>
          </>
        )}
        {!elegido && error && <p className="cc-form-error">{error}</p>}
      </form>
    </Modal>
  );
}
