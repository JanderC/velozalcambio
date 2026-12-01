import { useEffect, useRef, useState, type FormEvent } from "react";
import { getCajas, type Caja } from "../../api/cajas.api";
import { ApiError } from "../../api/client";
import { registrarMovimientoCC, type CuentaCorrienteResumen } from "../../api/cuentasCorrientes.api";
import { formatearMonto, leerNumero, sumarDecimales } from "../../utils/montos";

const NINGUNA = "";
const claveCaja = (moneda: string) => `linea-rapida-caja-${moneda}`;

/**
 * Cuentas por Cobrar y Pagar: registrar un movimiento en un renglón, sin abrir ventanas. Se escribe el monto, una
 * nota (opcional) y Enter. "Me pagó" baja lo que debe; "Le presté" lo sube (o, si yo le debo: "Le pagué" / "Me prestó").
 * Si se elige, la plata entra o sale de esa caja o cuenta (se recuerda la última por moneda).
 */
export function LineaRapida({ cuenta, saldo, onHecho }: { cuenta: CuentaCorrienteResumen; saldo: string; onHecho: () => void }) {
  const leDebo = saldo.startsWith("-") && /[1-9]/.test(saldo);
  // baja: el saldo va hacia cero (me pagó / le pagué) · sube: se aleja de cero (le presté / me prestó)
  const [baja, setBaja] = useState(true);
  const [monto, setMonto] = useState("");
  const [nota, setNota] = useState("");
  const [cajas, setCajas] = useState<Caja[]>([]);
  const [caja, setCaja] = useState<string>(() => {
    try {
      return localStorage.getItem(claveCaja(cuenta.moneda_codigo)) ?? NINGUNA;
    } catch {
      return NINGUNA;
    }
  });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getCajas()
      .then((l) => setCajas(l.filter((c) => c.activo)))
      .catch(() => setCajas([]));
  }, []);
  useEffect(() => campo.current?.focus(), [cuenta.id]);

  const textos = leDebo ? { baja: "Le pagué", sube: "Me prestó" } : { baja: "Me pagó", sube: "Le presté" };
  const cuanto = leerNumero(monto)?.replace(/^-/, "") ?? null;
  const valido = !!cuanto && /[1-9]/.test(cuanto);
  // en la cuenta: me debe en positivo. Me pagó / le presté (yo le debo: le pagué / me prestó) mueven el saldo así:
  const signoCuenta = leDebo ? (baja ? "" : "-") : baja ? "-" : "";
  const montoCuenta = valido ? `${signoCuenta}${cuanto}` : null;
  const queda = montoCuenta ? sumarDecimales(saldo, montoCuenta) : null;
  const dinero = (v: string) => (cuenta.moneda_codigo === "COP" ? `$${formatearMonto(v)}` : `${formatearMonto(v)} ${cuenta.moneda_codigo}`);
  const laCaja = cajas.find((c) => String(c.id) === caja) ?? null;

  async function registrar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setHecho(null);
    if (!montoCuenta) return setError("Escribí el monto.");
    setEnviando(true);
    try {
      const que = baja ? textos.baja : textos.sube;
      await registrarMovimientoCC({
        cuentaId: cuenta.id,
        terceroId: cuenta.tercero_id,
        canalId: cuenta.canal_id,
        monedaId: cuenta.moneda_id,
        tipo: montoCuenta.startsWith("-") ? "ABONO" : "CARGO",
        monto: montoCuenta,
        descripcion: `${que}${nota.trim() ? ` · ${nota.trim()}` : ""}${laCaja ? ` (${montoCuenta.startsWith("-") ? "entra a" : "sale de"} ${laCaja.nombre})` : ""}`,
        // la plata va al revés de la cuenta: si baja lo que debe, entra a la caja; si sube, sale
        ...(laCaja ? { cajaId: laCaja.id, montoCaja: montoCuenta.startsWith("-") ? cuanto! : `-${cuanto}`, monedaCajaId: cuenta.moneda_id } : {}),
      });
      try {
        localStorage.setItem(claveCaja(cuenta.moneda_codigo), caja);
      } catch {
        // no es grave
      }
      setHecho(`${que} ${dinero(cuanto!)}${laCaja ? ` · ${laCaja.nombre}` : ""}`);
      setMonto("");
      setNota("");
      setBaja(true);
      onHecho();
      campo.current?.focus();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo registrar.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="cc-linea-rapida" onSubmit={registrar} aria-label="Registrar un movimiento rápido">
      <div className="cc-linea-campos">
        <input ref={campo} value={monto} onChange={(e) => setMonto(e.target.value)} inputMode="decimal" placeholder={`Monto (${cuenta.moneda_codigo})`} aria-label="Monto" autoComplete="off" />
        <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (opcional): transferencia Nequi, abono…" aria-label="Nota" maxLength={120} autoComplete="off" />
        <div className="cc-linea-sentido" role="radiogroup" aria-label="Qué pasó">
          <button type="button" role="radio" aria-checked={baja} className={baja ? "activo" : ""} onClick={() => setBaja(true)}>
            {textos.baja}
          </button>
          <button type="button" role="radio" aria-checked={!baja} className={!baja ? "activo sube" : ""} onClick={() => setBaja(false)}>
            {textos.sube}
          </button>
        </div>
        <select value={caja} onChange={(e) => setCaja(e.target.value)} aria-label="Caja o cuenta" title="A dónde entra o de dónde sale la plata (se recuerda)">
          <option value={NINGUNA}>Sin caja</option>
          {cajas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
        <button type="submit" className="cc-linea-registrar" disabled={enviando || !valido}>
          {enviando ? "…" : "Registrar"}
        </button>
      </div>
      <small className="cc-linea-pie">
        {error ? (
          <span className="cc-linea-error">{error}</span>
        ) : queda ? (
          queda.startsWith("-") ? (
            `Quedaría: le debo ${dinero(queda.slice(1))}`
          ) : /[1-9]/.test(queda) ? (
            `Quedaría debiendo ${dinero(queda)}`
          ) : (
            "Quedaría en cero ✓"
          )
        ) : hecho ? (
          <span className="cc-linea-ok">✓ {hecho}</span>
        ) : (
          "Escribí el monto y Enter."
        )}
      </small>
    </form>
  );
}
