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
//   Operación confirmada. ¡Gracias por operar con nosotros!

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
      : "Operación confirmada. ¡Gracias por operar con nosotros!",
  ].join("\n");
}

// Confirmaciones: el mensaje al cliente cuando la operación fue por Zelle.
//   ¡Operación confirmada!
//   Estimado(a) Angela Jaimes:
//   Confirmación: d5nkp6uqm
//   Fecha: 07/12/2026
//   Destinatario: RAQUEL RUIZ VELAZCO (rvrv.2911@gmail.com)
//   Monto enviado: $140.00
//   Tasa: 3.900
//   Recibe: $546.000
//   Pago enviado por Zelle exitosamente. ¡Cualquier duda nos avisa!

const SUFIJO_DIVISION_USD = / \(([\d.,]+) USD a ([\d.,]+)\)/i;

/** Si el movimiento fue un Zelle: cuántos dólares y la tasa (dividida o no). null si no lo fue. */
export function datosZelle(
  m: Pick<FilaEstadoCuenta, "descripcion" | "cantidad_base" | "tasa" | "tasa_es_porcentaje" | "moneda_base_codigo" | "monto">,
  monedaCuenta: string
): { dolares: string; tasa: string | null; dividio: boolean } | null {
  const descripcion = m.descripcion ?? "";
  if (!/zelle/i.test(descripcion)) return null;
  const div = SUFIJO_DIVISION_USD.exec(descripcion);
  if (div) {
    const dolares = leerNumero(div[1]!);
    return dolares ? { dolares, tasa: leerNumero(div[2]!), dividio: true } : null;
  }
  // con cantidad y tasa (o comisión): lo enviado es la cantidad
  if (m.cantidad_base && m.tasa && (!m.moneda_base_codigo || m.moneda_base_codigo === "USD"))
    return { dolares: m.cantidad_base.replace(/^-/, ""), tasa: m.tasa, dividio: false };
  // la cuenta misma es en dólares, sin tasa: lo enviado es el monto
  if (monedaCuenta === "USD") return { dolares: m.monto.replace(/^-/, ""), tasa: null, dividio: false };
  return null;
}

export function mensajeZelle(d: {
  nombre: string;
  enProceso: boolean;
  confirmacion: string; // la referencia, sin "Ref:"
  fecha: string;
  destinatario: string | null;
  dolares: string;
  tasa: string | null; // ya escrita como se muestra
  recibe: string | null; // ya con su símbolo; null si la cuenta es en dólares
}) {
  const fecha = new Date(d.fecha).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", year: "numeric" });
  // en dólares, como sale en Zelle: $1,400.00
  const enviado = Number(d.dolares).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return [
    d.enProceso ? "¡Operación en proceso de confirmación!" : "¡Operación confirmada!",
    `Estimado(a) ${d.nombre}:`,
    ...(d.confirmacion && d.confirmacion !== "—" ? [`Confirmación: ${d.confirmacion}`] : []),
    `Fecha: ${fecha}`,
    ...(d.destinatario?.trim() ? [`Destinatario: ${d.destinatario.trim()}`] : []),
    `Monto enviado: $${enviado}`,
    ...(d.tasa ? [`Tasa: ${d.tasa}`] : []),
    ...(d.recibe ? [`Recibe: ${d.recibe}`] : []),
    d.enProceso ? "Pago por Zelle en proceso de confirmación. En breves minutos le avisamos." : "Pago enviado por Zelle exitosamente. ¡Cualquier duda nos avisa!",
  ].join("\n");
}

// Confirmaciones: el mensaje al cliente cuando lo que llegó fueron pesos (Nequi, Bancolombia, consignación…).
//   ¡Fondos recibidos y confirmados! ✅
//   Estimado(a) Angela Jaimes:
//   Fecha: 07/12/2026
//   Refs: M11065224 / M11065225
//   Total recibido: $310.000
//   Tasa: 3.900
//   Recibe: 79,49 USD
//   Beneficiario: Pausolino Sanchez Torres (0102****8511)
//   Estado: confirmado y disponible para recoger.
//
//   ¡Gracias por confiar en Veloz al Cambio!

const SUFIJO_DIVISION_COP = / \(([\d.,]+) COP a ([\d.,]+)\)/i;

/** Si lo que llegó fueron pesos: cuántos y la tasa (o comisión). null si fue otra moneda. */
export function datosPesos(
  m: Pick<FilaEstadoCuenta, "descripcion" | "cantidad_base" | "tasa" | "tasa_es_porcentaje" | "moneda_base_codigo" | "monto">,
  monedaCuenta: string
): { pesos: string; tasa: string | null; dividio: boolean; porcentaje: boolean } | null {
  const descripcion = m.descripcion ?? "";
  const div = SUFIJO_DIVISION_COP.exec(descripcion);
  if (div) {
    const pesos = leerNumero(div[1]!);
    return pesos ? { pesos, tasa: leerNumero(div[2]!), dividio: true, porcentaje: false } : null;
  }
  if (m.cantidad_base && m.tasa) {
    // la cantidad está en pesos si se eligió COP, o si es una comisión en una cuenta en pesos
    // ...o si llegó por un medio en pesos (Bancolombia, Nequi, Daviplata, consignación) sin elegir moneda
    const medioEnPesos = /bancolombia|nequi|daviplata|consignaci|pesos/i.test(descripcion);
    const enPesos = m.moneda_base_codigo
      ? m.moneda_base_codigo === "COP"
      : (m.tasa_es_porcentaje && monedaCuenta === "COP") || (medioEnPesos && monedaCuenta !== "COP");
    return enPesos ? { pesos: m.cantidad_base.replace(/^-/, ""), tasa: m.tasa, dividio: false, porcentaje: m.tasa_es_porcentaje } : null;
  }
  // cuenta en pesos sin tasa: lo recibido es el monto
  if (monedaCuenta === "COP" && !m.cantidad_base) return { pesos: m.monto.replace(/^-/, ""), tasa: null, dividio: false, porcentaje: false };
  return null;
}

export function mensajePesos(d: {
  nombre: string;
  enProceso: boolean;
  fecha: string;
  refs: string; // "M11065224 / M11065225" (sin "Ref:")
  pesos: string;
  tasa: string | null; // ya escrita como se muestra
  recibe: string | null; // ya con su moneda; null si es lo mismo que lo recibido
  beneficiario: string | null;
  enBolivares?: boolean; // recibe bolívares: se le transfieren, no se retiran en taquilla
}) {
  const fecha = new Date(d.fecha).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", year: "numeric" });
  return [
    d.enProceso ? "¡Fondos recibidos! ⏳" : "¡Fondos recibidos y confirmados! ✅",
    `Estimado(a) ${d.nombre}:`,
    `Fecha: ${fecha}`,
    ...(d.refs && d.refs !== "—" ? [`${d.refs.includes("/") ? "Refs" : "Ref"}: ${d.refs}`] : []),
    `Total recibido: $${formatearMonto(d.pesos, "COP")}`,
    ...(d.tasa ? [`Tasa: ${d.tasa}`] : []),
    ...(d.recibe ? [`Recibe: ${d.recibe}`] : []),
    ...(d.beneficiario?.trim() ? [`Beneficiario: ${taparCuentas(d.beneficiario.trim())}`] : []),
    d.enProceso
      ? "Estado: en proceso de confirmación. En breves minutos le avisamos."
      : d.enBolivares
        ? "Estado: confirmado. Los bolívares se le envían por transferencia."
        : "Estado: confirmado y disponible para recoger.",
    "",
    "¡Gracias por confiar en Veloz al Cambio!",
  ].join("\n");
}
