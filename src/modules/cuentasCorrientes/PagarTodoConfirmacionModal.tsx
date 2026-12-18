import { useEffect, useState, type FormEvent } from "react";
import { Modal } from "../../components/common/Modal";
import { ApiError } from "../../api/client";
import { getCajas, type Caja } from "../../api/cajas.api";
import { saldarPorOtrosMetodos, type ConfirmacionSinPagar, type CuentaCorrienteResumen } from "../../api/cuentasCorrientes.api";
import { formatearMonto, leerNumero } from "../../utils/montos";
import "../cuentasPorCobrarPagar/cuentasPorCobrar.css";

const METODOS = ["Efectivo", "Bancolombia", "Nequi", "Zelle", "Otro"];
const NINGUNA = "ninguna";
const GRUPOS: { tipo: Caja["tipo"]; titulo: string }[] = [
  { tipo: "FISICA", titulo: "Taquillas y cajas" },
  { tipo: "FUERTE", titulo: "Caja Fuerte" },
  { tipo: "BANCO", titulo: "Cuentas de la empresa" },
];

/**
 * Confirmaciones · Pagar todo (como el de Cuentas por Cobrar):
 *   Me debe: el cliente pagó lo que debía; la plata entra a la caja o cuenta que se elija, o a ninguna.
 *   Yo le debo: se le pagan todas las confirmaciones sin pagar, desde una cuenta de la empresa o sin mover ninguna caja
 *   (si ya se le pagó por fuera). En efectivo se le paga en taquilla, como siempre.
 */
export function PagarTodoConfirmacionModal({
  cuenta,
  saldo,
  meDebe,
  sinPagar,
  fechaCorta,
  onPagado,
  onCerrar,
}: {
  cuenta: CuentaCorrienteResumen;
  saldo: string; // sin signo
  meDebe: boolean;
  sinPagar: ConfirmacionSinPagar[];
  fechaCorta: (fecha: string) => string;
  onPagado: () => void;
  onCerrar: () => void;
}) {
  const moneda = cuenta.moneda_codigo;
  const dinero = (v: string) => (moneda === "COP" ? `$${formatearMonto(v, "COP")}` : moneda === "VES" ? `Bs. ${formatearMonto(v)}` : `${formatearMonto(v)} ${moneda}`);
  const [metodo, setMetodo] = useState(meDebe ? "Efectivo" : "Otro");
  const [otro, setOtro] = useState("");
  const [monto, setMonto] = useState(formatearMonto(saldo));
  const [destino, setDestino] = useState("");
  const [referencia, setReferencia] = useState("");
  const [cajas, setCajas] = useState<Caja[] | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getCajas()
      // lo que se le debe solo sale de cuentas de la empresa (en efectivo se le paga en taquilla)
      .then((l) => setCajas(l.filter((c) => c.activo && (meDebe || c.tipo === "BANCO"))))
      .catch(() => setCajas([]));
  }, [meDebe]);

  const caja = cajas?.find((c) => String(c.id) === destino) ?? null;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const elMetodo = metodo === "Otro" ? otro.trim() || "otros métodos" : metodo;
    if (destino === "") return setError(meDebe ? 'Elegí a dónde entra el dinero (o "No entra a ninguna caja").' : 'Elegí de qué cuenta sale (o "Ya se le pagó por fuera").');
    const cuanto = meDebe ? leerNumero(monto)?.replace(/^-/, "") : undefined;
    if (meDebe && (!cuanto || !/[1-9]/.test(cuanto))) return setError("Escribí cuánto pagó.");
    setEnviando(true);
    try {
      await saldarPorOtrosMetodos(cuenta.id, {
        ...(cuanto ? { monto: cuanto } : {}),
        ...(caja ? { cajaId: caja.id } : {}),
        metodo: elMetodo,
        ...(referencia.trim() ? { referencia: referencia.trim() } : {}),
      });
      onPagado();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar el pago.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal titulo="Pagar todo" onCerrar={onCerrar}>
      <form className="cc-modal cxc-form" onSubmit={guardar}>
        <p className="cxc-pago-total">
          <span>{meDebe ? `${cuenta.tercero_nombre} me debe` : `Le debo a ${cuenta.tercero_nombre}`}</span>
          <strong>{dinero(saldo)}</strong>
        </p>
        {!meDebe && sinPagar.length > 0 && (
          <ul className="cc-pagar-todo-lista">
            {sinPagar.map((p) => (
              <li key={p.id}>
                <span>{fechaCorta(p.fecha)}</span>
                <span>{(p.descripcion ?? "").split(" · ")[1]?.replace(/ \(.*$/, "") || (p.descripcion ?? "").split(" · ")[0]}</span>
                <b>{dinero(p.pendiente)}</b>
              </li>
            ))}
          </ul>
        )}
        <div className="cxc-transf-metodo">
          <span>Método de pago</span>
          <div className="cc-chips" role="radiogroup" aria-label="Método de pago">
            {METODOS.map((m) => (
              <button type="button" key={m} role="radio" aria-checked={metodo === m} className={metodo === m ? "activo" : ""} onClick={() => setMetodo(m)}>
                {m}
              </button>
            ))}
          </div>
          {metodo === "Otro" && <input value={otro} onChange={(e) => setOtro(e.target.value)} placeholder="¿Cuál? (opcional)" maxLength={40} autoComplete="off" aria-label="Otro método de pago" />}
        </div>
        {meDebe && (
          <label>
            Cuánto pagó ({moneda})
            <input value={monto} onChange={(e) => setMonto(e.target.value)} inputMode="decimal" autoComplete="off" />
            <small>Viene con todo lo que debe. Si pagó una parte, queda debiendo el resto.</small>
          </label>
        )}
        <label>
          {meDebe ? "¿A dónde entra el dinero?" : "¿De dónde sale?"}
          <select value={destino} onChange={(e) => setDestino(e.target.value)} disabled={cajas === null}>
            <option value="">{cajas === null ? "Cargando…" : meDebe ? "Elegir taquilla, caja o cuenta…" : "Elegir cuenta de la empresa…"}</option>
            {GRUPOS.map((g) => {
              const del = (cajas ?? []).filter((c) => c.tipo === g.tipo);
              return del.length ? (
                <optgroup key={g.tipo} label={g.titulo}>
                  {del.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
            <option value={NINGUNA}>{meDebe ? "No entra a ninguna caja (solo anotar el pago)" : "Ya se le pagó por fuera (no sale de ninguna caja)"}</option>
          </select>
          <small>
            {caja
              ? meDebe
                ? `${caja.nombre} sube por lo que pagó.`
                : `Sale de ${caja.nombre}.`
              : destino === NINGUNA
                ? "Queda anotado en la cuenta del cliente, sin mover ninguna caja."
                : meDebe
                  ? "La caja que elijas sube por ese monto."
                  : "En efectivo se le paga en taquilla, como siempre."}
          </small>
        </label>
        <label>
          Referencia (opcional)
          <input value={referencia} onChange={(e) => setReferencia(e.target.value)} placeholder="Número de comprobante, quién pagó…" maxLength={80} autoComplete="off" />
        </label>
        {error && <p className="cc-form-error">{error}</p>}
        <div className="cc-form-acciones">
          <button type="button" className="cc-btn-secundario" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className="cc-guardar" disabled={enviando}>
            {enviando ? "Registrando…" : meDebe ? `Registrar pago de ${dinero(leerNumero(monto)?.replace(/^-/, "") || "0")}` : `Pagar ${sinPagar.length > 1 ? `las ${sinPagar.length}` : ""} por ${dinero(saldo)}`}
          </button>
        </div>
      </form>
    </Modal>
  );
}
