import { useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import { corregirMovimientoCajaFuerte, eliminarMovimientoCajaFuerte, type MonedaCajaFuerte, type MovimientoCajaFuerte } from "../../api/cajaFuerte.api";
import { formatearMonto, leerNumero } from "../../utils/montos";

/** Corregir o eliminar un movimiento cargado a mano. El motivo es obligatorio y todo queda en el historial. */
export function CorregirMovimientoModal({ movimiento, onCerrar, onListo }: { movimiento: MovimientoCajaFuerte; onCerrar: () => void; onListo: () => void }) {
  const [tipo, setTipo] = useState(movimiento.tipo);
  const [moneda, setMoneda] = useState<MonedaCajaFuerte>(movimiento.codigo);
  const [monto, setMonto] = useState(() => formatearMonto(movimiento.monto.replace(/\.?0+$/, "")));
  const [concepto, setConcepto] = useState(movimiento.concepto);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function hacer(accion: () => Promise<unknown>) {
    setOcupado(true);
    setError(null);
    try {
      await accion();
      onListo();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "No se pudo guardar la corrección.");
      setOcupado(false);
    }
  }
  const faltaMotivo = () => {
    if (motivo.trim().length >= 3) return false;
    setError("Escribí el motivo de la corrección.");
    return true;
  };
  function guardar(e: FormEvent) {
    e.preventDefault();
    const numero = leerNumero(monto)?.replace(/^-/, "");
    if (!numero || !/[1-9]/.test(numero)) return setError("Escribí el monto.");
    if (faltaMotivo()) return;
    if (!window.confirm(`¿Guardar la corrección?\n\n${tipo === "INGRESO" ? "Ingreso" : "Egreso"} de ${monto} ${moneda}\n${concepto.trim()}\n\nEl movimiento queda marcado como Editado.`)) return;
    void hacer(() => corregirMovimientoCajaFuerte(movimiento.id, { tipo, monedaCodigo: moneda, monto: numero, concepto: concepto.trim(), motivo: motivo.trim() }));
  }
  function eliminar() {
    if (faltaMotivo()) return;
    if (!window.confirm(`¿Eliminar este movimiento?\n\n${movimiento.tipo === "INGRESO" ? "Ingreso" : "Egreso"} de ${formatearMonto(movimiento.monto.replace(/\.?0+$/, ""))} ${movimiento.codigo}\n${movimiento.concepto}\n\nDeja de contar en el saldo y queda en la lista como Eliminado.`)) return;
    void hacer(() => eliminarMovimientoCajaFuerte(movimiento.id, motivo.trim()));
  }

  return (
    <div className="cf-modal-fondo" role="dialog" aria-modal="true" aria-label="Corregir movimiento">
      <form className="cf-modal" onSubmit={guardar}>
        <h2>Corregir movimiento</h2>
        <label>
          Tipo
          <select value={tipo} onChange={(e) => setTipo(e.target.value as "INGRESO" | "EGRESO")}>
            <option value="INGRESO">Ingreso</option>
            <option value="EGRESO">Egreso</option>
          </select>
        </label>
        <label>
          Moneda
          <select value={moneda} onChange={(e) => setMoneda(e.target.value as MonedaCajaFuerte)}>
            <option value="USD">Dólares</option>
            <option value="COP">Pesos colombianos</option>
            <option value="EUR">Euros</option>
          </select>
        </label>
        <label>
          Monto
          <input value={monto} onChange={(e) => setMonto(e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" autoComplete="off" />
        </label>
        <label>
          Referencia
          <textarea value={concepto} onChange={(e) => setConcepto(e.target.value)} rows={2} maxLength={300} />
        </label>
        <label>
          Motivo de la corrección
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} placeholder="Ej.: era salida y quedó como entrada" autoComplete="off" />
        </label>
        {error && <p className="cf-error-form">{error}</p>}
        <div className="cf-modal-botones">
          <button type="button" className="eliminar" onClick={eliminar} disabled={ocupado}>
            Eliminar
          </button>
          <button type="button" onClick={onCerrar} disabled={ocupado}>
            Cancelar
          </button>
          <button type="submit" className="guardar" disabled={ocupado}>
            {ocupado ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </div>
  );
}
