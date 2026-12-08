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
