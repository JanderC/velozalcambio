import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { formatearMonto, leerNumero } from "../../utils/montos";
import { conPuntos } from "./CuadroBancos";

/*
 * El cierre general (Capital de giros): pesos de todas las cuentas, bolívares, dólares en efectivo, Zelle, euros, USDT…, cada
 * uno con su tasa escrita a mano, y todo llevado a pesos. No se enlaza con ninguna cuenta: todo se escribe a mano (el USDT también, en sus filas). Lo que el sistema sabe sale al lado como
 * sugerencia ("sistema: $…"), y con tocarlo se copia en la casilla; pero lo que cuenta es lo que se escribe.
 */

export interface FilaCierre {
  nombre: string;
  cantidad: string; // como se escribe: "15.000" · "1.234,56"
  tasa: string; // vacía: la tasa de referencia (o 1 si es en pesos)
}
export interface CierreManual {
  cop: string;
  usd: string;
  tasaUsd: string;
  eur: string;
  tasaEur: string;
  porCobrar: string;
  porPagar: string; // lo que se le debe a los clientes: resta del capital
  ves: string; // bolívares de todas las cuentas
  tasaVes: string; // pesos por bolívar
  zelle: string;
  tasaZelle: string;
  // de los cierres viejos (ya no se muestran)
  bancolombia: string;
  bolivares: string;
  pagarFuera: string;
  cobrarFuera: string;
  usdt: FilaCierre[];
  otras: FilaCierre[];
  tasasEfectivo?: Record<string, string>; // la tasa de los dólares/euros de cada caja, a mano
  orden?: string[]; // el orden de las filas fijas (se mueven con las flechas)
}
export const filaCierre = (nombre = ""): FilaCierre => ({ nombre, cantidad: "", tasa: "" });
export const CIERRE_INICIAL: CierreManual = {
  cop: "",
  usd: "",
  tasaUsd: "",
  eur: "",
  tasaEur: "",
  porCobrar: "",
  porPagar: "",
  ves: "",
  tasaVes: "",
  zelle: "",
  tasaZelle: "",
  bancolombia: "",
  bolivares: "",
  pagarFuera: "",
  cobrarFuera: "",
  usdt: [filaCierre("USDT 1"), filaCierre("USDT 2"), filaCierre("USDT 3")],
  otras: [filaCierre()],
};

const num = (texto: string | undefined) => {
  const n = texto && texto.trim() ? leerNumero(texto) : null;
  return n ? Number(n) : 0;
};
const pesos = (n: number) => `${n < 0 ? "−" : ""}$${formatearMonto(String(Math.round(Math.abs(n))))}`;
const conDecimales = (n: number) => `${n < 0 ? "−" : ""}${formatearMonto(Math.abs(n).toFixed(2))}`;
// los dólares en Capital van sin decimales
const sinDecimales = (n: number) => `${n < 0 ? "−" : ""}${formatearMonto(String(Math.round(Math.abs(n))))}`;
// un número del sistema escrito como se escribe a mano (para copiarlo en la casilla)
const comoEscrito = (n: number, decimales: boolean) => conPuntos(decimales ? n.toFixed(2).replace(".", ",") : String(Math.round(n)));

type Clave = "cop" | "ves" | "usd" | "zelle" | "eur" | "porCobrar" | "porPagar";
type ClaveTasa = "tasaVes" | "tasaUsd" | "tasaZelle" | "tasaEur";
export interface Sugerencias {
  cop: number;
  ves: number;
  usd: number;
  zelle: number;
  eur: number;
  porCobrar: number;
  porPagar: number;
}

/** Las casillas fijas del cierre, en el orden en que se cuentan; las que no son pesos llevan su tasa a mano. */
const FIJAS: { clave: Clave; nombre: string; moneda: "COP" | "VES" | "USD" | "EUR"; campoTasa?: ClaveTasa; resta?: boolean }[] = [
  { clave: "cop", nombre: "Bancos Bancolombia y Nequi", moneda: "COP" },
  { clave: "ves", nombre: "Bancos Venezuela (bolívares)", moneda: "VES", campoTasa: "tasaVes" },
  { clave: "usd", nombre: "Dólares en efectivo", moneda: "USD", campoTasa: "tasaUsd" },
  { clave: "zelle", nombre: "Zelle", moneda: "USD", campoTasa: "tasaZelle" },
  { clave: "eur", nombre: "Euros", moneda: "EUR", campoTasa: "tasaEur" },
  { clave: "porCobrar", nombre: "Por cobrar", moneda: "COP" },
  { clave: "porPagar", nombre: "Por pagar", moneda: "COP", resta: true },
];

/** Cada renglón del cierre en pesos (el total y lo que se guarda con el cuadre salen de acá). */
// bolivaresAnclados: el total de la tabla Bolívares; si viene, la fila de bolívares sale de ahí (con la tasa de esa tabla)
// pesosAnclados: el total de la tabla Bancolombia y Nequi; si viene, la fila de pesos sale de ahí
/** El efectivo de una caja (Caja Fuerte, Taquilla 1…), como lo dice el sistema. */
export interface EfectivoCaja {
  nombre: string;
  cop: number;
  usd: number;
  eur: number;
}

export function cuentasDelCierre(c: CierreManual, tasaDolar: number, tasaEuro: number, tasaBs = 0, bolivaresAnclados?: number, pesosAnclados?: number, cajas: EfectivoCaja[] = [], eurosAnclados?: number) {
  const porDefecto: Record<ClaveTasa, number> = { tasaVes: tasaBs, tasaUsd: tasaDolar, tasaZelle: tasaDolar, tasaEur: tasaEuro };
  const fijas = FIJAS.map((f) => {
    const anclada = f.clave === "ves" && bolivaresAnclados !== undefined;
    const pesosDeTabla = f.clave === "cop" && pesosAnclados !== undefined;
    const eurosDelSistema = f.clave === "eur" && eurosAnclados !== undefined;
    const cantidad = anclada ? bolivaresAnclados : pesosDeTabla ? pesosAnclados : eurosDelSistema ? eurosAnclados : num(c[f.clave]);
    const tasa = anclada ? num(c.tasaVes) || tasaBs : f.campoTasa ? num(c[f.campoTasa]) || porDefecto[f.campoTasa] : 1;
    return { ...f, cantidad, tasa, pesos: cantidad * tasa * (f.resta ? -1 : 1) };
  });
  const usdt = c.usdt.map((f) => ({ cantidad: num(f.cantidad), tasa: num(f.tasa) || tasaDolar })).map((f) => ({ ...f, pesos: f.cantidad * f.tasa }));
  const otras = c.otras.map((f) => ({ cantidad: num(f.cantidad), tasa: num(f.tasa) || 1 })).map((f) => ({ ...f, pesos: f.cantidad * f.tasa }));
  // el efectivo de cada caja, por moneda: pesos × 1, dólares y euros con la tasa de su fila (o la de referencia)
  const tasaUsd = num(c.tasaUsd) || tasaDolar;
  const tasaEur = num(c.tasaEur) || tasaEuro;
  const efectivo = cajas.flatMap((k) => [
    { clave: `${k.nombre}-COP`, nombre: `Efectivo ${k.nombre} · pesos`, moneda: "COP" as const, cantidad: k.cop, tasa: 1, pesos: k.cop },
    { clave: `${k.nombre}-USD`, nombre: `Efectivo ${k.nombre} · dólares`, moneda: "USD" as const, cantidad: k.usd, tasa: num(c.tasasEfectivo?.[`${k.nombre}-USD`]) || tasaUsd, pesos: 0 },
    ...(k.eur && eurosAnclados === undefined ? [{ clave: `${k.nombre}-EUR`, nombre: `Efectivo ${k.nombre} · euros`, moneda: "EUR" as const, cantidad: k.eur, tasa: num(c.tasasEfectivo?.[`${k.nombre}-EUR`]) || tasaEur, pesos: 0 }] : []),
  ]).map((e) => ({ ...e, pesos: e.cantidad * e.tasa }));
  const total = [...fijas, ...efectivo, ...usdt, ...otras].reduce((s, f) => s + f.pesos, 0);
  return { fijas, efectivo, usdt, otras, total };
}

/** Cierre general: pesos, bolívares, dólares en efectivo, Zelle, euros, por cobrar, USDT y otras, todo a mano y llevado a pesos. */
export function CierreCajaFuerte({
  valor,
  onCambio,
  soloLectura,
  tasaDolar,
  tasaEuro,
  tasaBs = 0,
  bolivaresAnclados,
  pesosAnclados,
  cajas = [],
  eurosAnclados,
  sugerencias,
}: {
  valor: CierreManual;
  onCambio: (c: CierreManual) => void;
  soloLectura: boolean;
  tasaDolar: number;
  tasaEuro: number;
  tasaBs?: number;
  bolivaresAnclados?: number;
  pesosAnclados?: number;
  cajas?: EfectivoCaja[];
  eurosAnclados?: number;
  sugerencias: Sugerencias | null;
}) {
  const c = cuentasDelCierre(valor, tasaDolar, tasaEuro, tasaBs, bolivaresAnclados, pesosAnclados, cajas, eurosAnclados);
  const poner = (cambio: Partial<CierreManual>) => onCambio({ ...valor, ...cambio });
  const cambiarFila = (lista: "usdt" | "otras", i: number, cambio: Partial<FilaCierre>) => poner({ [lista]: valor[lista].map((f, j) => (j === i ? { ...f, ...cambio } : f)) });
  const quitarFila = (lista: "usdt" | "otras", i: number) => {
    const nueva = valor[lista].filter((_, j) => j !== i);
    poner({ [lista]: nueva.length ? nueva : [filaCierre()] });
  };
  const simbolo = (m: "COP" | "VES" | "USD" | "EUR") => (m === "EUR" ? "€" : m === "VES" ? "Bs " : "$");
  // subir y bajar filas: las fijas en el orden guardado; las de USDT y las otras dentro de su lista
  const posFija = (clave: string) => {
    const i = (valor.orden ?? []).indexOf(clave);
    return i === -1 ? 1000 + FIJAS.findIndex((x) => x.clave === clave) : i;
  };
  const fijasOrdenadas = [...c.fijas].sort((a, b) => posFija(a.clave) - posFija(b.clave));
  const moverFija = (i: number, paso: -1 | 1) => {
    const claves = fijasOrdenadas.map((x) => x.clave as string);
    const j = i + paso;
    if (j < 0 || j >= claves.length) return;
    [claves[i], claves[j]] = [claves[j]!, claves[i]!];
    poner({ orden: claves });
  };
  const moverLibre = (lista: "usdt" | "otras", i: number, paso: -1 | 1) => {
    const filas = [...valor[lista]];
    const j = i + paso;
    if (j < 0 || j >= filas.length) return;
    [filas[i], filas[j]] = [filas[j]!, filas[i]!];
    poner({ [lista]: filas });
  };
  const flechas = (i: number, total: number, mover: (paso: -1 | 1) => void) =>
    soloLectura ? null : (
      <span className="cap-mover">
        <button type="button" onClick={() => mover(-1)} disabled={i === 0} aria-label="Subir" title="Subir">
          <ArrowUp size={13} />
        </button>
        <button type="button" onClick={() => mover(1)} disabled={i === total - 1} aria-label="Bajar" title="Bajar">
          <ArrowDown size={13} />
        </button>
      </span>
    );

  const filaLibre = (lista: "usdt" | "otras", f: FilaCierre, i: number) => {
    const calc = (lista === "usdt" ? c.usdt : c.otras)[i]!;
    return (
      <tr key={`${lista}-${i}`}>
        <td>
          <input
            value={f.nombre}
            onChange={(e) => cambiarFila(lista, i, { nombre: e.target.value })}
            placeholder={lista === "usdt" ? "Cuenta USDT" : "Otra (ej. Caja 1 sencillo)"}
            disabled={soloLectura}
            aria-label="Nombre"
          />
        </td>
        <td className="num">
          <input value={f.cantidad} onChange={(e) => cambiarFila(lista, i, { cantidad: conPuntos(e.target.value) })} inputMode="decimal" placeholder={lista === "usdt" ? "USDT 0" : "$ 0"} disabled={soloLectura} aria-label="Cantidad" />
        </td>
        <td className="num">
          <input
            value={f.tasa}
            onChange={(e) => cambiarFila(lista, i, { tasa: conPuntos(e.target.value) })}
            inputMode="decimal"
            placeholder={lista === "usdt" ? (tasaDolar ? formatearMonto(String(tasaDolar)) : "tasa") : "1"}
            disabled={soloLectura}
            aria-label="Tasa"
          />
        </td>
        <td className="num cap-calculado">{calc.cantidad ? pesos(calc.pesos) : "—"}</td>
        <td className="cap-quitar">
          {flechas(i, valor[lista].length, (p) => moverLibre(lista, i, p))}
          {!soloLectura && (
            <button type="button" onClick={() => quitarFila(lista, i)} aria-label="Quitar esta fila" title="Quitar">
              <X size={13} />
            </button>
          )}
        </td>
      </tr>
    );
  };

  return (
    <section className="cap-bloque oscuro ancho cap-cierre-cf">
      <h2>Cierre general</h2>
      <div className="cap-tabla">
        <table>
          <thead>
            <tr>
              <th>Concepto</th>
              <th className="num">Cantidad</th>
              <th className="num">Tasa</th>
              <th className="num">Pesos</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {fijasOrdenadas.map((f, idx) => {
              const sug = sugerencias?.[f.clave];
              // Bolívares: sale de la tabla Bolívares de abajo (total y tasa), no se escribe acá
              // Pesos: sale de la tabla Bancolombia y Nequi de abajo
              if (f.clave === "cop" && pesosAnclados !== undefined)
                return (
                  <tr key={f.clave} className="cap-cierre-anclada">
                    <td>
                      {f.nombre}
                      <small> · de la tabla Bancolombia y Nequi</small>
                    </td>
                    <td className="num">{pesos(f.cantidad)}</td>
                    <td className="num">
                      <span className="cap-tasa-fija">× 1</span>
                    </td>
                    <td className="num cap-calculado">{f.cantidad ? pesos(f.pesos) : "—"}</td>
                    <td className="cap-quitar">{flechas(idx, fijasOrdenadas.length, (p) => moverFija(idx, p))}</td>
                  </tr>
                );
              // Euros: lo que hay en euros en las cajas, como en Caja Fuerte (la tasa se escribe)
              if (f.clave === "eur" && eurosAnclados !== undefined)
                return (
                  <tr key={f.clave} className="cap-cierre-anclada">
                    <td>
                      {f.nombre}
                      <small> · del sistema (como en Caja Fuerte)</small>
                    </td>
                    <td className="num">€{conDecimales(f.cantidad)}</td>
                    <td className="num">
                      <input
                        value={valor.tasaEur}
                        onChange={(e) => poner({ tasaEur: conPuntos(e.target.value) })}
                        inputMode="decimal"
                        placeholder={f.tasa ? formatearMonto(String(f.tasa)) : "tasa"}
                        disabled={soloLectura}
                        aria-label="Tasa de los euros"
                      />
                    </td>
                    <td className="num cap-calculado">{f.cantidad ? pesos(f.pesos) : "—"}</td>
                    <td className="cap-quitar">{flechas(idx, fijasOrdenadas.length, (p) => moverFija(idx, p))}</td>
                  </tr>
                );
              if (f.clave === "ves" && bolivaresAnclados !== undefined)
                return (
                  <tr key={f.clave} className="cap-cierre-anclada">
                    <td>
                      {f.nombre}
                      <small> · de la tabla Bolívares</small>
                    </td>
                    <td className="num">Bs {conDecimales(f.cantidad)}</td>
                    <td className="num">
                      <input
                        value={valor.tasaVes}
                        onChange={(e) => poner({ tasaVes: conPuntos(e.target.value) })}
                        inputMode="decimal"
                        placeholder={f.tasa ? formatearMonto(String(f.tasa)) : "tasa"}
                        disabled={soloLectura}
                        aria-label="Tasa de los bolívares"
                      />
                    </td>
                    <td className="num cap-calculado">{f.cantidad ? pesos(f.pesos) : "—"}</td>
                    <td className="cap-quitar">{flechas(idx, fijasOrdenadas.length, (p) => moverFija(idx, p))}</td>
                  </tr>
                );
              return (
                <tr key={f.clave} className={f.resta ? "cap-cierre-resta" : ""}>
                  <td>
                    {f.nombre}
                    {f.resta && <small> (resta)</small>}
                    {!soloLectura && sug ? (
                      <button type="button" className="cap-sugerido" onClick={() => poner({ [f.clave]: comoEscrito(sug, f.moneda === "VES" || f.moneda === "EUR") })} title="Copiar lo que dice el sistema">
                        sistema: {simbolo(f.moneda)}
                        {f.moneda === "COP" ? formatearMonto(String(Math.round(sug))) : f.moneda === "USD" ? sinDecimales(sug) : conDecimales(sug)}
                      </button>
                    ) : null}
                  </td>
                  <td className="num">
                    <input value={valor[f.clave]} onChange={(e) => poner({ [f.clave]: conPuntos(e.target.value) })} inputMode="decimal" placeholder={`${simbolo(f.moneda)} 0`} disabled={soloLectura} aria-label={f.nombre} />
                  </td>
                  <td className="num">
                    {f.campoTasa ? (
                      <input
                        value={valor[f.campoTasa]}
                        onChange={(e) => poner({ [f.campoTasa!]: conPuntos(e.target.value) })}
                        inputMode="decimal"
                        placeholder={f.tasa ? formatearMonto(String(f.tasa)) : "tasa"}
                        disabled={soloLectura}
                        aria-label={`Tasa de ${f.nombre}`}
                      />
                    ) : (
                      <span className="cap-tasa-fija">× 1</span>
                    )}
                  </td>
                  <td className="num cap-calculado">{f.cantidad ? pesos(f.pesos) : "—"}</td>
                  <td className="cap-quitar">{flechas(idx, fijasOrdenadas.length, (p) => moverFija(idx, p))}</td>
                </tr>
              );
            })}
            {/* el efectivo de cada caja (Caja Fuerte y taquillas), por separado, como lo dice el sistema */}
            {c.efectivo.map((e) => (
              <tr key={e.clave} className="cap-cierre-anclada">
                <td>
                  {e.nombre}
                  <small> · del sistema</small>
                </td>
                <td className="num">{e.moneda === "COP" ? pesos(e.cantidad) : e.moneda === "EUR" ? `€${conDecimales(e.cantidad)}` : `US${sinDecimales(e.cantidad)}`}</td>
                <td className="num">
                  {e.moneda === "COP" ? (
                    <span className="cap-tasa-fija">× 1</span>
                  ) : (
                    <input
                      value={valor.tasasEfectivo?.[e.clave] ?? ""}
                      onChange={(ev) => poner({ tasasEfectivo: { ...(valor.tasasEfectivo ?? {}), [e.clave]: conPuntos(ev.target.value) } })}
                      inputMode="decimal"
                      placeholder={e.tasa ? formatearMonto(String(e.tasa)) : "tasa"}
                      disabled={soloLectura}
                      aria-label={`Tasa de ${e.nombre}`}
                    />
                  )}
                </td>
                <td className="num cap-calculado">{e.cantidad ? pesos(e.pesos) : "—"}</td>
                <td />
              </tr>
            ))}
            {valor.usdt.map((f, i) => filaLibre("usdt", f, i))}
            {!soloLectura && (
              <tr className="cap-agregar">
                <td colSpan={5}>
                  <button type="button" onClick={() => poner({ usdt: [...valor.usdt, filaCierre(`USDT ${valor.usdt.length + 1}`)] })}>
                    <Plus size={13} /> Agregar USDT
                  </button>
                </td>
              </tr>
            )}
            {valor.otras.map((f, i) => filaLibre("otras", f, i))}
            {!soloLectura && (
              <tr className="cap-agregar">
                <td colSpan={5}>
                  <button type="button" onClick={() => poner({ otras: [...valor.otras, filaCierre()] })}>
                    <Plus size={13} /> Otra opción
                  </button>
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="cap-fila-oscura">
              <td>Capital total (en pesos)</td>
              <td className="num">{tasaDolar ? `US${sinDecimales(c.total / tasaDolar)}` : ""}</td>
              <td />
              <td className="num">{pesos(c.total)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
