import type { FilaEstadoCuenta } from "../../api/cuentasCorrientes.api";
import { formatearMonto, leerNumero } from "../../utils/montos";

// Confirmaciones: el mensaje al cliente cuando la operación fue en bolívares.
//   ¡Operación confirmada!
//   Estimado(a) Angela Jaimes:
//   Ref: 059132528891
//   Fecha: 08/12/2026
//   Monto: 50.000,00 Bs
//   Tasa: 322,58 Bs/$
//   Recibe: $155.000
//   Beneficiario: Pausolino Sanchez Torres (0102****8511)
//
//   Ya se encuentra disponible para recoger. ¡Cualquier duda nos avisa!

export interface DatosBolivares {
  bolivares: string; // cuántos Bs mandó
  tasa: string; // como se escribió
  dividio: boolean; // Bs ÷ tasa (la tasa son Bs por cada peso o dólar) o Bs × tasa
}

const SUFIJO_DIVISION = / \(([\d.,]+) (VES|BS) a ([\d.,]+)\)/i;

/** Si el movimiento fue en bolívares: cuántos y a qué tasa. null si no lo fue. */
export function datosBolivares(m: Pick<FilaEstadoCuenta, "descripcion" | "cantidad_base" | "tasa" | "tasa_es_porcentaje" | "moneda_base_codigo">): DatosBolivares | null {
  const descripcion = m.descripcion ?? "";
  // dividido: lo que se movió de verdad quedó anotado en la descripción, "(50.000 VES a 322,58)"
  const div = SUFIJO_DIVISION.exec(descripcion);
  if (div) {
    const bolivares = leerNumero(div[1]!);
    const tasa = leerNumero(div[3]!);
    return bolivares && tasa ? { bolivares, tasa, dividio: true } : null;
  }
  // multiplicado: la cantidad en Bs (moneda elegida, o una operación de bolívares sin moneda elegida)
  if (!m.cantidad_base || !m.tasa || m.tasa_es_porcentaje) return null;
  const enBolivares = m.moneda_base_codigo ? m.moneda_base_codigo === "VES" : /bol[ií]var/i.test(descripcion);
  return enBolivares ? { bolivares: m.cantidad_base.replace(/^-/, ""), tasa: m.tasa, dividio: false } : null;
}

/** Bs con dos decimales siempre: 50.000,00 */
function bolivaresConDecimales(valor: string) {
  const [entero = "0", dec = ""] = valor.split(".");
  return `${formatearMonto(entero)},${(dec + "00").slice(0, 2)}`;
}

/** Las cuentas largas se tapan en el mensaje: 01020000008511 -> 0102****8511 */
function taparCuentas(texto: string) {
  return texto.replace(/(\(?)(\d[\d\s-]{9,}\d)(\)?)/g, (todo: string, _abre: string, c: string) => {
    const d = c.replace(/\D/g, "");
    return d.length >= 10 ? `(${d.slice(0, 4)}****${d.slice(-4)})` : todo;
  }).replace(/(\S)\(/g, "$1 (");
}

export function mensajeBolivares(d: {
  nombre: string;
  enProceso: boolean;
  referencia: string; // "Ref: 0591..."
  fecha: string;
  datos: DatosBolivares;
  recibe: string; // ya con su símbolo: $155.000
  simboloCuenta: string; // "$" o "USD"
  beneficiario: string | null;
}) {
  const fecha = new Date(d.fecha).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", year: "numeric" });
  const unidad = d.datos.dividio ? `Bs/${d.simboloCuenta}` : `${d.simboloCuenta}/Bs`;
  return [
    d.enProceso ? "¡Operación en proceso de confirmación!" : "¡Operación confirmada!",
    `Estimado(a) ${d.nombre}:`,
    d.referencia,
    `Fecha: ${fecha}`,
    `Monto: ${bolivaresConDecimales(d.datos.bolivares)} Bs`,
    `Tasa: ${formatearMonto(d.datos.tasa)} ${unidad}`,
    `Recibe: ${d.recibe}`,
    ...(d.beneficiario?.trim() ? [`Beneficiario: ${taparCuentas(d.beneficiario.trim())}`] : []),
    "",
    d.enProceso ? "En breves minutos estará disponible. ¡Cualquier duda nos avisa!" : "Ya se encuentra disponible para recoger. ¡Cualquier duda nos avisa!",
  ].join("\n");
}

// Confirmaciones: el mensaje al cliente cuando la operación fue en USDT.
//   Transferencia USDT confirmada!
//   Estimado(a) Angela Jaimes:
//   Id. de orden: 470130150371991552
//   Fecha y hora: 08/12/2026 - 3:30 PM
//   Destinatario: Velozalduar
//   Monto enviado: 800 USDT
//   Tasa: 3.900
//   Recibe: $3.120.000
//   Estado: Acreditado en cuenta spot. Por favor verifique su saldo y confírmenos recepción. ¡Gracias por operar con nosotros!

const SUFIJO_DIVISION_USDT = / \(([\d.,]+) USDT a ([\d.,]+)\)/i;

/** Si el movimiento fue en USDT: cuántos USDT y la tasa (dividida o no). null si no lo fue. */
export function datosUsdt(
  m: Pick<FilaEstadoCuenta, "descripcion" | "cantidad_base" | "tasa" | "tasa_es_porcentaje" | "moneda_base_codigo" | "monto">,
  monedaCuenta: string
): { usdt: string; tasa: string | null; dividio: boolean } | null {
  const descripcion = m.descripcion ?? "";
  const div = SUFIJO_DIVISION_USDT.exec(descripcion);
  if (div) {
    const usdt = leerNumero(div[1]!);
    return usdt ? { usdt, tasa: leerNumero(div[2]!), dividio: true } : null;
  }
  // la cuenta misma es en USDT: lo enviado es el monto, sin tasa
  if (monedaCuenta === "USDT") return { usdt: m.monto.replace(/^-/, ""), tasa: null, dividio: false };
  if (!m.cantidad_base || !m.tasa) return null;
  const enUsdt = m.moneda_base_codigo ? m.moneda_base_codigo === "USDT" : /usdt|binance/i.test(descripcion);
  return enUsdt ? { usdt: m.cantidad_base.replace(/^-/, ""), tasa: m.tasa, dividio: false } : null;
}

export function mensajeUsdt(d: {
  nombre: string;
  enProceso: boolean;
  orden: string; // la referencia, sin "Ref:"
  fechaHora: string;
  destinatario: string | null;
  usdt: string;
  tasa: string | null; // ya escrita como se muestra (3.900, ÷ 0,25, -2%)
  recibe: string | null; // ya con su símbolo; null si la cuenta es en USDT
}) {
  const f = new Date(d.fechaHora);
  const fecha = f.toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", year: "numeric" });
  const hora = f.toLocaleTimeString("en-US", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" });
  return [
    d.enProceso ? "Transferencia USDT en proceso de confirmación" : "Transferencia USDT confirmada!",
    `Estimado(a) ${d.nombre}:`,
    ...(d.orden && d.orden !== "—" ? [`Id. de orden: ${d.orden}`] : []),
    `Fecha y hora: ${fecha} - ${hora}`,
    ...(d.destinatario?.trim() ? [`Destinatario: ${d.destinatario.trim()}`] : []),
    `Monto enviado: ${formatearMonto(d.usdt)} USDT`,
    ...(d.tasa ? [`Tasa: ${d.tasa}`] : []),
    ...(d.recibe ? [`Recibe: ${d.recibe}`] : []),
    d.enProceso
      ? "Estado: En proceso de confirmación. En breves minutos le avisamos. ¡Gracias por operar con nosotros!"
      : "Estado: Acreditado en cuenta spot. Por favor verifique su saldo y confírmenos recepción. ¡Gracias por operar con nosotros!",
  ].join("\n");
}
