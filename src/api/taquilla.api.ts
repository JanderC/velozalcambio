import type { LibroDeCaja } from "./cajaFuerte.api";
import { api, ApiError } from "./client";

export type CodigoTaquilla = "COP" | "USD" | "EUR";
// Solo el efectivo mueve la caja: por Bancolombia o por otros métodos queda registrado y contado, sin tocarla
export type MedioTaquilla = "EFECTIVO" | "BANCOLOMBIA" | "OTROS";
/** "en efectivo", "por Bancolombia", "por otros métodos". */
export function textoMedio(medio: MedioTaquilla | null) {
  return medio === "BANCOLOMBIA" ? "por Bancolombia" : medio === "OTROS" ? "por otros métodos" : "en efectivo";
}

// Hay varias taquillas que trabajan igual, cada una con su caja: /taquilla (la 1), /taquilla-2… (se crean en Configuración).
// La pantalla dice cuál es al montarse y todas las llamadas de este archivo van a esa.
let base = "/taquilla";
export type NumeroTaquilla = number;
export function usarTaquilla(numero: NumeroTaquilla) {
  base = numero === 1 ? "/taquilla" : `/taquilla-${numero}`;
}

export interface SaldoTaquilla {
  moneda_id: number;
  codigo: CodigoTaquilla;
  decimales: number;
  monto: string; // lo que debe haber en la caja ahora
  inicial: string | null; // con cuánto abrió (null si la caja está cerrada)
  entradas: string; // lo que se sumó desde que abrió
  salidas: string; // lo que salió desde que abrió (pagos y descuentos)
}

/** Una solicitud de Confirmaciones: lo que hay que entregarle al cliente en efectivo. */
export interface SolicitudTaquilla {
  id: number;
  fecha: string;
  descripcion: string | null;
  monto: string;
  cantidad_base: string | null;
  tasa: string | null;
  comision_descontada: boolean;
  comision_incluida: boolean; // el % ya venía sumado en lo enviado
  cuenta_destino: string | null;
  // EN_PROCESO: Western todavía no la confirmó y no se puede pagar
  estado_confirmacion: "EN_PROCESO" | "CONFIRMADA" | null;
  tiene_comprobante: boolean;
  // quién la confirmó, cuándo y en qué taquilla (sin taquilla: se confirmó en Confirmaciones)
  confirmado_en?: string | null;
  confirmado_por_nombre?: string | null;
  confirmado_caja_nombre?: string | null;
  pagado_en: string | null;
  pagado_medio: MedioTaquilla | null; // por Bancolombia o por otros métodos no descuenta de la caja
  pagado_caja_id: number | null; // la taquilla que la pagó
  pagado_caja_nombre: string | null;
  // ya se le pagó una parte por banco: monto es lo que falta (lo que se entrega en efectivo)
  pagado_parcial?: string;
  monto_total?: string;
  pagado_por_nombre: string | null;
  registrado_por_nombre: string;
  cuenta_id: number;
  cliente_referencia: string | null;
  moneda_codigo: string;
  canal_nombre: string;
  cliente_nombre: string;
  cliente_telefono: string | null;
  cliente_cedula: string | null;
  // retiró otra persona (no el cliente)
  retira_nombre?: string | null;
  retira_cedula?: string | null;
  retira_telefono?: string | null;
}

export interface QuienRetira {
  nombre: string;
  cedula: string;
  telefono: string;
}

export interface CierreTaquilla {
  cerrada_en: string;
  abierta_en: string;
  por: string;
  monedas: { codigo: CodigoTaquilla; saldo_inicial: string; saldo_esperado: string; saldo_real: string; diferencia: string }[];
}

/** Un ingreso o egreso de ventanilla: total = cantidad x tasa, menos la comisión. */
export interface OperacionTaquilla {
  id: number;
  tipo: "INGRESO" | "EGRESO";
  cantidad: string;
  tasa: string | null;
  comision_pct: string | null;
  divide: boolean; // cantidad ÷ tasa en vez de ×
  moneda_operacion: string | null; // qué se compró o vendió
  medio: MedioTaquilla; // por Bancolombia o por otros métodos no mueve la caja
  total: string;
  descripcion: string | null;
  cliente_nombre: string | null;
  cliente_telefono: string | null;
  cliente_cedula: string | null;
  estado: "PENDIENTE" | "CONFIRMADA" | "ANULADA";
  created_at: string;
  confirmado_en: string | null;
  tiene_comprobante: boolean; // tiene guardada la imagen del comprobante
  // lo que mueve la caja (total) va en moneda_codigo; puede ser lo que trajo el cliente o el resultado de la cuenta
  moneda_codigo: string;
  resultado: string | null; // lo que sale de la cuenta, en moneda_resultado
  moneda_resultado: string | null;
  caja_lado: "MONTO" | "RESULTADO" | "AMBOS"; // AMBOS: efectivo por efectivo, entra un lado y sale el otro
  usuario_nombre: string;
  confirmado_por_nombre: string | null;
}

export interface Taquilla {
  // La Caja Fuerte: alimenta a la taquilla y recibe lo contado al cerrar
  cajaFuerte: { id: number; nombre: string; saldos: { codigo: CodigoTaquilla; monto: string }[] };
  // Ingresos y egresos de ventanilla de esta caja (o de hoy), más los que sigan pendientes
  operaciones: OperacionTaquilla[];
  // lo que entró o salió de esta caja desde otros módulos (ej. un cliente de Cuentas por Cobrar que pagó en efectivo)
  deOtrosModulos?: { id: number; tipo: "INGRESO" | "EGRESO"; monto: string; created_at: string; codigo: string; descripcion: string | null; cliente: string; usuario_nombre: string }[];
  // Pagos hechos por Bancolombia (de esta caja abierta, o de hoy si está cerrada): no tocan la caja
  pagosBancolombia: { cantidad: number; totales: { codigo: string; total: string }[] };
  // Lo mismo, los pagados por otros métodos
  pagosOtros: { cantidad: number; totales: { codigo: string; total: string }[] };
  caja: { id: number; nombre: string; saldos: SaldoTaquilla[] };
  sesion: { abierta: boolean; abierta_en: string | null; abierta_por: string | null };
  ultimoCierre: CierreTaquilla | null;
  pendientes: SolicitudTaquilla[];
  pagadasHoy: SolicitudTaquilla[];
  // las transferencias confirmadas hoy, en cualquier taquilla (para "Confirmar pagos")
  confirmadasHoy?: SolicitudTaquilla[];
}

export type MontosPorMoneda = Partial<Record<CodigoTaquilla, string>>;

/** El historial de esta taquilla en un rango de días: cierres, entregas, transferencias confirmadas y operaciones. */
export interface CierreHistorial {
  abierta_en: string;
  cerrada_en: string;
  abrio: string;
  entregas: number;
  operaciones: number;
  monedas: { codigo: CodigoTaquilla; inicial: string; esperado: string | null; contado: string | null; diferencia: string | null }[];
}
export interface HistorialTaquilla {
  desde: string;
  hasta: string;
  cierres: CierreHistorial[];
  entregas: SolicitudTaquilla[];
  totalesEntregas: { codigo: string; medio: "EFECTIVO" | "TRANSFERENCIA"; total: string; cantidad: number }[];
  confirmadas: { id: number; fecha: string; descripcion: string | null; monto: string; confirmado_en: string; confirmado_por_nombre: string | null; moneda_codigo: string; cliente_nombre: string; pagado_en: string | null }[];
  operaciones: OperacionTaquilla[];
}
export function getHistorialTaquilla(desde: string, hasta: string) {
  return api.get<HistorialTaquilla>(`${base}/historial?desde=${desde}&hasta=${hasta}`);
}

/** Todo lo que entró y salió de la caja de esta taquilla, con buscador (cliente, referencia, descripción). */
export function getMovimientosCajaTaquilla(f: { pagina: number; porPagina: number; moneda?: string; tipo?: string; buscar?: string }) {
  const q = new URLSearchParams({ pagina: String(f.pagina), porPagina: String(f.porPagina) });
  if (f.moneda) q.set("moneda", f.moneda);
  if (f.tipo) q.set("tipo", f.tipo);
  if (f.buscar?.trim()) q.set("buscar", f.buscar.trim());
  return api.get<LibroDeCaja>(`${base}/movimientos-caja?${q.toString()}`);
}

/** Confirmar desde la taquilla una transferencia en proceso (Western, Zelle): queda en el historial de esta taquilla. */
export function confirmarSolicitudTaquilla(id: number) {
  return api.post<Taquilla>(`${base}/solicitudes/${id}/confirmar`);
}

export function getTaquilla() {
  return api.get<Taquilla>(base);
}

/** Abre la caja: con cuánto efectivo arranca en cada moneda. */
/** desdeCajaFuerte: el efectivo con que arranca sale de la Caja Fuerte. */
export function abrirCajaTaquilla(montos: MontosPorMoneda, desdeCajaFuerte: boolean) {
  return api.post<Taquilla>(`${base}/sesion/abrir`, { montos, desdeCajaFuerte });
}

/** Traer efectivo de la Caja Fuerte a la taquilla, o enviárselo. */
export function moverConCajaFuerte(monedaCodigo: CodigoTaquilla, monto: string, sentido: "TRAER" | "ENVIAR", referencia: string) {
  return api.post<Taquilla>(`${base}/caja-fuerte`, { monedaCodigo, monto, sentido, referencia });
}

/** Cierra y cuadra: lo que se contó en cada moneda. */
export function cerrarCajaTaquilla(contado: MontosPorMoneda) {
  return api.post<Taquilla>(`${base}/sesion/cerrar`, { contado });
}

/** monto con signo: + suma a la caja, - descuenta. */
/** Un cliente para pagar una deuda o recibir un préstamo (Cuentas por Cobrar), con lo que debe si tiene cuenta. */
export interface Deudor {
  tercero_id: number;
  nombre: string;
  telefono: string | null;
  identificacion: string | null;
  cuenta_id: number | null;
  moneda_codigo: string | null;
  saldo_actual: string | null;
}
export function buscarDeudores(texto: string) {
  return api.get<Deudor[]>(`${base}/deudores?buscar=${encodeURIComponent(texto)}`);
}
/** Pagó su deuda (entra a la caja) o se le prestó (sale de la caja): va a su cuenta por cobrar. */
export function movimientoDeudaTaquilla(datos: { terceroId: number; monedaCodigo: CodigoTaquilla; monto: string; tipo: "PAGO" | "PRESTAMO"; nota?: string }) {
  return api.post<{ saldoNuevo: string; cuentaId: number; taquilla: Taquilla }>(`${base}/deudas`, datos);
}

export function moverCajaTaquilla(monedaCodigo: CodigoTaquilla, monto: string, referencia: string) {
  return api.post<Taquilla>(`${base}/caja`, { monedaCodigo, monto, referencia });
}

/** Solicitudes ya pagadas que coinciden con lo buscado, en cualquiera de las dos taquillas y de cualquier día. */
export function buscarSolicitudesPagadas(texto: string) {
  return api.get<SolicitudTaquilla[]>(`${base}/solicitudes/pagadas?q=${encodeURIComponent(texto)}`);
}

export function pagarSolicitud(id: number, medio: MedioTaquilla = "EFECTIVO", retira: QuienRetira | null = null) {
  return api.post<Taquilla>(`${base}/solicitudes/${id}/pagar`, { medio, ...(retira ? { retira } : {}) });
}

export interface NuevaOperacionTaquilla {
  tipo: "INGRESO" | "EGRESO";
  cantidad: string;
  monedaOperacion: string;
  tasa?: string;
  dividir?: boolean;
  comisionPct?: string;
  monedaResultado: string;
  cajaLado: "MONTO" | "RESULTADO" | "AMBOS";
  resultado?: string; // ya calculado, cuando no es una sola tasa (dólares por billete)
  medio?: MedioTaquilla;
  descripcion?: string;
  clienteNombre?: string;
  clienteTelefono?: string;
  clienteCedula?: string;
  confirmada?: boolean;
}

/**
 * operacionId: la que se acaba de crear, para guardarle la imagen del comprobante.
 * Si el servidor avisa que ya hay uno igual de hace unos minutos, no se guarda hasta que la persona escriba OTRO:
 * casi siempre es el mismo, registrado otra vez porque la pantalla no recibió la respuesta.
 */
export async function crearOperacionTaquilla(datos: NuevaOperacionTaquilla) {
  const url = `${base}/operaciones`;
  try {
    return await api.post<Taquilla & { operacionId: number }>(url, datos);
  } catch (e) {
    if (!(e instanceof ApiError) || e.codigo !== "POSIBLE_DOBLE") throw e;
    const respuesta = window.prompt(
      `⚠️ ${e.message}\n\nSi es el mismo, NO lo registres otra vez (cancelá).\n\nSi de verdad es OTRO movimiento distinto, escribí OTRO y aceptá:`
    );
    if (!/^OTR[OA]$/.test((respuesta ?? "").trim().toUpperCase())) throw new ApiError(409, `No se registró: ${e.message}`, [], "DOBLE_CANCELADO");
    return api.post<Taquilla & { operacionId: number }>(url, { ...datos, confirmarDoble: true });
  }
}

export function confirmarOperacionTaquilla(id: number) {
  return api.post<Taquilla>(`${base}/operaciones/${id}/confirmar`);
}

export function anularOperacionTaquilla(id: number) {
  return api.post<Taquilla>(`${base}/operaciones/${id}/anular`);
}

/** Guarda la imagen del comprobante con el ingreso o egreso ya creado. */
export function subirComprobanteOperacion(id: number, imagen: File) {
  const formData = new FormData();
  formData.append("imagen", imagen);
  return api.postForm<Taquilla>(`${base}/operaciones/${id}/comprobante`, formData);
}

/** Enlace temporal para ver la imagen del comprobante de un ingreso o egreso. */
export async function getUrlComprobanteOperacion(id: number) {
  return (await api.get<{ url: string }>(`${base}/operaciones/${id}/comprobante`)).url;
}
