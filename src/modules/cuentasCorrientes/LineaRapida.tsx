import { useEffect, useRef, useState, type FormEvent } from "react";
import { getCajas, type Caja } from "../../api/cajas.api";
import { ApiError } from "../../api/client";
import { registrarMovimientoCC, type CuentaCorrienteResumen } from "../../api/cuentasCorrientes.api";
import { getMonedas, type Moneda } from "../../api/monedas.api";
import { dividirDecimales, formatearMonto, leerNumero, multiplicarDecimales, sumarDecimales } from "../../utils/montos";
import { sugerenciasDeTasa, useTablero } from "../tasas/tablero";
import { MarcaTablero, tasaDelTablero } from "../tasas/TasasDelDia";

const NINGUNA = "";
const claveCaja = (moneda: string) => `linea-rapida-caja-${moneda}`;
// las monedas "fuertes": dar dólares en una cuenta en pesos se multiplica por la tasa; dar pesos en una en dólares, se divide
const FUERTES = new Set(["USD", "EUR", "USDT"]);

/**
 * Cuentas por Cobrar y Pagar: registrar un movimiento en un renglón, sin abrir ventanas. Se escribe el monto, una
 * nota (opcional) y Enter. "Me pagó" baja lo que debe; "Le presté" lo sube (o, si yo le debo: "Le pagué" / "Me prestó").
 * Si dio otra moneda (100 USD en una cuenta en pesos), se pone la tasa y va el resultado (100 × 3.600 = $360.000);
 * en el movimiento queda anotado lo que dio y a qué tasa. Si se elige, la plata entra o sale de esa caja o cuenta, en
 * la moneda que dio (se recuerda la última por moneda).
 */
export function LineaRapida({ cuenta, saldo, onHecho }: { cuenta: CuentaCorrienteResumen; saldo: string; onHecho: () => void }) {
  const leDebo = saldo.startsWith("-") && /[1-9]/.test(saldo);
  // baja: el saldo va hacia cero (me pagó / le pagué) · sube: se aleja de cero (le presté / me prestó)
  const [baja, setBaja] = useState(true);
  const [monto, setMonto] = useState("");
  const [nota, setNota] = useState("");
  const [monedas, setMonedas] = useState<Moneda[]>([]);
  const [dio, setDio] = useState(cuenta.moneda_codigo);
  const [tasa, setTasa] = useState("");
  const [dividir, setDividir] = useState(false);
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
  // la tasa del día que aplica (dio dólares en una cuenta en pesos: compra; se le dieron: venta)
  const tablero = useTablero();
  const daPlata = leDebo ? baja : !baja;
  const sugerencias = dio === cuenta.moneda_codigo ? [] : sugerenciasDeTasa(tablero, { moneda: dio, entrega: cuenta.moneda_codigo, venta: daPlata }).filter((x) => !x.porcentaje);
  const principal = sugerencias.find((x) => !x.porDefecto) ?? null;
  const vinculada = tasaDelTablero(tasa, sugerencias);

  useEffect(() => {
    getCajas()
      .then((l) => setCajas(l.filter((c) => c.activo)))
      .catch(() => setCajas([]));
    getMonedas()
      .then(setMonedas)
      .catch(() => setMonedas([]));
  }, []);
  useEffect(() => campo.current?.focus(), [cuenta.id]);
  // al cambiar lo que dio: la caja que se usó con esa moneda, y si se multiplica o se divide
  useEffect(() => {
    try {
      setCaja(localStorage.getItem(claveCaja(dio)) ?? NINGUNA);
    } catch {
      // sin almacenamiento
    }
    setDividir(!FUERTES.has(dio) && FUERTES.has(cuenta.moneda_codigo));
    // si dio la moneda en que se le cobra (pesos en una cuenta en dólares), viene su tasa de cobro
    setTasa(dio !== cuenta.moneda_codigo && dio === cuenta.moneda_cobro_codigo && cuenta.tasa_cobro ? formatearMonto(cuenta.tasa_cobro) : "");
  }, [dio, cuenta.moneda_codigo, cuenta.moneda_cobro_codigo, cuenta.tasa_cobro]);
  // sin tasa propia, viene la del tablero (y si la que estaba era del tablero y cambia compra/venta, se cambia)
  const puesta = useRef("");
  useEffect(() => {
    if (!principal || dio === cuenta.moneda_codigo || (dio === cuenta.moneda_cobro_codigo && cuenta.tasa_cobro)) return;
    // (sin efectos dentro de setTasa: React puede llamar esa función dos veces y la segunda deshacía el cambio)
    if (tasa.trim() && tasa !== puesta.current) return; // la escribieron a mano: se respeta
    puesta.current = principal.valor;
    setTasa(principal.valor);
  }, [principal?.clave, principal?.valor, dio]); // eslint-disable-line react-hooks/exhaustive-deps

  const otraMoneda = dio !== cuenta.moneda_codigo;
  const decimales = cuenta.moneda_codigo === "COP" ? 0 : 2;
  const textos = leDebo ? { baja: "Le pagué", sube: "Me prestó" } : { baja: "Me pagó", sube: "Le presté" };
  const cuanto = leerNumero(monto)?.replace(/^-/, "") ?? null;
  const laTasa = otraMoneda ? (leerNumero(tasa)?.replace(/^-/, "") ?? null) : null;
  const montoValido = !!cuanto && /[1-9]/.test(cuanto);
  const tasaValida = !otraMoneda || (!!laTasa && /[1-9]/.test(laTasa));
  // lo que va a la cuenta, en su moneda
  const resultado = !montoValido || !tasaValida ? null : !otraMoneda ? cuanto : dividir ? dividirDecimales(cuanto!, laTasa!, decimales) : multiplicarDecimales(cuanto!, laTasa!, decimales);
  const valido = !!resultado && /[1-9]/.test(resultado);
  // en la cuenta: me debe en positivo. Me pagó / le presté (yo le debo: le pagué / me prestó) mueven el saldo así:
  const signo = leDebo ? (baja ? "" : "-") : baja ? "-" : "";
  const montoCuenta = valido ? `${signo}${resultado}` : null;
  const queda = montoCuenta ? sumarDecimales(saldo, montoCuenta) : null;
  const dineroEn = (v: string, codigo: string) => (codigo === "COP" ? `$${formatearMonto(v, "COP")}` : `${formatearMonto(v)} ${codigo}`);
  const dinero = (v: string) => dineroEn(v, cuenta.moneda_codigo);
  const laCaja = cajas.find((c) => String(c.id) === caja) ?? null;
  const monedaDio = monedas.find((m) => m.codigo === dio) ?? null;

  async function registrar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setHecho(null);
    if (!montoValido) return setError("Escribí el monto.");
    if (!tasaValida) return setError(`Escribí la tasa para pasar ${dio} a ${cuenta.moneda_codigo}.`);
    if (!montoCuenta) return setError("El resultado da cero: revisá el monto y la tasa.");
    if (otraMoneda && !monedaDio) return setError("No se encontró esa moneda: recargá la página.");
    setEnviando(true);
    try {
      const que = baja ? textos.baja : textos.sube;
      const conversion = otraMoneda ? ` (${formatearMonto(cuanto!)} ${dio} a ${formatearMonto(laTasa!)})` : "";
      await registrarMovimientoCC({
        cuentaId: cuenta.id,
        terceroId: cuenta.tercero_id,
        canalId: cuenta.canal_id,
        monedaId: cuenta.moneda_id,
        tipo: montoCuenta.startsWith("-") ? "ABONO" : "CARGO",
        // multiplicando: va lo que dio y la tasa (se ven en Cantidad y Tasa) · dividiendo: va el resultado
        ...(otraMoneda && !dividir
          ? { cantidadBase: `${montoCuenta.startsWith("-") ? "-" : ""}${cuanto}`, tasa: laTasa!, monedaBaseId: monedaDio!.id }
          : { monto: montoCuenta }),
        descripcion: `${que}${nota.trim() ? ` · ${nota.trim()}` : ""}${conversion}${laCaja ? ` (${montoCuenta.startsWith("-") ? "entra a" : "sale de"} ${laCaja.nombre})` : ""}`,
        // la plata va al revés de la cuenta (si baja lo que debe, entra a la caja; si sube, sale), en la moneda que dio
        ...(laCaja
          ? { cajaId: laCaja.id, montoCaja: montoCuenta.startsWith("-") ? cuanto! : `-${cuanto}`, monedaCajaId: otraMoneda ? monedaDio!.id : cuenta.moneda_id }
          : {}),
      });
      try {
        localStorage.setItem(claveCaja(dio), caja);
      } catch {
        // no es grave
      }
      setHecho(`${que} ${dineroEn(cuanto!, dio)}${otraMoneda ? ` = ${dinero(resultado!)}` : ""}${laCaja ? ` · ${laCaja.nombre}` : ""}`);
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
      <div className={`cc-linea-campos ${otraMoneda ? "con-tasa" : ""}`}>
        <span className="cc-linea-monto">
          <input ref={campo} value={monto} onChange={(e) => setMonto(e.target.value)} inputMode="decimal" placeholder="Monto" aria-label="Monto" autoComplete="off" />
          <select value={dio} onChange={(e) => setDio(e.target.value)} aria-label="Moneda en que dio" title="En qué moneda dio (o se le dio) la plata">
            {(monedas.length ? monedas : [{ id: cuenta.moneda_id, codigo: cuenta.moneda_codigo, nombre: cuenta.moneda_codigo }]).map((m) => (
              <option key={m.id} value={m.codigo}>
                {m.codigo}
              </option>
            ))}
          </select>
        </span>
        {otraMoneda && (
          <span className="cc-linea-tasa">
            <button type="button" onClick={() => setDividir((d) => !d)} title={dividir ? "Divide por la tasa (tocar para multiplicar)" : "Multiplica por la tasa (tocar para dividir)"}>
              {dividir ? "÷" : "×"}
            </button>
            <input
              value={tasa}
              onChange={(e) => setTasa(e.target.value)}
              inputMode="decimal"
              placeholder="Tasa"
              aria-label={`Tasa de ${dio} a ${cuenta.moneda_codigo}`}
              autoComplete="off"
              className={vinculada ? "td-tasa-tablero" : undefined}
              title={vinculada ? `Tablero · ${vinculada.etiqueta}` : undefined}
            />
          </span>
        )}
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
          <>
            {otraMoneda && (
              <b>
                {dineroEn(cuanto!, dio)} {dividir ? "÷" : "×"} {formatearMonto(laTasa!)} = {dinero(resultado!)} ·{" "}
              </b>
            )}
            {vinculada && (
              <>
                <MarcaTablero sugerencia={vinculada} />{" "}
              </>
            )}
            {queda.startsWith("-") ? `Quedaría: le debo ${dinero(queda.slice(1))}` : /[1-9]/.test(queda) ? `Quedaría debiendo ${dinero(queda)}` : "Quedaría en cero ✓"}
          </>
        ) : hecho ? (
          <span className="cc-linea-ok">✓ {hecho}</span>
        ) : otraMoneda && montoValido ? (
          `Escribí la tasa: ${dio} a ${cuenta.moneda_codigo}.`
        ) : (
          `Escribí el monto y Enter. Si dio otra moneda, elegila al lado del monto (la cuenta es en ${cuenta.moneda_codigo}).`
        )}
      </small>
    </form>
  );
}
