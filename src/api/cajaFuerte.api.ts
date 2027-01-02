import { api } from "./client";

export type MonedaCajaFuerte = "USD" | "COP" | "EUR";

export interface SaldoCajaFuerte {
  codigo: MonedaCajaFuerte;
  decimales: number;
  monto: string;
  entroHoy: string;
  salioHoy: string;
}

export interface MovimientoCajaFuerte {
  id: number;
  fecha: string;
  tipo: "INGRESO" | "EGRESO";
  codigo: MonedaCajaFuerte;
  monto: string;
  concepto: string; // lo escrito al cargarlo, lo del cliente (con su referencia), o la transferencia que lo generó
  cliente: string | null; // de quién fue, si lo generó un cliente
  origen: "CLIENTE" | "VENTANILLA" | "ENTRE_CAJAS" | "MANUAL";
  // la operación que lo generó: cuánto, en qué moneda y a qué tasa (o comisión)
  operacion: { cantidad: string | null; moneda: string | null; tasa: string | null; divide: boolean; comisionPct: string | null } | null;
  manual: boolean; // cargado a mano desde este módulo
  corregible?: boolean; // cargado a mano en la Caja Fuerte: se puede corregir o eliminar (con permiso)
  anulado?: boolean; // eliminado: queda en la lista, sin contar
  historial?: CorreccionCaja[];
  usuario: string;
  // cómo quedó cada saldo después de este movimiento (null si esa moneda todavía no se había movido)
  saldoUsd: string | null;
  saldoCop: string | null;
  saldoEur: string | null;
}

export interface DatosMovimientoCaja {
  tipo: "INGRESO" | "EGRESO";
  moneda: MonedaCajaFuerte;
  monto: string;
  concepto: string;
}

/** Una corrección de un movimiento: cómo estaba, cómo quedó, quién y por qué. */
export interface CorreccionCaja {
  accion: "EDITADO" | "ELIMINADO";
  fecha: string;
  usuario: string | null;
  motivo: string;
  antes: DatosMovimientoCaja;
  despues: DatosMovimientoCaja | null;
}

/** Una caja creada con sus saldos en dólares, pesos y euros. */
export interface SaldosDeCaja {
  id: number;
  nombre: string;
  tipo: string;
  esFuerte: boolean;
  usd: string;
  cop: string;
  eur: string;
}

export interface CajaFuerte {
  puedeCorregir?: boolean; // solo David y Yisel
  caja: { id: number; nombre: string };
  cajaMovimientos: { id: number; nombre: string }; // la caja de la que se listan los movimientos
  cajas: SaldosDeCaja[]; // todas las cajas creadas
  saldos: SaldoCajaFuerte[];
  movimientos: MovimientoCajaFuerte[];
  paginacion: { pagina: number; porPagina: number; total: number; paginas: number };
}

export interface FiltrosCajaFuerte {
  pagina: number;
  porPagina: number;
  moneda?: MonedaCajaFuerte | "";
  tipo?: "INGRESO" | "EGRESO" | "";
  cajaId?: number | null; // ver los movimientos de otra caja
  buscar?: string; // cliente, referencia, descripción o quién lo hizo
}

/** Una página del libro de una caja. */
export interface LibroDeCaja {
  movimientos: MovimientoCajaFuerte[];
  paginacion: CajaFuerte["paginacion"];
}

export function getCajaFuerte(f: FiltrosCajaFuerte) {
  const q = new URLSearchParams({ pagina: String(f.pagina), porPagina: String(f.porPagina) });
  if (f.moneda) q.set("moneda", f.moneda);
  if (f.tipo) q.set("tipo", f.tipo);
  if (f.cajaId) q.set("cajaId", String(f.cajaId));
  if (f.buscar?.trim()) q.set("buscar", f.buscar.trim());
  return api.get<CajaFuerte>(`/caja-fuerte?${q.toString()}`);
}

/** Ingresa o egresa dinero. Devuelve la primera página, con el movimiento nuevo arriba. */
export function registrarMovimientoCajaFuerte(datos: { tipo: "INGRESO" | "EGRESO"; monedaCodigo: MonedaCajaFuerte; monto: string; concepto: string; porPagina: number }) {
  return api.post<CajaFuerte>("/caja-fuerte/movimientos", datos);
}

export function corregirMovimientoCajaFuerte(id: number, datos: { tipo: "INGRESO" | "EGRESO"; monedaCodigo: MonedaCajaFuerte; monto: string; concepto: string; motivo: string }) {
  return api.put<{ ok: true }>(`/caja-fuerte/movimientos/${id}`, datos);
}

/** No se borra: queda en la lista como eliminado y deja de contar. */
export function eliminarMovimientoCajaFuerte(id: number, motivo: string) {
  return api.post<{ ok: true }>(`/caja-fuerte/movimientos/${id}/eliminar`, { motivo });
}
