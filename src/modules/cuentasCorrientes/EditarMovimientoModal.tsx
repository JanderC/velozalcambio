import { useState, type FormEvent } from "react";
import { Modal } from "../../components/common/Modal";
import { ApiError } from "../../api/client";
import { editarMovimientoCC, type FilaEstadoCuenta } from "../../api/cuentasCorrientes.api";
import { formatearMonto, leerNumero, multiplicarDecimales } from "../../utils/montos";

const diaBogota = (fecha: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date(fecha));
const sinSigno = (v: string) => v.replace(/^-/, "");

/**
 * Corregir un movimiento mal cargado (solo administradores): la fecha, la referencia, la cuenta a la que se pagó, si
 * suma o abona, la cantidad, la tasa y el monto. Al guardar se corrige el saldo de la cuenta; no queda un movimiento
 * contrario como al anular, pero sí queda marcado como editado y por quién.
 */
export function EditarMovimientoModal({
  movimiento: m,
  monedaCodigo,
  decimales,
  conPorcentaje = true,
  onGuardado,
  onCerrar,
}: {
  movimiento: FilaEstadoCuenta;
  monedaCodigo: string;
  decimales: number;
  conPorcentaje?: boolean; // se puede pasar la tasa a un % (97,5% multiplica por 0,975); en Confirmaciones el % es comisión y no se toca acá
  onGuardado: () => void;
  onCerrar: () => void;
}) {
  const diaOriginal = diaBogota(m.fecha);
  const [fecha, setFecha] = useState(diaOriginal);
  const [descripcion, setDescripcion] = useState(m.descripcion ?? "");
  const [cuentaDestino, setCuentaDestino] = useState(m.cuenta_destino ?? "");
  const [resta, setResta] = useState(m.monto.startsWith("-"));
  const [cantidad, setCantidad] = useState(m.cantidad_base ? formatearMonto(sinSigno(m.cantidad_base)) : "");
  // la tasa se edita como tasa (× 3.900) o como % (× 97,5%); una comisión descontada se guarda de otra forma y no se toca acá
  const conTasaSimple = !m.comision_descontada && (conPorcentaje || !m.tasa_es_porcentaje);
  const [porcentaje, setPorcentaje] = useState(!!m.tasa_es_porcentaje);
  const [tasa, setTasa] = useState(
    conTasaSimple && m.tasa ? formatearMonto(m.tasa_es_porcentaje ? multiplicarDecimales(m.tasa, "100", 6) : m.tasa) : ""
  );
  const [montoDirecto, setMontoDirecto] = useState(formatearMonto(sinSigno(m.monto)));
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // La plata ya se movió (una caja, o se pagó en taquilla): el monto no se corrige acá
  const montoFijo = !!m.movimiento_caja_id || !!m.pagado_en;
  const nCantidad = cantidad.trim() ? (leerNumero(cantidad)?.replace(/^-/, "") ?? null) : null;
  const nTasa = tasa.trim() ? (leerNumero(tasa.replace(/%/g, ""))?.replace(/^-/, "") ?? null) : null;
  // lo que multiplica: la tasa, o el % como fracción (97,5% -> 0,975)
  const factor = nTasa && porcentaje ? multiplicarDecimales(nTasa, "0.01", 8) : nTasa;
  const calcula = conTasaSimple && !!nCantidad && !!factor && /[1-9]/.test(factor);
  const monto = calcula ? multiplicarDecimales(nCantidad!, factor!, decimales) : (leerNumero(montoDirecto)?.replace(/^-/, "") ?? null);
  const simbolo = monedaCodigo === "COP" ? "$" : "";

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!descripcion.trim()) return setError("Escribí la referencia del movimiento.");
    if (cantidad.trim() && !nCantidad) return setError("La cantidad no es un número válido.");
    if (conTasaSimple && tasa.trim() && (!nTasa || !/[1-9]/.test(nTasa))) return setError(porcentaje ? "El % no es un número válido." : "La tasa no es un número válido.");
    if (!monto || !/[1-9]/.test(monto)) return setError("El monto no puede quedar en cero. Si el movimiento no va, anulalo.");
    setEnviando(true);
    try {
      await editarMovimientoCC(m.id, {
        descripcion: descripcion.trim(),
        cuentaDestino: cuentaDestino.trim() || null,
        // el día solo se manda si se cambió (al mediodía de ese día); si no, queda con su hora
        ...(fecha !== diaOriginal ? { fecha: `${fecha}T12:00:00-05:00` } : {}),
        ...(montoFijo
          ? {}
          : {
              cantidadBase: nCantidad,
              ...(conTasaSimple ? { tasa: factor && /[1-9]/.test(factor) ? factor : null, tasaEsPorcentaje: porcentaje && !!factor && /[1-9]/.test(factor) } : {}),
              monto: `${resta ? "-" : ""}${monto}`,
            }),
      });
      onGuardado();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar el cambio.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal titulo="Editar movimiento" onCerrar={onCerrar}>
      <form className="cc-modal cc-editar-mov" onSubmit={guardar}>
        <div className="cc-editar-mov-fila">
          <label>
            Fecha
            <input type="date" value={fecha} max={diaBogota(new Date().toISOString())} onChange={(e) => e.target.value && setFecha(e.target.value)} />
          </label>
          <div className="cc-c-signo" role="group" aria-label="Egreso o ingreso">
            <button type="button" className={!resta ? "activo suma" : ""} onClick={() => setResta(false)} aria-pressed={!resta} disabled={montoFijo} title="Egreso: le dimos o vendimos al cliente, suma a lo que debe">
              Egreso
            </button>
            <button type="button" className={resta ? "activo resta" : ""} onClick={() => setResta(true)} aria-pressed={resta} disabled={montoFijo} title="Ingreso: el cliente nos paga o abona, resta de lo que debe">
              Ingreso
            </button>
          </div>
        </div>
        <label>
          Referencia
          <input value={descripcion} onChange={(e) => setDescripcion(e.target.value)} maxLength={300} autoComplete="off" autoFocus />
        </label>
        <label>
          Cuenta a la que se pagó (opcional)
          <input value={cuentaDestino} onChange={(e) => setCuentaDestino(e.target.value)} maxLength={120} autoComplete="off" />
        </label>
        {montoFijo ? (
          <p className="cc-modal-nota">
            {m.pagado_en ? "Este movimiento ya se pagó en taquilla" : "Este movimiento también movió una caja"}: el monto ({simbolo}
            {formatearMonto(sinSigno(m.monto))}) no se corrige acá. Si está mal, anulalo y cargalo de nuevo. La fecha y la referencia sí se pueden cambiar.
          </p>
        ) : (
          <>
            <div className="cc-editar-mov-fila tres">
              <label>
                Cantidad
                <input value={cantidad} onChange={(e) => setCantidad(e.target.value)} inputMode="decimal" placeholder="sin cantidad" autoComplete="off" />
              </label>
              {conTasaSimple && (
                <label>
                  <span className="cc-editar-modo">
                    {porcentaje ? "Porcentaje" : "Tasa"}
                    {conPorcentaje && (
                      <span role="group" aria-label="Tasa o porcentaje">
                        <button type="button" className={!porcentaje ? "activo" : ""} aria-pressed={!porcentaje} onClick={() => setPorcentaje(false)} title="Cantidad × tasa">
                          Tasa
                        </button>
                        <button type="button" className={porcentaje ? "activo" : ""} aria-pressed={porcentaje} onClick={() => setPorcentaje(true)} title="Cantidad × %: 97,5% deja el 97,5% de la cantidad">
                          %
                        </button>
                      </span>
                    )}
                  </span>
                  <input value={tasa} onChange={(e) => setTasa(e.target.value)} inputMode="decimal" placeholder={porcentaje ? "ej. 97,5" : "sin tasa"} autoComplete="off" />
                </label>
              )}
              <label>
                Monto ({monedaCodigo})
                {calcula ? (
                  <output className={`cc-resultado ${resta ? "cc-neg" : ""}`}>
                    {resta ? "- " : ""}
                    {simbolo}
                    {monto ? formatearMonto(monto, simbolo) : "—"}
                  </output>
                ) : (
                  <input value={montoDirecto} onChange={(e) => setMontoDirecto(e.target.value)} inputMode="decimal" autoComplete="off" />
                )}
              </label>
            </div>
            <small>
              {!conTasaSimple
                ? "Este movimiento se cargó con comisión: se corrigen la cantidad y el monto a mano (el % no se recalcula)."
                : calcula
                  ? `${formatearMonto(nCantidad!)} × ${formatearMonto(nTasa!)}${porcentaje ? "%" : ""} = ${simbolo}${monto ? formatearMonto(monto, simbolo) : ""}. Para escribir el monto a mano, dejá ${porcentaje ? "el %" : "la tasa"} vacío.`
                  : "Con cantidad y tasa, el monto se calcula solo; sin tasa, se escribe el monto."}
            </small>
          </>
        )}
        <p className="cc-modal-nota">El saldo de la cuenta se corrige con el cambio. El movimiento queda marcado como editado y se guarda cómo estaba antes, quién lo cambió y cuándo.</p>
        {error && <p className="cc-form-error">{error}</p>}
        <div className="cc-form-acciones">
          <button type="button" className="cc-btn-secundario" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className="cc-guardar" disabled={enviando}>
            {enviando ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
