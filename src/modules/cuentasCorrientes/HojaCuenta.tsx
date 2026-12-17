import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRightLeft, Calculator, Camera, CheckCircle2, Image as IconoImagen, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Download, FileText, Landmark, Loader2, Lock, MessageCircle, Pencil, Plus, RotateCcw, Search, Send, Share2, Undo2, X } from "lucide-react";
import {
  anularMovimientoCC,
  confirmarMovimientoCC,
  avisarClienteCuenta,
  buscarCapturasParecidas,
  buscarOperacionIgual,
  codigosDeReferencia,
  eliminarCuentaCorriente,
  type CaptureParecido,
  cerrarDiaCuenta,
  configurarCobroCuenta,
  crearCuentaCorriente,
  descargarExcelEstadoCuenta,
  getCanales,
  getCuentasCorrientes,
  cambiarMonedaCuenta,
  getConfirmacionesSinPagar,
  type ConfirmacionSinPagar,
  unirCuentasCorrientes,
  getEstadoCuenta,
  getMovimientosCuentaCorriente,
  getTextosUsados,
  getTasasRecientes,
  getUrlComprobante,
  getUrlComprobanteTransferencia,
  subirComprobanteTransferencia,
  type TransferenciaFila,
  subirComprobanteMovimiento,
  guardarTasaHabitual,
  type TasasRecientes,
  registrarMovimientoCC,
  reactivarMovimientoCC,
  pagarConfirmacionOtroMetodo,
  pagarParteConfirmacion,
  type CuentaCorrienteResumen,
  type EstadoCuenta,
  type FilaEstadoCuenta,
} from "../../api/cuentasCorrientes.api";
import { getCajas, type Caja } from "../../api/cajas.api";
import { EditarClienteModal } from "./EditarClienteModal";
import { ContratoClienteModal } from "./contrato/ContratoClienteModal";
import { CedulaFaltanteModal, debePreguntarCedula } from "./CedulaFaltanteModal";
import { EditarMovimientoModal } from "./EditarMovimientoModal";
import { MoverMovimientoModal } from "./MoverMovimientoModal";
import { EnviarAConfirmacionesModal } from "./EnviarAConfirmacionesModal";
import { sugerenciasDeTasa, useTablero } from "../tasas/tablero";
import { METODOS, comisionPara, detectarMetodo, esFacturaBancolombia, formulaDeOperacion, nombreMetodo, referenciaDelMetodo, sigueLaRegla, tasaDeOperacion, tasaDelMetodo, type Metodo } from "./metodoPago";
import { escrita } from "../tasas/tablero";
import { AvisoGuardarTasa, ChipsTasaDelDia, MarcaTablero, decidirTasaUsada, tasaDelTablero as coincideConTablero, type PropuestaTasa } from "../tasas/TasasDelDia";
import { envioPropuesto } from "./comisionesBolivares";
import { PAGO_POR_TAQUILLA, PagoConfirmacion, avisoDePagada, avisoDePagoParcial, montoParte, type PagoElegido } from "./PagoConfirmacion";
import { VariasTransferencias, calcularResumen, progresoMeta, textoProgreso, transferenciaVacia, type DestinoVarias, type FormulaGeneral, type Transferencia } from "./VariasTransferencias";
import { PagarTodoConfirmacionModal } from "./PagarTodoConfirmacionModal";
import { LineaRapida } from "./LineaRapida";
import { RepartoMonedas, calcularParte, dineroEn, partesIniciales, type ParteReparto } from "./RepartoMonedas";
import { compartirImagen, copiarImagen, descargarBlob, generarImagenReporte, monedaDeLaTasa } from "./imagenReporte";
import { getMonedas, type Moneda } from "../../api/monedas.api";
import { Modal } from "../../components/common/Modal";
import { CuentaDesconocidaModal, esCuentaVenezolana, type CuentasDelCapture } from "./CuentaDesconocidaModal";
import { ApiError } from "../../api/client";
import { useAuth } from "../../auth/useAuth";
import { datosBolivares, datosPesos, datosUsdt, datosZelle, mensajeBolivares, mensajePesos, mensajeUsdt, mensajeZelle } from "./mensajeBolivares";
import { dividirDecimales, factorDeComision, formatearMonto, leerNumero, multiplicarDecimales, pctDeComision, sumarDecimales } from "../../utils/montos";
import { alAbrirWhatsApp, enlaceWhatsApp } from "../../utils/whatsapp";
import { borrarBorrador, guardarBorrador, leerBorrador } from "../../utils/borradores";
import { leerCapturas, unirImagenes } from "./comprobantesVarios";
import { reconocerBancoEmpresa, type BancoReconocido } from "../../api/cuentasCorrientes.api";
import { motivoDeLectura, motivosDeMonto, VerificarMontosModal, type MontoAVerificar, type Verificacion } from "./verificarMontos";
import { useCaptureParecido } from "./CaptureParecido";
import { LINEAS_WA, whatsappApi, type ConexionWa, type LineaWa } from "../../api/whatsapp.api";
import { abrirChatEnBurbuja } from "../../components/whatsapp/BurbujaWhatsapp";
import { EnviarReportePorVinculado } from "../../components/whatsapp/EnviarReportePorVinculado";
import { CobroModal } from "./CobroModal";
import { imagenesDelArrastre, puedeSerImagen } from "./soltarImagen";

// lo ya escrito en cada módulo (referencias y descripciones): se pide una vez y se comparte entre las hojas
const textosDelModulo = new Map<string, { referencias: string[]; descripciones: string[] }>();
const REFERENCIAS_COMUNES = ["Venta de Zelle", "Venta de bss", "Venta de USDT", "Deteriorado", "Comisión", "Abono Zelle", "Abono dólares", "Abono efectivo", "Abono transferencia"];

// Referencias que no se sugieren, aunque exista el banco o se hayan usado antes
const REFERENCIAS_OCULTAS = /^(venta de (bancolombia|proveedor(es)?|western union)|abono nequi)$/i;

// Un abono resta solo. El abono por transferencia no: a veces suma y a veces resta, se elige a mano
const restaPorReferencia = (referencia: string) => /^\s*(abono|pago|recibe)/i.test(referencia) && !/transferencia/i.test(referencia);

const CLAVE_ULTIMA_COMISION = "cc-ultima-comision-pct";
const CLAVE_ULTIMA_CAJA = "cc-ultima-caja";

// La referencia lleva quién envió la transferencia: "Venta de Zelle · Juan Pérez"
const SEPARADOR_PERSONA = " · ";
/** Para comparar textos sin que importen mayúsculas, acentos ni espacios de más. */
const textoLlano = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Teléfono como lo pide wa.me: solo dígitos y con código de país (celular colombiano o venezolano sin él -> se le agrega). */
function telefonoWhatsApp(telefono: string | null) {
  const d = (telefono ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (d.length < 8) return null;
  if (d.length === 10 && d.startsWith("3")) return `57${d}`;
  if (d.length === 11 && d.startsWith("04")) return `58${d.slice(1)}`;
  return d;
}

/** La tasa de una comisión viene como fracción ("0.03"): se muestra "3%". */
/** "Editado por david el 28/10 · antes: 608.966 × 1 = $608.966": quién, cuándo y cómo estaba (auditoría). */
function textoEditado(m: FilaEstadoCuenta) {
  const quien = `Editado por ${m.editado_por_nombre ?? "un administrador"} el ${fechaCorta(m.editado_en!)}${m.ediciones && m.ediciones > 1 ? ` (${m.ediciones} veces)` : ""}`;
  const o = m.editado_original;
  if (!o) return quien;
  const neg = o.monto.startsWith("-");
  const tasa = o.tasa ? ` × ${o.tasa_es_porcentaje ? `${formatearMonto(multiplicarDecimales(o.tasa, "100", 6))}%` : formatearMonto(o.tasa)}` : "";
  const cantidad = o.cantidad_base ? `${formatearMonto(o.cantidad_base.replace(/^-/, ""))}${tasa} = ` : "";
  return `${quien}\nAntes: ${o.descripcion ?? ""} · ${cantidad}${neg ? "- " : ""}${formatearMonto(o.monto.replace(/^-/, ""))}`;
}

function tasaTexto(tasa: string, esPorcentaje: boolean, descontada = false, incluida = false) {
  // comisión descontada: se guarda el factor (0.96) y se muestra -4%; si el % ya venía sumado en lo enviado, +6%
  // (0%: familiar o amigo al que no se le cobra comisión)
  if (descontada) {
    const pct = pctDeComision(tasa, incluida);
    return /[1-9]/.test(pct) ? `${incluida ? "+" : "-"}${formatearMonto(pct)}%` : "sin comisión";
  }
  return esPorcentaje ? `${formatearMonto(multiplicarDecimales(tasa, "100", 6))}%` : formatearMonto(tasa);
}

/** AAAA-MM-DD de hoy en la zona del negocio. */
function hoyBogota(desplazarDias = 0) {
  const d = new Date(Date.now() + desplazarDias * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(d);
}

/** El día anterior o siguiente a un AAAA-MM-DD. */
function moverDia(dia: string, cuanto: number) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + cuanto);
  return d.toISOString().slice(0, 10);
}

/** AAAA-MM-DD -> DD/MM/AAAA, sin pasar por husos horarios. */
function fechaDelDia(dia: string) {
  const [a, m, d] = dia.split("-");
  return `${d}/${m}/${a}`;
}

/** Referencia para un movimiento que se cargó sin ella: SR (sin referencia) + fecha + 4 números. SR2612084821 */
function generarReferencia() {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date()).replace(/-/g, "").slice(2);
  return `SR${hoy}${String(Math.floor(Math.random() * 10000)).padStart(4, "0")}`;
}

/** De qué moneda habla la referencia: "Venta de Bs" → VES, "Compra Zelle" → USD, "Abono Nequi" → COP. null si no dice. */
function monedaDeReferencia(texto: string): string | null {
  const t = texto.toLowerCase();
  if (/usdt|binance|tether/.test(t)) return "USDT";
  if (/bol[ií]var|\bbs\.?(\s|$)|\bves\b/.test(t)) return "VES";
  if (/zelle|d[oó]lar|\busd\b|paypal/.test(t)) return "USD";
  if (/euro|\beur\b/.test(t)) return "EUR";
  if (/peso|\bcop\b|nequi|bancolombia|daviplata|consignaci/.test(t)) return "COP";
  return null;
}
// Botones rápidos de "Moneda de este movimiento": eligen la moneda y escriben la referencia de una vez
const ATAJOS_MONEDA: { codigo: string; texto: string; referencia: (venta: boolean) => string; descripcion?: string }[] = [
  { codigo: "VES", texto: "Bolívares", referencia: (v) => `${v ? "Venta" : "Compra"} de Bs` },
  { codigo: "USD", texto: "Zelle", referencia: (v) => `${v ? "Venta" : "Compra"} Zelle`, descripcion: "Zelle" },
  { codigo: "USDT", texto: "USDT", referencia: (v) => `${v ? "Venta" : "Compra"} de USDT` },
  { codigo: "USD", texto: "Dólares", referencia: (v) => `${v ? "Venta" : "Compra"} de dólares` },
  { codigo: "COP", texto: "Pesos", referencia: (v) => `${v ? "Venta" : "Compra"} de pesos` },
];
const NOMBRE_MONEDA: Record<string, string> = { VES: "bolívares", USD: "dólares", USDT: "USDT", EUR: "euros", COP: "pesos" };
// la referencia que pone el botón Abono: "Abono" o "Abono en dólares" (se cambia sola al elegir otra moneda)
const REFERENCIA_ABONO = /^abono( en [a-záéíóú]+)?$/i;

function fechaCorta(fecha: string) {
  return new Date(fecha).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", year: "2-digit" });
}

function Monto({ valor, simbolo = "$" }: { valor: string; simbolo?: string }) {
  const negativo = valor.startsWith("-");
  return <span className={negativo ? "cc-neg" : ""}>{negativo ? `- ${simbolo}${formatearMonto(valor.slice(1))}` : `${simbolo}${formatearMonto(valor)}`}</span>;
}

// Confirmaciones: las operaciones que se hacen, iguales para todos los clientes (no lo último que se le escribió a cada uno)
const REFERENCIA_FACTURA = "Pago de factura";
export const OPERACIONES_CONFIRMACIONES = ["Compra", "Venta"].flatMap((sentido) => ["pesos", "bolívares", "dólares", "USDT", "euros"].map((moneda) => `${sentido} de ${moneda}`));
// Confirmaciones: al elegir otro medio, la moneda en que se entrega solo cambia sola por Western Union (se paga en pesos).
// Por los demás queda la de la cuenta del cliente: el que trabaja en bolívares y manda por Bancolombia quiere bolívares,
// y por USDT o Zelle, con una tasa de miles el total son pesos (quedaría anotado como 310.000 USDT). Se elige a mano.
const ENTREGA_DEL_MEDIO: Record<string, string> = { WESTERN_UNION: "COP" };
const MONEDA_DEL_MEDIO: Record<string, string> = { BOLIVARES: "VES", BANCOLOMBIA: "COP", NEQUI: "COP", USDT: "USDT", WESTERN_UNION: "USD", ZELLE: "USD" };
/** "WESTERN_UNION" -> "Western Union". */
const nombreDeMedio = (nombre: string) =>
  nombre === "SIN_BANCO"
    ? ""
    : nombre
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/(^|\s)\S/g, (l) => l.toUpperCase());

/**
 * La hoja de una cuenta, igual que el Excel: FECHA · REFERENCIA · CANTIDAD · TASA · MONTO · TOTAL,
 * con el saldo pendiente arriba y una fila para cargar el siguiente movimiento.
 */
export function HojaCuenta({
  cuenta,
  onActualizar,
  onVolver,
  medio = null,
  medios = [],
  onElegirMedio,
  onAbrirCuenta,
  irA = null,
  abrirCon = null,
  resumenCliente = null,
  capturas = null,
}: {
  cuenta: CuentaCorrienteResumen;
  // Confirmaciones: capturas pegadas en el formulario de cliente nuevo antes de reconocer que el cliente ya existía
  capturas?: File[] | null;
  // Confirmaciones: los movimientos del cliente en todas sus cuentas, debajo de la cabeza de la hoja
  resumenCliente?: ReactNode;
  // desde el buscador: ir al día de este movimiento y resaltarlo (clave cambia en cada búsqueda para volver a ir)
  irA?: { id: number; fecha: string; clave: number } | null;
  // recién creado desde Confirmaciones: el formulario abre con varias transferencias o pago repartido marcado
  abrirCon?: "varias" | "repartido" | null;
  onActualizar: () => void;
  onVolver: () => void;
  // Confirmaciones: el medio elegido arriba para el próximo movimiento. El cliente se registra una sola vez y cada
  // movimiento lleva su medio (hoy por Nequi, mañana por Bancolombia). Sin elegir, va el medio con que se registró.
  medio?: { id: number; nombre: string } | null;
  // Confirmaciones: los medios disponibles y cómo elegir uno ("" = el medio con que se registró el cliente). Van también
  // dentro del formulario del movimiento, porque en el teléfono los botones de arriba no se ven con la hoja abierta.
  medios?: { id: number; nombre: string }[];
  onElegirMedio?: (id: number | "") => void;
  // Confirmaciones: el movimiento se entregó en otra moneda y quedó en la cuenta del cliente en esa moneda: se abre esa
  onAbrirCuenta?: (cuentaId: number) => void;
}) {
  const { usuario } = useAuth();
  const puedeAnular = usuario?.rol === "ADMIN" || usuario?.rol === "ASESOR";
  // Corregir un movimiento mal cargado: solo el administrador, en Cuentas Corrientes y Cuentas por Cobrar
  const puedeEditarMovimientos = usuario?.rol === "ADMIN" && cuenta.modulo !== "CAJA";
  const [movimientoEditado, setMovimientoEditado] = useState<FilaEstadoCuenta | null>(null);
  const [movimientoMovido, setMovimientoMovido] = useState<FilaEstadoCuenta | null>(null); // el que se pasa a otro cliente
  // Cuentas Corrientes y por Cobrar: el cliente se lleva en una sola cuenta. Si tiene otra en este módulo (otra moneda u
  // otro medio), se avisa y se pueden unir.
  const [otrasCuentas, setOtrasCuentas] = useState<CuentaCorrienteResumen[]>([]);
  const [uniendo, setUniendo] = useState<CuentaCorrienteResumen | null>(null);
  const [unirOcupado, setUnirOcupado] = useState(false);
  useEffect(() => {
    if (cuenta.modulo === "CAJA") return setOtrasCuentas([]);
    let vigente = true;
    getCuentasCorrientes({ terceroId: cuenta.tercero_id, soloCliente: true })
      .then((l) => vigente && setOtrasCuentas(l.filter((c) => c.id !== cuenta.id && c.modulo === cuenta.modulo && c.activo !== false)))
      .catch(() => vigente && setOtrasCuentas([]));
    return () => {
      vigente = false;
    };
  }, [cuenta.id, cuenta.tercero_id, cuenta.modulo, cuenta.saldo_actual]);
  async function unirEn(origen: CuentaCorrienteResumen, destino: CuentaCorrienteResumen) {
    setUnirOcupado(true);
    try {
      await unirCuentasCorrientes(origen.id, destino.id);
      setUniendo(null);
      onActualizar();
      if (destino.id !== cuenta.id) onAbrirCuenta?.(destino.id);
      else setOtrasCuentas((l) => l.filter((c) => c.id !== origen.id));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "No se pudieron unir las cuentas.");
      setUniendo(null);
    } finally {
      setUnirOcupado(false);
    }
  }
  // los movimientos armados con varias transferencias que tienen el desglose abierto
  const [desglosados, setDesglosados] = useState<Set<number>>(new Set());
  async function verCapturaTransferencia(t: TransferenciaFila) {
    try {
      setImagenComprobante(await getUrlComprobanteTransferencia(t.id));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  // Un movimiento anulado se puede volver a activar (se quita su contrario) y, si hace falta, corregirlo ahí mismo
  async function reactivar(m: FilaEstadoCuenta, paraEditar: boolean) {
    const nombre = m.descripcion ?? m.tipo;
    const pregunta = paraEditar
      ? `"${nombre}" está anulado. Para editarlo hay que volver a activarlo: se quita el movimiento contrario y vuelve a contar en el saldo.\n\n¿Reactivarlo y editarlo?`
      : `¿Volver a activar "${nombre}"? Se quita el movimiento contrario de la anulación y vuelve a contar en el saldo.`;
    if (!window.confirm(pregunta)) return;
    try {
      await reactivarMovimientoCC(m.id);
      setError(null);
      await cargar();
      onActualizar();
      if (paraEditar) setMovimientoEditado({ ...m, anulado: false });
    } catch (e) {
      setError((e as Error).message);
    }
  }
  // La hoja es diaria: se ve y se cierra un día a la vez
  const [dia, setDia] = useState(hoyBogota());
  // Opcional: ver varios días juntos (ayer y hoy, la semana…). Se elige desde qué día; el de arriba es hasta cuál.
  // null = la hoja de un solo día, como siempre.
  const [desdeElegido, setDesdeElegido] = useState<string | null>(null);
  const desde = desdeElegido && desdeElegido < dia ? desdeElegido : dia;
  // el movimiento que se buscó: se abre su día y se resalta
  const [resaltado, setResaltado] = useState<number | null>(null);
  useEffect(() => {
    if (!irA) return;
    setDesdeElegido(null);
    setDia(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date(irA.fecha)));
    llevado.current = null;
    setResaltado(irA.id);
  }, [irA]);
  // se lleva a la vista una sola vez, cuando la fila ya está (la hoja carga el día después)
  const llevado = useRef<number | null>(null);
  useEffect(() => {
    if (resaltado === null || llevado.current === resaltado) return;
    const fila = document.getElementById(`cc-mov-${resaltado}`);
    if (!fila) return;
    llevado.current = resaltado;
    fila.scrollIntoView({ block: "center", behavior: "smooth" });
  });
  // Cuentas Corrientes: pasar a Confirmaciones lo que se le debe (con el monto con que arranca)
  const [enviandoAConf, setEnviandoAConf] = useState<string | null>(null);
  const enRango = desde !== dia;
  const [cerrando, setCerrando] = useState(false);
  // En el computador el reporte se muestra en pantalla, para copiarlo o descargarlo
  const [reporte, setReporte] = useState<{ blob: Blob; url: string; nombre: string } | null>(null);
  // Abono recién cargado (o elegido en la tabla): se le puede confirmar al cliente por WhatsApp
  const [abonoParaAvisar, setAbonoParaAvisar] = useState<{ monto: string; descripcion: string; sentido?: "recibe" | "retiro" | "proceso" | "confirmada"; enviado?: string; comision?: string; texto?: string; id?: number; ids?: number[]; porRetirar?: string } | null>(null);
  const [estadoAviso, setEstadoAviso] = useState<"" | "enviando" | "enviado">("");
  const [copiado, setCopiado] = useState(false);

  // Teléfono: menú de compartir. Computador: la imagen a la vista con copiar y descargar.
  async function entregarReporte(blob: Blob, nombre: string) {
    if (await compartirImagen(blob, nombre)) return;
    setCopiado(false);
    setReporte({ blob, url: URL.createObjectURL(blob), nombre });
  }

  function cerrarReporte() {
    if (reporte) URL.revokeObjectURL(reporte.url);
    setReporte(null);
  }
  const [estado, setEstado] = useState<EstadoCuenta | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [descargando, setDescargando] = useState(false);
  const [configurandoCobro, setConfigurandoCobro] = useState(false);
  const [editandoCliente, setEditandoCliente] = useState(false);
  // contrato de comisión y finiquito del cliente, en Word
  const [haciendoContrato, setHaciendoContrato] = useState(false);
  // "Venta de <banco>" para cada banco o canal: ZELLE -> "Venta de Zelle"
  const [ventasPorBanco, setVentasPorBanco] = useState<string[]>([]);

  useEffect(() => {
    getCanales()
      .then((canales) =>
        setVentasPorBanco(
          canales
            .filter((c) => c.nombre !== "SIN_BANCO")
            .map((c) => `Venta de ${c.nombre.replace(/_/g, " ").toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase())}`)
        )
      )
      .catch(() => setVentasPorBanco([]));
  }, []);

  const cargar = useCallback(async () => {
    try {
      setEstado(await getEstadoCuenta(cuenta.id, { desde, hasta: dia }));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  }, [cuenta.id, dia, desde]);

  useEffect(() => {
    setCargando(true);
    void cargar();
  }, [cargar]);

  // Los días en que el cliente tiene movimientos: para ir a su última contabilidad y saltar de un día con movimientos
  // al siguiente sin pasar por los vacíos. Se vuelven a pedir cuando cambia la hoja (se agregó o anuló algo).
  const [diasConMovimientos, setDiasConMovimientos] = useState<string[]>([]);
  const huellaHoja = `${estado?.saldoFinal ?? ""}|${estado?.movimientos.length ?? 0}|${cuenta.ultimo_movimiento ?? ""}`;
  useEffect(() => {
    let vigente = true;
    getMovimientosCuentaCorriente(cuenta.id)
      .then((l) => {
        if (!vigente) return;
        const dias = new Set(l.map((m) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date(m.fecha))));
        setDiasConMovimientos([...dias].sort());
      })
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [cuenta.id, huellaHoja]);
  const ultimoDia = diasConMovimientos[diasConMovimientos.length - 1] ?? null;
  // Al entrar a la contabilidad del cliente se abre en su último día con movimientos (como el botón), una sola vez.
  // No si se llegó a un movimiento desde el buscador, ni en Confirmaciones (ahí se trabaja el día de hoy).
  const fueAlUltimo = useRef(false);
  useEffect(() => {
    if (fueAlUltimo.current || !ultimoDia) return;
    fueAlUltimo.current = true;
    if (cuenta.modulo === "CAJA" || irA || dia !== hoyBogota()) return;
    if (ultimoDia !== dia) setDia(ultimoDia);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ultimoDia]);
  const diaAnteriorConMov = [...diasConMovimientos].reverse().find((d) => d < dia) ?? null;
  const diaSiguienteConMov = diasConMovimientos.find((d) => d > dia) ?? null;

  // Western ya verificó: el movimiento pasa a confirmado y queda listo el mensaje para el cliente
  async function confirmar(m: FilaEstadoCuenta) {
    try {
      await confirmarMovimientoCC(m.id);
      await cargar();
      setEstadoAviso("");
      setAbonoParaAvisar({ ...avisoDeMovimiento(m), sentido: "confirmada" });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  // La imagen del comprobante guardada con el movimiento
  const [imagenComprobante, setImagenComprobante] = useState<string | null>(null);
  async function verComprobante(movimientoId: number) {
    try {
      setImagenComprobante(await getUrlComprobante(movimientoId));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function anular(id: number, referencia: string) {
    if (!window.confirm(`¿Anular "${referencia}"? Se registra el movimiento contrario y el total vuelve a como estaba.`)) return;
    try {
      await anularMovimientoCC(id);
      await cargar();
      onActualizar();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  // Eliminar: la cuenta deja de aparecer en las listas. Los movimientos no se borran.
  async function eliminar() {
    const conSaldo = /[1-9]/.test(saldoActual);
    const pregunta = `¿Eliminar la cuenta de ${cuenta.tercero_nombre}?${conSaldo ? " Ojo: todavía tiene saldo pendiente." : ""} Deja de aparecer en las listas.`;
    if (!window.confirm(pregunta)) return;
    try {
      await eliminarCuentaCorriente(cuenta.id);
      onActualizar();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  // Imagen con solo los movimientos del período (sin nombre ni nada del sistema), para compartirla
  async function compartir() {
    if (!estado) return;
    try {
      // con varios días a la vista, el reporte es de ese rango
      if (enRango) await entregarReporte(await generarImagenReporte(estado, simbolo, `Movimientos del ${fechaDelDia(desde)} al ${fechaDelDia(dia)}`, "Abonado en el período"), `movimientos-${desde}-a-${dia}.png`);
      else await entregarReporte(await generarImagenReporte(estado, simbolo, `Movimientos del día ${fechaDelDia(dia)}`), `movimientos-${dia}.png`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  // Reporte por rango de fechas: los mismos movimientos, de un día a otro (imagen o Excel)
  const [rango, setRango] = useState<{ desde: string; hasta: string } | null>(null);
  const [generandoRango, setGenerandoRango] = useState(false);
  const rangoValido = !!rango && !!rango.desde && !!rango.hasta && rango.desde <= rango.hasta;
  async function reporteDelRango(formato: "imagen" | "excel") {
    if (!rango || !rangoValido) return;
    setGenerandoRango(true);
    try {
      const nombre = `${rango.desde}-a-${rango.hasta}`;
      if (formato === "excel") {
        await descargarExcelEstadoCuenta(cuenta.id, rango, `Cuenta ${cuenta.tercero_nombre} ${nombre}.xlsx`);
      } else {
        const delRango = await getEstadoCuenta(cuenta.id, rango);
        const titulo = rango.desde === rango.hasta ? `Movimientos del día ${fechaDelDia(rango.desde)}` : `Movimientos del ${fechaDelDia(rango.desde)} al ${fechaDelDia(rango.hasta)}`;
        await entregarReporte(await generarImagenReporte(delRango, simbolo, titulo, rango.desde === rango.hasta ? undefined : "Abonado en el período"), `movimientos-${nombre}.png`);
      }
      setRango(null);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGenerandoRango(false);
    }
  }

  // En un día puede haber varios cierres. El reporte de un cierre lleva solo los movimientos cargados después del
  // cierre anterior y hasta ese cierre, y termina en el saldo con el que se cerró. Por defecto, el último.
  async function compartirCierre(de: EstadoCuenta, cual?: number) {
    const cierres = de.cierres ?? [];
    const i = cual ?? cierres.length - 1;
    const cierre = cierres[i];
    // sin la lista de cierres (servidor todavía sin actualizar): el reporte del día completo, como antes
    if (!cierre) return entregarReporte(await generarImagenReporte(de, simbolo, `Cierre del día ${fechaDelDia(dia)}`), `cierre-${dia}.png`);
    const desde = i > 0 ? new Date(cierres[i - 1]!.created_at).getTime() : -Infinity;
    const hasta = new Date(cierre.created_at).getTime();
    const delCierre = de.movimientos.filter((m) => {
      const cargado = new Date(m.created_at).getTime();
      return cargado > desde && cargado <= hasta;
    });
    const hora = new Date(cierre.created_at).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" });
    // con un solo cierre en el día es "el cierre del día"; con varios, se numeran
    const titulo = cierres.length > 1 ? `Cierre ${i + 1} del día ${fechaDelDia(dia)} · ${hora}` : `Cierre del día ${fechaDelDia(dia)}`;
    const tramo: EstadoCuenta = { ...de, movimientos: delCierre, saldoFinal: cierre.saldo_final };
    await entregarReporte(await generarImagenReporte(tramo, simbolo, titulo, cierres.length > 1 ? "Abonado en este cierre" : undefined), `cierre-${dia}${cierres.length > 1 ? `-${i + 1}` : ""}.png`);
  }
  const cierresDelDia = estado?.cierres ?? [];

  // Calculadora de ayuda: se marcan movimientos y va sumando lo marcado; con una meta escrita dice cuánto se lleva y
  // cuánto falta. Es solo una cuenta aparte para quien trabaja: no guarda nada ni toca saldos, cierres o reportes.
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [meta, setMeta] = useState("");
  const [metaEn, setMetaEn] = useState<"cantidad" | "monto" | null>(null); // null: se elige sola
  // Lo marcado y la meta quedan guardados en este navegador, por cliente y por día: al volver a entrar sigue la cuenta
  // por donde iba. (Se guarda recién cuando ya se leyó lo de ese cliente y día, para no pisarlo con lo del anterior.)
  const claveCalculadora = `cc-calculadora-${cuenta.id}-${dia}`;
  const [calculadoraLeida, setCalculadoraLeida] = useState("");
  useEffect(() => {
    let guardado: { ids?: unknown; meta?: unknown; metaEn?: unknown } = {};
    try {
      guardado = JSON.parse(localStorage.getItem(claveCalculadora) ?? "{}") ?? {};
    } catch {
      // sin almacenamiento o dato roto: se empieza de cero
    }
    setMarcados(new Set(Array.isArray(guardado.ids) ? guardado.ids.filter((x): x is number => typeof x === "number") : []));
    setMeta(typeof guardado.meta === "string" ? guardado.meta : "");
    setMetaEn(guardado.metaEn === "cantidad" || guardado.metaEn === "monto" ? guardado.metaEn : null);
    setCalculadoraLeida(claveCalculadora);
  }, [claveCalculadora]);
  useEffect(() => {
    if (calculadoraLeida !== claveCalculadora) return;
    try {
      if (marcados.size === 0 && !meta.trim()) localStorage.removeItem(claveCalculadora);
      else localStorage.setItem(claveCalculadora, JSON.stringify({ ids: [...marcados], meta, metaEn }));
    } catch {
      // no es grave: solo no se recuerda
    }
  }, [marcados, meta, metaEn, calculadoraLeida, claveCalculadora]);
  const marcables = (estado?.movimientos ?? []).filter((m) => !m.anulado);
  const delaSeleccion = marcables.filter((m) => marcados.has(m.id));
  const sumaCantidad = delaSeleccion.reduce((suma, m) => (m.cantidad_base ? sumarDecimales(suma, m.cantidad_base) : suma), "0");
  const sumaMonto = delaSeleccion.reduce((suma, m) => sumarDecimales(suma, m.monto), "0");
  const hayCantidades = delaSeleccion.some((m) => !!m.cantidad_base);
  const comparaEn = metaEn ?? (hayCantidades ? "cantidad" : "monto");
  // lo que se lleva cuenta por su tamaño: si lo marcado son salidas (-2.268) también va completando la meta
  const llevo = (comparaEn === "cantidad" ? sumaCantidad : sumaMonto).replace(/^-/, "");
  const nMeta = meta.trim() ? (leerNumero(meta)?.replace(/^-/, "") ?? null) : null;
  const falta = nMeta ? sumarDecimales(nMeta, `-${llevo}`) : null;
  // Lo marcado como imagen para el cliente: solo esas operaciones y sus sumas, sin el saldo de la cuenta
  async function mostrarSeleccion() {
    if (!estado) return;
    const dinero = (v: string) => `${v.startsWith("-") ? "- " : ""}${simbolo}${formatearMonto(v.replace(/^-/, ""))}`;
    const conMeta = nMeta && falta !== null;
    const pie = [
      ...(hayCantidades ? [{ etiqueta: "Suma de cantidades", valor: formatearMonto(sumaCantidad) }] : []),
      { etiqueta: "Suma de montos", valor: dinero(sumaMonto) },
      ...(conMeta
        ? [
            { etiqueta: "Lleva", valor: `${comparaEn === "monto" ? dinero(llevo) : formatearMonto(llevo)} de ${comparaEn === "monto" ? dinero(nMeta) : formatearMonto(nMeta)}` },
            ...(/[1-9]/.test(falta) && !falta.startsWith("-") ? [{ etiqueta: "Falta", valor: comparaEn === "monto" ? dinero(falta) : formatearMonto(falta) }] : []),
          ]
        : []),
    ];
    const titulo = `Operaciones seleccionadas · ${enRango ? `${fechaDelDia(desde)} al ${fechaDelDia(dia)}` : fechaDelDia(dia)}`;
    try {
      await entregarReporte(await generarImagenReporte({ ...estado, movimientos: delaSeleccion }, simbolo, titulo, undefined, pie), `seleccion-${dia}.png`);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function marcar(id: number) {
    setMarcados((actual) => {
      const nuevo = new Set(actual);
      if (!nuevo.delete(id)) nuevo.add(id);
      return nuevo;
    });
  }

  // Buscador de la hoja: por nombre, referencia, cuenta o monto, entre los movimientos del día que se está viendo
  const [buscarMov, setBuscarMov] = useState("");
  const movimientosVisibles = useMemo(() => {
    const todos = estado?.movimientos ?? [];
    const q = textoLlano(buscarMov);
    if (!q) return todos;
    const digitos = q.replace(/[^\d]/g, "");
    return todos.filter((m) => {
      if (textoLlano(`${m.descripcion ?? m.tipo} ${m.cuenta_destino ?? ""}`).includes(q)) return true;
      // por monto o cantidad: se comparan solo los dígitos ("813.313" encuentra 813313)
      const numeros = [m.monto, m.cantidad_base ?? ""].map((v) => v.replace(/^-/, "").replace(/\.?0+$/, "").replace(/[^\d]/g, ""));
      return digitos.length >= 2 && numeros.some((v) => v.includes(digitos));
    });
  }, [estado, buscarMov]);

  // Cierre diario: deja anotado el saldo con el que cerró el día y manda el reporte del día como imagen
  async function cerrarDia() {
    setCerrando(true);
    try {
      const cerrado = await cerrarDiaCuenta(cuenta.id, dia);
      setEstado(cerrado);
      setError(null);
      // sale el reporte de ESTE cierre: solo lo que entró desde el cierre anterior (el día completo está en "Compartir reporte")
      await compartirCierre(cerrado);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCerrando(false);
    }
  }

  async function descargar() {
    setDescargando(true);
    try {
      await descargarExcelEstadoCuenta(cuenta.id, { desde, hasta: dia }, `Cuenta ${cuenta.tercero_nombre} ${enRango ? `${desde} a ${dia}` : dia}.xlsx`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDescargando(false);
    }
  }

  const simbolo = cuenta.moneda_codigo === "COP" ? "$" : "";
  const sufijo = cuenta.moneda_codigo === "COP" ? "" : ` ${cuenta.moneda_codigo}`;
  const saldoActual = estado?.cuenta.saldo_actual ?? cuenta.saldo_actual;
  // Si se le cobra en otra moneda: el saldo convertido con la tasa manual de la cuenta
  const actual = estado?.cuenta ?? cuenta;
  const esConfirmaciones = cuenta.modulo === "CAJA";
  // Confirmaciones: si el cliente no tiene cédula, se pregunta al abrirlo (una vez por sesión si se dice "Ahora no")
  const [cedulaCerrada, setCedulaCerrada] = useState(false);
  const faltaCedula = esConfirmaciones && !!estado && !actual.tercero_identificacion?.trim() && !cedulaCerrada && debePreguntarCedula(actual.tercero_id);
  const cobro =
    actual.moneda_cobro_codigo && actual.tasa_cobro
      ? {
          codigo: actual.moneda_cobro_codigo,
          tasa: actual.tasa_cobro,
          equivalente: multiplicarDecimales(saldoActual.replace(/^-/, ""), actual.tasa_cobro, Number(actual.moneda_cobro_decimales ?? 0)),
        }
      : actual.valor_moneda && !esConfirmaciones
        ? // sin moneda de cobro configurada: el valor de su moneda en pesos, a la última tasa usada.
          // En Confirmaciones no se muestra: esa tasa sale de movimientos de otros clientes y confunde.
          { codigo: "COP", tasa: actual.valor_moneda, equivalente: multiplicarDecimales(saldoActual.replace(/^-/, ""), actual.valor_moneda, 0) }
        : null;
  const equivalenteTexto = cobro ? (cobro.codigo === "COP" ? `$${formatearMonto(cobro.equivalente)} COP` : `${formatearMonto(cobro.equivalente)} ${cobro.codigo}`) : "";
  // Igual que el Excel: en negativo es lo que yo le debo.
  // En Confirmaciones el saldo se lee al revés: lo que le compramos al cliente (en positivo) es plata que nosotros le debemos
  const lecturaSaldo = !/[1-9]/.test(saldoActual) ? "Saldo" : saldoActual.startsWith("-") !== esConfirmaciones ? "Yo le debo" : "Me debe";
  // Enlace a WhatsApp (sin API): abre el chat del cliente con el mensaje ya escrito, listo para enviar
  const telefono = telefonoWhatsApp(estado?.cuenta.tercero_telefono ?? cuenta.tercero_telefono);
  const saldoSinSigno = `${simbolo}${formatearMonto(saldoActual.replace(/^-/, ""))}${sufijo}`;
  // Confirmaciones · Pagar todo (como en Cuentas por Cobrar): me debe y pagó, o yo le debo y se le paga
  // Yo le debo: qué confirmaciones no se le han pagado y de qué día es cada una (para leer de dónde sale el saldo)
  const [sinPagar, setSinPagar] = useState<ConfirmacionSinPagar[]>([]);
  useEffect(() => {
    if (!esConfirmaciones || lecturaSaldo !== "Yo le debo") return setSinPagar([]);
    let vigente = true;
    getConfirmacionesSinPagar(cuenta.id)
      .then((l) => vigente && setSinPagar(l))
      .catch(() => vigente && setSinPagar([]));
    return () => {
      vigente = false;
    };
  }, [cuenta.id, esConfirmaciones, lecturaSaldo, saldoActual]);
  const diaDe = (fecha: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date(fecha));
  const deAntes = sinPagar.filter((p) => diaDe(p.fecha) < hoyBogota());
  const [pagandoTodo, setPagandoTodo] = useState(false);
  const saldoParaCliente =
    lecturaSaldo === "Yo le debo" ? `Saldo a su favor: ${saldoSinSigno}` : lecturaSaldo === "Me debe" ? `Saldo por pagar: ${saldoSinSigno}` : "Sin saldo pendiente";

  // Todos los avisos al cliente llevan el mismo formato: la frase, y debajo la referencia, el monto y el estado.
  type Aviso = NonNullable<typeof abonoParaAvisar>;
  // La referencia va anotada en el movimiento después del " · ": el MTCN, o el código que se cargó. Solo eso, sin "Compra Zelle".
  function refDeDescripcion(descripcion: string) {
    const mtcn = /MTCN\s*(\d+)/i.exec(descripcion)?.[1];
    const anotado = (descripcion.split(SEPARADOR_PERSONA)[1] ?? "").replace(/ \([\d.,]+ [A-Z]{3,5} a [\d.,]+\)$/, "");
    return `Ref: ${mtcn ? `MTCN ${mtcn}` : (codigosDeReferencia(anotado).join(" / ") || "—")}`;
  }
  // la tasa de una operación en pesos como se le muestra al cliente: 3.900, ÷ 3.900 o -4% (comisión)
  function textoTasaPesos(d: { tasa: string | null; dividio: boolean; porcentaje: boolean }, mov?: FilaEstadoCuenta) {
    if (!d.tasa) return null;
    if (d.dividio) return `÷ ${formatearMonto(d.tasa)}`;
    return d.porcentaje ? tasaTexto(d.tasa, true, !!mov?.comision_descontada, !!mov?.comision_incluida) : formatearMonto(d.tasa);
  }
  function construirAviso(a: Aviso) {
    // solo lo que se está confirmando: lo viejo que tenga pendiente no va en el mensaje
    return armarAviso(a);
  }
  function armarAviso(a: Aviso) {
    if (a.texto) return a.texto; // el mensaje ya armado (varias operaciones juntas)
    const monto = `${simbolo}${formatearMonto(a.monto)}${sufijo}`;
    const lineaRef = refDeDescripcion(a.descripcion);
    // Debajo de todo, como referencia: el total que mandó el cliente y la comisión con la que queda lo que recibe
    const pie = a.enviado
      ? `\n\nReferencia: envió ${simbolo}${formatearMonto(a.enviado)}${sufijo}${a.comision && /[1-9]/.test(a.comision) ? ` · comisión ${formatearMonto(a.comision)}%` : ""}`
      : "";
    const aviso = (frase: string, ...lineas: string[]) => `Estimado(a), le informamos que ${frase}\n\n${lineas.join("\n")}${pie}`;
    // operación en bolívares: su propio formato (monto en Bs, tasa, lo que recibe y el beneficiario)
    if (esConfirmaciones && (a.sentido === "proceso" || a.sentido === "confirmada" || a.sentido === "retiro")) {
      const mov = a.id != null ? estado?.movimientos.find((x) => x.id === a.id) : undefined;
      const base = mov ?? { descripcion: a.descripcion, cantidad_base: null, tasa: null, tasa_es_porcentaje: false, moneda_base_codigo: null, monto: a.monto };
      // operación en USDT: su propio formato (orden, hora, lo enviado y lo que recibe)
      const usdt = datosUsdt(base, cuenta.moneda_codigo);
      if (usdt)
        return mensajeUsdt({
          nombre: cuenta.tercero_nombre,
          enProceso: a.sentido === "proceso",
          orden: lineaRef.replace(/^Ref:\s*/, ""),
          fechaHora: mov?.created_at ?? new Date().toISOString(),
          destinatario: mov?.cuenta_destino ?? null,
          usdt: usdt.usdt,
          tasa: !usdt.tasa
            ? null
            : usdt.dividio
              ? `÷ ${formatearMonto(usdt.tasa)}`
              : tasaTexto(usdt.tasa, !!mov?.tasa_es_porcentaje, !!mov?.comision_descontada, !!mov?.comision_incluida),
          recibe: cuenta.moneda_codigo === "USDT" ? null : monto,
        });
      // operación por Zelle: su propio formato (confirmación, destinatario, dólares enviados y lo que recibe)
      const zelle = datosZelle(base, cuenta.moneda_codigo);
      if (zelle)
        return mensajeZelle({
          nombre: cuenta.tercero_nombre,
          enProceso: a.sentido === "proceso",
          confirmacion: lineaRef.replace(/^Ref:\s*/, ""),
          fecha: mov?.fecha ?? new Date().toISOString(),
          destinatario: mov?.cuenta_destino ?? null,
          dolares: zelle.dolares,
          tasa: !zelle.tasa
            ? null
            : zelle.dividio
              ? `÷ ${formatearMonto(zelle.tasa)}`
              : tasaTexto(zelle.tasa, !!mov?.tasa_es_porcentaje, !!mov?.comision_descontada, !!mov?.comision_incluida),
          recibe: zelle.tasa || cuenta.moneda_codigo !== "USD" ? monto : null,
        });
      const datos = datosBolivares(base);
      if (datos)
        return mensajeBolivares({
          nombre: cuenta.tercero_nombre,
          enProceso: a.sentido === "proceso",
          referencia: lineaRef,
          fecha: mov?.fecha ?? new Date().toISOString(),
          datos,
          recibe: monto,
          simboloCuenta: cuenta.moneda_codigo === "COP" || cuenta.moneda_codigo === "USD" ? "$" : cuenta.moneda_codigo,
          beneficiario: mov?.cuenta_destino ?? null,
        });
      // llegaron pesos (Nequi, Bancolombia…): "Fondos recibidos y confirmados"
      const pesos = datosPesos(base, cuenta.moneda_codigo);
      if (pesos)
        return mensajePesos({
          enBolivares: cuenta.moneda_codigo === "VES",
          nombre: cuenta.tercero_nombre,
          enProceso: a.sentido === "proceso",
          fecha: mov?.fecha ?? new Date().toISOString(),
          refs: lineaRef.replace(/^Ref:\s*/, ""),
          pesos: pesos.pesos,
          tasa: textoTasaPesos(pesos, mov),
          recibe: pesos.tasa ? monto : null,
          beneficiario: mov?.cuenta_destino ?? null,
        });
    }
    if (a.sentido === "proceso") return aviso("la operación está en proceso de confirmación.", lineaRef, `Monto: ${monto}`, "En breves minutos estará disponible");
    // en Confirmaciones una Compra que no quedó pendiente entra ya confirmada
    if (a.sentido === "confirmada" || a.sentido === "retiro") return aviso("la operación ha sido confirmada.", lineaRef, `Recibe: ${monto}`, "Disponible para recoger");
    // Venta: le vendimos al cliente
    if (a.sentido === "recibe") return aviso("su compra ha sido registrada.", lineaRef, `Monto: ${monto}`, saldoParaCliente);
    // abono en Cuentas Corrientes o Cuentas por Cobrar
    return aviso("hemos recibido su abono.", lineaRef, `Monto: ${monto}`, saldoParaCliente);
  }
  // Qué se le dice al cliente de un movimiento: según su estado de confirmación y, en Confirmaciones, si fue compra o venta
  const avisoDeMovimiento = (m: FilaEstadoCuenta): Aviso => ({
    id: m.id,
    monto: m.monto.replace(/^-/, ""),
    descripcion: m.descripcion ?? m.tipo,
    // operación con comisión descontada: el total enviado y el % (la tasa guardada es lo que queda: 0.9435 -> 5,65%)
    ...(m.comision_descontada && m.cantidad_base && m.tasa
      ? { enviado: m.cantidad_base.replace(/^-/, ""), comision: pctDeComision(m.tasa, m.comision_incluida) }
      : {}),
    ...(m.estado_confirmacion === "EN_PROCESO"
      ? { sentido: "proceso" as const }
      : m.estado_confirmacion === "CONFIRMADA"
        ? { sentido: "confirmada" as const }
        : esConfirmaciones
          ? { sentido: m.monto.startsWith("-") ? ("recibe" as const) : ("retiro" as const) }
          : {}),
  });
  const mensajeAbono = abonoParaAvisar ? construirAviso(abonoParaAvisar) : "";

  // La última operación con comisión del día: cuánto mandó el cliente en total, como referencia de lo que recibe
  const ultimaConComision = [...(estado?.movimientos ?? [])].reverse().find((m) => !m.anulado && m.comision_descontada && m.cantidad_base && m.tasa);
  const referenciaEnvio = ultimaConComision ? (avisoDeMovimiento(ultimaConComision) as Aviso & { enviado: string; comision: string }) : null;

  // Botón de arriba. En Confirmaciones se envía la última operación hecha (con su referencia), no el saldo global.
  const ultimaOperacion = esConfirmaciones ? [...(estado?.movimientos ?? [])].reverse().find((m) => !m.anulado) : undefined;
  // El cliente puede mandar el dinero en varias transferencias registradas por separado: si hoy hay varias operaciones
  // como la última (mismo estado) que todavía no se le pagaron, van todas en un solo mensaje, con el total.
  const sentidoUltima = ultimaOperacion ? avisoDeMovimiento(ultimaOperacion).sentido : undefined;
  const operacionesJuntas =
    ultimaOperacion && (sentidoUltima === "confirmada" || sentidoUltima === "retiro" || sentidoUltima === "proceso")
      ? (estado?.movimientos ?? []).filter((m) => {
          if (m.anulado || m.pagado_en || m.monto.startsWith("-")) return false;
          const s = avisoDeMovimiento(m).sentido;
          return sentidoUltima === "proceso" ? s === "proceso" : s === "confirmada" || s === "retiro";
        })
      : [];
  function construirAvisoDeVarias(movs: FilaEstadoCuenta[]) {
    const plata = (v: string) => `${simbolo}${formatearMonto(v)}${sufijo}`;
    // todas llegaron en pesos: un solo mensaje "Fondos recibidos" con todas las referencias y el total
    const enPesos = movs.map((m) => datosPesos(m, cuenta.moneda_codigo));
    if (esConfirmaciones && enPesos.every(Boolean)) {
      const datos = enPesos as NonNullable<(typeof enPesos)[number]>[];
      const tasas = [...new Set(datos.map((d, i) => textoTasaPesos(d, movs[i])))];
      const conTasa = datos.some((d) => d.tasa);
      return mensajePesos({
        enBolivares: cuenta.moneda_codigo === "VES",
        nombre: cuenta.tercero_nombre,
        enProceso: sentidoUltima === "proceso",
        fecha: movs[movs.length - 1]!.fecha,
        refs: movs
          .map((m) => refDeDescripcion(m.descripcion ?? m.tipo).replace(/^Ref:\s*/, ""))
          .filter((r) => r !== "—")
          .join(" / "),
        pesos: datos.reduce((suma, d) => sumarDecimales(suma, d.pesos), "0"),
        tasa: tasas.length === 1 ? tasas[0]! : null,
        recibe: conTasa ? plata(movs.reduce((suma, m) => sumarDecimales(suma, m.monto), "0")) : null,
        beneficiario: movs.find((m) => m.cuenta_destino?.trim())?.cuenta_destino ?? null,
      });
    }
    const cuerpo = movs.map((m) => `${refDeDescripcion(m.descripcion ?? m.tipo)} · ${plata(m.monto)}`).join("\n");
    const total = plata(movs.reduce((suma, m) => sumarDecimales(suma, m.monto), "0"));
    return sentidoUltima === "proceso"
      ? `Estimado(a), le informamos que las operaciones están en proceso de confirmación.\n\n${cuerpo}\nMonto total: ${total}\nEn breves minutos estará disponible`
      : `Estimado(a), le informamos que las operaciones han sido confirmadas.\n\n${cuerpo}\nRecibe en total: ${total}\nDisponible para recoger`;
  }
  const variasOperaciones = operacionesJuntas.length > 1;
  // el aviso de varias operaciones juntas (con lo pendiente de antes, sin repetir las que ya van en la lista)
  const avisoDeVarias = (): Aviso | null =>
    variasOperaciones && ultimaOperacion
      ? { ...avisoDeMovimiento(ultimaOperacion), texto: construirAvisoDeVarias(operacionesJuntas), ids: operacionesJuntas.map((m) => m.id) }
      : null;
  const mensajeSaldo = variasOperaciones
    ? construirAviso(avisoDeVarias()!)
    : ultimaOperacion
    ? construirAviso(avisoDeMovimiento(ultimaOperacion))
    : `Estimado(a), le informamos su saldo al ${fechaCorta(new Date().toISOString())}.\n\n${saldoParaCliente}`;

  // Por cuál de los WhatsApp vinculados sale el aviso (Bolívares, Pesos o Dólares). Se recuerda la última usada;
  // la primera vez se propone según la moneda de la cuenta.
  const [lineasWa, setLineasWa] = useState<ConexionWa[]>([]);
  const [lineaAviso, setLineaAviso] = useState<LineaWa>(() => {
    try {
      const guardada = Number(localStorage.getItem("wa-linea-aviso"));
      if (guardada === 1 || guardada === 2 || guardada === 3) return guardada;
    } catch {
      // sin almacenamiento: se propone por la moneda
    }
    return cuenta.moneda_codigo === "VES" ? 1 : cuenta.moneda_codigo === "COP" ? 2 : 3;
  });
  const hayAviso = !!abonoParaAvisar;
  useEffect(() => {
    if (!hayAviso) return;
    whatsappApi
      .lineas()
      .then((l) => {
        setLineasWa(l);
        // si la línea propuesta no está conectada y otra sí, se pasa a esa
        setLineaAviso((actual) => (l.find((x) => x.linea === actual)?.estado === "CONECTADO" ? actual : (l.find((x) => x.estado === "CONECTADO")?.linea ?? actual)));
      })
      .catch(() => setLineasWa([]));
  }, [hayAviso]);
  const lineaElegida = lineasWa.find((l) => l.linea === lineaAviso);
  const lineaConectada = lineaElegida?.estado === "CONECTADO";
  function elegirLineaAviso(l: LineaWa) {
    setLineaAviso(l);
    setEstadoAviso("");
    try {
      localStorage.setItem("wa-linea-aviso", String(l));
    } catch {
      // no es grave: solo no se recuerda
    }
  }

  async function avisarConElSistema() {
    setEstadoAviso("enviando");
    try {
      await avisarClienteCuenta(cuenta.id, mensajeAbono, lineaAviso);
      setEstadoAviso("enviado");
      setError(null);
    } catch (e) {
      setEstadoAviso("");
      setError((e as Error).message);
    }
  }

  const referencias = useMemo(() => {
    const usadas = (estado?.movimientos ?? []).map((m) => m.descripcion).filter((d): d is string => !!d && !d.startsWith("Reverso de")).map((d) => d.split(SEPARADOR_PERSONA)[0]!.replace(/ \([\d.,]+ [A-Z]{3,5} a [\d.,]+\)$/, ""));
    // Confirmaciones sigue con sus referencias de siempre; en las cuentas, solo lo que ya se escribió
    if (cuenta.modulo === "CAJA") return [...new Set([...usadas.reverse().slice(0, 15), ...ventasPorBanco, ...REFERENCIAS_COMUNES])].filter((r) => !REFERENCIAS_OCULTAS.test(r.trim()));
    return [...new Set(usadas.reverse().slice(0, 30))];
  }, [estado, ventasPorBanco, cuenta.modulo]);

  const ventanaPagarTodo =
    pagandoTodo && esConfirmaciones && lecturaSaldo !== "Saldo" ? (
      <PagarTodoConfirmacionModal
        cuenta={estado?.cuenta ?? cuenta}
        saldo={saldoActual.replace(/^-/, "")}
        meDebe={lecturaSaldo === "Me debe"}
        sinPagar={sinPagar}
        fechaCorta={fechaCorta}
        onPagado={() => {
          setPagandoTodo(false);
          void cargar();
          onActualizar();
        }}
        onCerrar={() => setPagandoTodo(false)}
      />
    ) : null;

  return (
    <div className="cc-hoja">
      {ventanaPagarTodo}
      <div className="cc-hoja-cabeza">
        <button className="cc-volver" onClick={onVolver} aria-label="Volver a la lista">
          <ArrowLeft size={18} />
        </button>
        <div className="cc-hoja-titulo">
          <h2>{cuenta.tercero_nombre}</h2>
          <span>
            {cuenta.tercero_tipo === "PROVEEDOR" ? "Proveedor" : cuenta.tercero_tipo === "CLIENTE" ? "Cliente" : cuenta.tercero_tipo === "AMIGO" ? "Amigo" : cuenta.tercero_tipo === "EVENTUAL" ? "Cliente eventual" : "Cliente y proveedor"} ·{" "}
            {cuenta.canal_nombre === "SIN_BANCO" ? "" : `${cuenta.canal_nombre.replace(/_/g, " ")} · `}
            {cuenta.moneda_codigo}
          </span>
          {estado && (
            <span className="cc-hoy">
              {dia === hoyBogota() ? "Hoy" : fechaCorta(`${dia}T12:00:00-05:00`)}: {esConfirmaciones ? "le compramos" : "le vendí"}{" "}
              <b>
                <Monto valor={estado.sumas} simbolo={simbolo} />
                {sufijo}
              </b>{" "}
              · {esConfirmaciones ? "le vendimos" : "me vendió o abonó"}{" "}
              <b>
                <Monto valor={estado.abonos.replace(/^-/, "")} simbolo={simbolo} />
                {sufijo}
              </b>
              {esConfirmaciones && /[1-9]/.test(estado.enviado) && (
                <>
                  {" "}
                  · me envió <b>{formatearMonto(estado.enviado)}</b>
                </>
              )}
            </span>
          )}
          {cuenta.referencia && <span className="cc-hoy">Referencia: {cuenta.referencia}</span>}
          {puedeAnular && (
            <span className="cc-acciones-cuenta">
              <button type="button" className="cc-mover" onClick={() => setEditandoCliente(true)}>
                Editar datos (nombre, teléfono, cédula)
              </button>
              <button type="button" className="cc-mover cc-contrato-boton" onClick={() => setHaciendoContrato(true)} title="Contrato de comisión y finiquito de una operación, en Word, con los datos del cliente">
                <FileText size={13} /> Contrato y finiquito (Word)
              </button>
              <button type="button" className="cc-mover cc-eliminar" onClick={eliminar}>
                Eliminar
              </button>
              {otrasCuentas.map((o) => (
                <button key={o.id} type="button" className="cc-mover cc-unir" onClick={() => setUniendo(o)} title="El cliente se lleva en una sola cuenta">
                  También tiene cuenta en {o.moneda_codigo}{o.canal_id !== cuenta.canal_id && o.canal_nombre !== "SIN_BANCO" ? ` (${o.canal_nombre.replace(/_/g, " ")})` : ""}: unir en una sola
                </button>
              ))}
              {(cuenta.modulo === "CORRIENTE" || cuenta.modulo === "POR_PAGAR" || (cuenta.modulo === "POR_COBRAR" && saldoActual.startsWith("-"))) && (
                <button
                  type="button"
                  className="cc-mover cc-a-confirmaciones"
                  onClick={() => setEnviandoAConf(saldoActual.startsWith("-") ? saldoActual.slice(1) : "")}
                  title="Pasar a Confirmaciones lo que se le debe, cobrándole comisión o con una tasa: allá se le paga en taquilla"
                >
                  <Send size={13} /> {cuenta.modulo === "CORRIENTE" ? "Enviar a Confirmaciones" : "Enviar a taquilla"}
                </button>
              )}
            </span>
          )}
        </div>
        <div className={`cc-hoja-saldo ${lecturaSaldo === "Yo le debo" ? "debo" : ""}`}>
          <span>{lecturaSaldo}</span>
          <strong>
            <Monto valor={esConfirmaciones ? saldoActual.replace(/^-/, "") : saldoActual} simbolo={simbolo} />
            {sufijo}
          </strong>
          {esConfirmaciones && lecturaSaldo === "Yo le debo" && sinPagar.length > 0 && (
            <button type="button" className="cc-sin-pagar-linea" onClick={() => setDia(diaDe(sinPagar[0]!.fecha))} title="Ir al día de la más vieja">
              {deAntes.length ? `Pendiente desde ${fechaCorta(sinPagar[0]!.fecha)}` : "Pendiente de hoy"} · {sinPagar.length} sin pagar
            </button>
          )}
          {esConfirmaciones && lecturaSaldo !== "Saldo" && (
            <button type="button" className="cc-pagar-todo-conf" onClick={() => setPagandoTodo(true)} title={lecturaSaldo === "Me debe" ? "El cliente pagó lo que debe" : "Pagarle todo lo que se le debe"}>
              <CheckCircle2 size={14} /> Pagar todo
            </button>
          )}
          {/* la equivalencia a otra moneda solo en Confirmaciones: una contabilidad en dólares se lee en dólares, sin tasas */}
          {cobro && esConfirmaciones && lecturaSaldo !== "Saldo" && (
            <small className="cc-equivalente">
              = {equivalenteTexto} · 1 {cuenta.moneda_codigo} = {formatearMonto(cobro.tasa)} {cobro.codigo}
            </small>
          )}
          {esConfirmaciones && estado && /[1-9]/.test(estado.enviadoTotal) && (
            <div className="cc-enviado" title="Lo que el cliente envió, antes de tasa o comisión">
              <span>Me ha enviado</span>
              <strong>{formatearMonto(estado.enviadoPorPagar)}</strong>
              <small>
                por pagar · {formatearMonto(estado.enviado)} {dia === hoyBogota() ? "hoy" : "ese día"} · {formatearMonto(estado.enviadoTotal)} en total
              </small>
            </div>
          )}
          {referenciaEnvio && (
            <small className="cc-equivalente">
              Referencia: envió {simbolo}
              {formatearMonto(referenciaEnvio.enviado)}
              {sufijo} · comisión {formatearMonto(referenciaEnvio.comision)}% · recibe {simbolo}
              {formatearMonto(referenciaEnvio.monto)}
              {sufijo}
            </small>
          )}
          {puedeAnular && (
            <button type="button" className="cc-mover" onClick={() => setConfigurandoCobro(true)}>
              {actual.moneda_cobro_codigo ? "Cambiar tasa o moneda de cobro" : "Cobrar en otra moneda"}
            </button>
          )}
        </div>
      </div>
      {resumenCliente}
      {(cuenta.modulo === "POR_COBRAR" || cuenta.modulo === "POR_PAGAR") && puedeAnular && (
        <LineaRapida
          cuenta={estado?.cuenta ?? cuenta}
          saldo={saldoActual}
          onHecho={() => {
            void cargar();
            onActualizar();
          }}
        />
      )}
      {faltaCedula && !editandoCliente && (
        <CedulaFaltanteModal
          terceroId={actual.tercero_id}
          nombre={actual.tercero_nombre}
          onCerrar={() => setCedulaCerrada(true)}
          onGuardada={() => {
            setCedulaCerrada(true);
            void cargar();
            onActualizar();
          }}
        />
      )}
      {haciendoContrato && <ContratoClienteModal cuenta={actual} onCerrar={() => setHaciendoContrato(false)} />}
      {editandoCliente && (
        <EditarClienteModal
          cuenta={actual}
          onCerrar={() => setEditandoCliente(false)}
          onGuardado={() => {
            setEditandoCliente(false);
            void cargar();
            onActualizar();
          }}
        />
      )}
      {configurandoCobro && (
        <CobroModal
          cuenta={actual}
          onCerrar={() => setConfigurandoCobro(false)}
          onGuardado={() => {
            setConfigurandoCobro(false);
            void cargar();
            onActualizar();
          }}
        />
      )}

      <div className="cc-periodos" aria-label="Día">
        {/* Opcional: desde qué día se ve la hoja. Con esto puesto, la fecha de al lado es "hasta". */}
        {desdeElegido !== null && (
          <span className="cc-dia cc-dia-desde">
            <label>
              Desde
              <input type="date" value={desdeElegido} max={dia} onChange={(e) => e.target.value && setDesdeElegido(e.target.value)} aria-label="Desde qué día" />
            </label>
            <span>hasta</span>
          </span>
        )}
        <span className="cc-dia">
          <button onClick={() => diaAnteriorConMov && setDia(diaAnteriorConMov)} disabled={!diaAnteriorConMov} aria-label="Día anterior con movimientos" title={diaAnteriorConMov ? `Día anterior con movimientos (${fechaCorta(`${diaAnteriorConMov}T12:00:00-05:00`)})` : "No hay días anteriores con movimientos"}>
            <ChevronsLeft size={16} />
          </button>
          <button onClick={() => setDia(moverDia(dia, -1))} aria-label="Día anterior" title="Día anterior">
            <ChevronLeft size={16} />
          </button>
          <input type="date" value={dia} max={hoyBogota()} onChange={(e) => e.target.value && setDia(e.target.value)} aria-label="Día" />
          <button onClick={() => setDia(moverDia(dia, 1))} disabled={dia >= hoyBogota()} aria-label="Día siguiente" title="Día siguiente">
            <ChevronRight size={16} />
          </button>
          <button onClick={() => diaSiguienteConMov && setDia(diaSiguienteConMov)} disabled={!diaSiguienteConMov} aria-label="Día siguiente con movimientos" title={diaSiguienteConMov ? `Día siguiente con movimientos (${fechaCorta(`${diaSiguienteConMov}T12:00:00-05:00`)})` : "No hay días siguientes con movimientos"}>
            <ChevronsRight size={16} />
          </button>
          {ultimoDia && dia !== ultimoDia && (
            <button className="cc-dia-hoy cc-dia-ultimo" onClick={() => setDia(ultimoDia)} title="Ir al último día con movimientos de este cliente">
              Último movimiento · {fechaCorta(`${ultimoDia}T12:00:00-05:00`).slice(0, 5)}
            </button>
          )}
          {dia !== hoyBogota() && (
            <button className="cc-dia-hoy" onClick={() => setDia(hoyBogota())}>
              Hoy
            </button>
          )}
        </span>
        {desdeElegido === null ? (
          <button className="cc-rango-enlace" onClick={() => setDesdeElegido(moverDia(dia, -1))} title="Ver varios días juntos: se elige desde qué día (viene puesto desde ayer) y el reporte sale de ese rango">
            Ver varios días
          </button>
        ) : (
          <button className="cc-rango-enlace" onClick={() => setDesdeElegido(null)} title="Volver a la hoja de un solo día">
            Ver un solo día
          </button>
        )}
        <button className="cc-cerrar-dia" onClick={cerrarDia} disabled={!estado || cerrando || enRango} title={enRango ? "El cierre es de un solo día: tocá \"Ver un solo día\" para cerrar" : "Cierra el día y comparte el reporte como imagen"}>
          <Lock size={14} /> {cerrando ? "Cerrando…" : estado?.cierre ? "Hacer otro cierre y enviar" : "Cerrar día y enviar"}
        </button>
        {/* Los cierres ya hechos ese día: se puede volver a compartir el reporte de cualquiera (el último, por defecto) */}
        {estado && cierresDelDia.length === 1 && (
          <button className="cc-rango-enlace" onClick={() => void compartirCierre(estado).catch((e) => setError((e as Error).message))} title="Vuelve a compartir el reporte del cierre ya hecho">
            Compartir el cierre
          </button>
        )}
        {estado && cierresDelDia.length > 1 && (
          <select
            className="cc-cierres-elegir"
            value=""
            onChange={(e) => {
              if (e.target.value !== "") void compartirCierre(estado, Number(e.target.value)).catch((err) => setError((err as Error).message));
            }}
            aria-label="Compartir el reporte de uno de los cierres del día"
            title="Cada cierre lleva solo lo que entró desde el cierre anterior"
          >
            <option value="">Compartir un cierre ({cierresDelDia.length})…</option>
            {cierresDelDia
              .map((c, i) => ({ c, i }))
              .reverse()
              .map(({ c, i }) => (
                <option key={c.id} value={i}>
                  Cierre {i + 1} · {new Date(c.created_at).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" })}
                  {i === cierresDelDia.length - 1 ? " (el último)" : ""}
                </option>
              ))}
          </select>
        )}
        <label className="cc-buscar-mov" title="Busca entre los movimientos de este día: por nombre, referencia o monto">
          <Search size={14} />
          <input value={buscarMov} onChange={(e) => setBuscarMov(e.target.value)} placeholder="Buscar movimiento…" aria-label="Buscar un movimiento de este día" />
          {buscarMov && (
            <button type="button" onClick={() => setBuscarMov("")} aria-label="Quitar la búsqueda">
              <X size={13} />
            </button>
          )}
        </label>
        {(telefono || esConfirmaciones) && (
          <a className="cc-whatsapp" href={enlaceWhatsApp(telefono, mensajeSaldo)} onClick={(e) => alAbrirWhatsApp(e, telefono, mensajeSaldo)} target="_blank" rel="noreferrer" title={!telefono ? "Sin teléfono registrado: al abrir WhatsApp elegís el contacto" : ultimaOperacion ? "Abrir WhatsApp con el mensaje de la última operación de este día, listo para enviar" : "Abrir WhatsApp con el saldo listo para enviar"}>
            <MessageCircle size={14} /> {esConfirmaciones ? (variasOperaciones ? `Enviar las ${operacionesJuntas.length} operaciones` : ultimaOperacion ? "Enviar última operación" : "Enviar saldo") : "Enviar saldo"}
          </a>
        )}
        {/* La misma última operación, pero por uno de los WhatsApp vinculados al sistema: abre el aviso para elegir la línea y enviarlo */}
        {telefono && ultimaOperacion && (
          <button
            className="cc-whatsapp cc-whatsapp-vinculado"
            onClick={() => {
              setEstadoAviso("");
              setAbonoParaAvisar(avisoDeVarias() ?? avisoDeMovimiento(ultimaOperacion));
            }}
            title="Enviar la última operación desde un WhatsApp vinculado al sistema (Bolívares, Pesos o Dólares): se elige la línea y sale sola"
          >
            <Send size={14} /> Enviar desde el vinculado
          </button>
        )}
        <button className="cc-descargar cc-compartir" onClick={compartir} disabled={!estado} title="Compartir una imagen con todos los movimientos del día (todos los cierres)">
          <Share2 size={14} /> {enRango ? "Compartir estos días" : cierresDelDia.length > 0 ? "Compartir todo el día" : "Compartir reporte"}
        </button>
        <button className="cc-rango-enlace" onClick={() => setRango({ desde: dia, hasta: dia })} title="Generar el reporte de varios días: desde qué día hasta qué día">
          Por rango de fechas
        </button>
        <button className="cc-descargar" onClick={descargar} disabled={descargando} title="Descargar esta hoja en Excel">
          <Download size={14} /> {descargando ? "Descargando…" : "Descargar Excel"}
        </button>
      </div>

      {abonoParaAvisar && (
        <div className="cc-aviso-abono">
          <p>{mensajeAbono}</p>
          <div className="cc-aviso-abono-acciones">
            {/* Desde el WhatsApp personal, con el enlace de WhatsApp: siempre está. Sin teléfono registrado, se elige el contacto allá. */}
            <a className="cc-whatsapp" href={enlaceWhatsApp(telefono, mensajeAbono)} onClick={(e) => alAbrirWhatsApp(e, telefono, mensajeAbono)} target="_blank" rel="noreferrer" title="Abre WhatsApp con el mensaje escrito: lo envía usted desde su propio WhatsApp">
              <MessageCircle size={14} /> Por mi WhatsApp
            </a>
            {telefono ? (
              // Por el WhatsApp vinculado al sistema: se elige la línea y sale solo
              <span className="cc-aviso-vinculado">
                <select value={lineaAviso} onChange={(e) => elegirLineaAviso(Number(e.target.value) as LineaWa)} aria-label="Línea de WhatsApp por la que sale el aviso">
                  {LINEAS_WA.map((l) => {
                    const estado = lineasWa.find((x) => x.linea === l.id);
                    return (
                      <option key={l.id} value={l.id}>
                        {l.nombre}
                        {estado?.estado === "CONECTADO" ? (estado.numero ? ` · +${estado.numero}` : "") : " · sin vincular"}
                      </option>
                    );
                  })}
                </select>
                <button type="button" className="cc-guardar" onClick={avisarConElSistema} disabled={estadoAviso !== "" || !lineaConectada} title={lineaConectada ? "Sale solo por el WhatsApp vinculado de esa línea" : "Esa línea no está vinculada: se vincula en WhatsApp → Líneas"}>
                  {estadoAviso === "enviando" ? "Enviando…" : estadoAviso === "enviado" ? "Enviado ✓" : "Enviar por el vinculado"}
                </button>
                <button
                  type="button"
                  className="cc-btn-secundario"
                  onClick={() => abrirChatEnBurbuja({ telefono: telefono!, linea: lineaAviso, nombre: cuenta.tercero_nombre, texto: estadoAviso === "enviado" ? "" : mensajeAbono })}
                  title="Abre el chat con este cliente acá mismo, sin salir de la pantalla"
                >
                  Ver chat
                </button>
              </span>
            ) : (
              <span>Sin teléfono registrado: al abrir WhatsApp eliges el contacto.</span>
            )}
            <button type="button" className="cc-btn-secundario" onClick={() => setAbonoParaAvisar(null)}>
              Cerrar
            </button>
          </div>
        </div>
      )}
      {movimientoEditado && (
        <EditarMovimientoModal
          movimiento={movimientoEditado}
          monedaCodigo={cuenta.moneda_codigo}
          decimales={Number(cuenta.moneda_decimales ?? 0)}
          conPorcentaje={cuenta.modulo !== "CAJA"}
          onCerrar={() => setMovimientoEditado(null)}
          onGuardado={() => {
            setMovimientoEditado(null);
            void cargar();
            onActualizar();
          }}
        />
      )}
      {uniendo && (
        <Modal titulo={`Unir las cuentas de ${cuenta.tercero_nombre}`} onCerrar={() => !unirOcupado && setUniendo(null)}>
          <div className="cc-unir-modal">
            <p>
              Tiene dos cuentas: en <b>{cuenta.moneda_codigo}</b> (saldo {dineroEn(cuenta.saldo_actual, cuenta.moneda_codigo)}) y en <b>{uniendo.moneda_codigo}</b> (saldo{" "}
              {dineroEn(uniendo.saldo_actual, uniendo.moneda_codigo)}). ¿En cuál queda todo?
            </p>
            <p className="cc-unir-aviso">
              Los movimientos pasan tal cual, <b>sin convertir</b>. Hacelo si lo anotado en las dos ya está en la misma moneda (por ejemplo, dólares anotados en la
              cuenta de pesos).
            </p>
            <div className="cc-form-acciones">
              <button type="button" className="cc-btn-secundario" disabled={unirOcupado} onClick={() => setUniendo(null)}>
                Cancelar
              </button>
              <button type="button" className="cc-guardar" disabled={unirOcupado} onClick={() => void unirEn(cuenta, uniendo)}>
                Todo en {uniendo.moneda_codigo}
              </button>
              <button type="button" className="cc-guardar" disabled={unirOcupado} onClick={() => void unirEn(uniendo, cuenta)}>
                Todo en {cuenta.moneda_codigo}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {enviandoAConf !== null && (
        <EnviarAConfirmacionesModal
          cuenta={actual}
          montoInicial={enviandoAConf}
          onCerrar={() => setEnviandoAConf(null)}
          onEnviado={() => {
            setMarcados(new Set());
            void cargar();
            onActualizar();
          }}
        />
      )}
      {movimientoMovido && (
        <MoverMovimientoModal
          movimiento={movimientoMovido}
          cuenta={cuenta}
          onCerrar={() => setMovimientoMovido(null)}
          onMovido={() => {
            setMovimientoMovido(null);
            void cargar();
            onActualizar();
          }}
        />
      )}
      {imagenComprobante && (
        <Modal titulo="Comprobante" ancho="ancho" onCerrar={() => setImagenComprobante(null)}>
          <div className="cc-reporte">
            <img src={imagenComprobante} alt="Imagen del comprobante" />
          </div>
        </Modal>
      )}
      {rango && (
        <Modal titulo="Reporte por rango de fechas" onCerrar={() => setRango(null)}>
          <div className="cc-rango">
            <div className="cc-rango-fechas">
              <label>
                Desde
                <input type="date" value={rango.desde} max={hoyBogota()} onChange={(e) => setRango({ ...rango, desde: e.target.value })} />
              </label>
              <label>
                Hasta
                <input type="date" value={rango.hasta} min={rango.desde} max={hoyBogota()} onChange={(e) => setRango({ ...rango, hasta: e.target.value })} />
              </label>
            </div>
            {!rangoValido && <p className="cc-form-error">El día "desde" tiene que ser anterior o igual al "hasta".</p>}
            <div className="cc-reporte-acciones">
              <button type="button" className="cc-guardar" disabled={!rangoValido || generandoRango} onClick={() => void reporteDelRango("imagen")}>
                {generandoRango ? "Generando…" : "Generar reporte"}
              </button>
              <button type="button" className="cc-btn-secundario" disabled={!rangoValido || generandoRango} onClick={() => void reporteDelRango("excel")}>
                Descargar Excel
              </button>
            </div>
          </div>
        </Modal>
      )}
      {reporte && (
        <Modal titulo="Reporte" ancho="ancho" onCerrar={cerrarReporte}>
          <div className="cc-reporte">
            <div className="cc-reporte-acciones">
              <button
                type="button"
                className="cc-guardar"
                onClick={() =>
                  copiarImagen(reporte.blob)
                    .then(() => setCopiado(true))
                    .catch(() => setError("Este navegador no deja copiar la imagen: usá Descargar."))
                }
              >
                {copiado ? "Copiada: pegala en WhatsApp (Ctrl+V)" : "Copiar imagen"}
              </button>
              <button type="button" className="cc-btn-secundario" onClick={() => descargarBlob(reporte.blob, reporte.nombre)}>
                Descargar
              </button>
              {/* Al cliente, desde uno de los WhatsApp vinculados al sistema */}
              {telefono && <EnviarReportePorVinculado telefono={telefono} nombre={cuenta.tercero_nombre} imagen={reporte.blob} nombreArchivo={reporte.nombre} monedaCodigo={cuenta.moneda_codigo} />}
            </div>
            <img src={reporte.url} alt="Reporte de movimientos" />
          </div>
        </Modal>
      )}
      {error && <p className="cc-form-error">{error}</p>}
      {estado?.cierre &&
        (estado.cierre.saldo_final === estado.saldoFinal ? (
          <p className="cc-cierre-aviso">
            Día {fechaDelDia(dia)} cerrado
            {/* si se cerró otro día (ej. el de ayer, hoy), se dice cuándo */}
            {new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date(estado.cierre.created_at)) === dia
              ? " "
              : ` el ${fechaCorta(estado.cierre.created_at)} `}
            a las {new Date(estado.cierre.created_at).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" })} por{" "}
            {estado.cierre.usuario_nombre}.{cierresDelDia.length > 1 ? ` Van ${cierresDelDia.length} cierres hoy: cada reporte lleva solo lo de ese cierre.` : ""}
          </p>
        ) : (
          <p className="cc-cierre-aviso pendiente">Hubo movimientos después del último cierre de este día: hacé otro cierre para enviarle al cliente solo lo nuevo.</p>
        ))}

      {delaSeleccion.length > 0 && (
        <aside className="cc-calculadora" aria-label="Calculadora de lo marcado">
          <div className="cc-calculadora-cabeza">
            <strong>
              <Calculator size={15} /> Calculadora · {delaSeleccion.length} {delaSeleccion.length === 1 ? "movimiento marcado" : "movimientos marcados"}
            </strong>
            <button type="button" onClick={() => {
              setMarcados(new Set());
              setMeta("");
            }} title="Borra las marcas y la meta guardadas de este día">
              Quitar marcas
            </button>
            <button type="button" className="cc-calculadora-enviar" onClick={() => void mostrarSeleccion()} title="Imagen solo con las operaciones marcadas y sus sumas, para mandársela al cliente">
              <Share2 size={13} /> Mostrar al cliente
            </button>
            {(cuenta.modulo === "CORRIENTE" || cuenta.modulo === "POR_PAGAR" || cuenta.modulo === "POR_COBRAR") && puedeAnular && (
              <button type="button" className="cc-calculadora-enviar" onClick={() => setEnviandoAConf(sumaMonto.replace(/^-/, ""))} title="Pasar el total de lo marcado a Confirmaciones, con comisión o tasa">
                <Send size={13} /> {cuenta.modulo === "CORRIENTE" ? "Enviar a Confirmaciones" : "Enviar a taquilla"}
              </button>
            )}
          </div>
          <div className="cc-calculadora-sumas">
            {hayCantidades && (
              <span>
                Suma de cantidades <b>{formatearMonto(sumaCantidad)}</b>
              </span>
            )}
            <span>
              Suma de montos{" "}
              <b>
                <Monto valor={sumaMonto} simbolo={simbolo} />
              </b>
            </span>
          </div>
          <div className="cc-calculadora-meta">
            <label>
              ¿Cuánto tengo que completar?
              <input value={meta} onChange={(e) => setMeta(e.target.value)} inputMode="decimal" placeholder="ej. 10.000" autoComplete="off" />
            </label>
            {hayCantidades && (
              <div className="cc-chips" role="radiogroup" aria-label="Contra qué se compara">
                <button type="button" role="radio" aria-checked={comparaEn === "cantidad"} className={comparaEn === "cantidad" ? "activo" : ""} onClick={() => setMetaEn("cantidad")}>
                  en cantidad
                </button>
                <button type="button" role="radio" aria-checked={comparaEn === "monto"} className={comparaEn === "monto" ? "activo" : ""} onClick={() => setMetaEn("monto")}>
                  en monto
                </button>
              </div>
            )}
            {nMeta && falta && (
              <span className={`cc-calculadora-resultado ${falta.startsWith("-") ? "pasado" : /[1-9]/.test(falta) ? "" : "justo"}`}>
                Llevo <b>{formatearMonto(llevo)}</b> de {formatearMonto(nMeta)} ·{" "}
                {falta.startsWith("-") ? (
                  <>
                    me pasé por <b>{formatearMonto(falta.slice(1))}</b>
                  </>
                ) : /[1-9]/.test(falta) ? (
                  <>
                    faltan <b>{formatearMonto(falta)}</b>
                  </>
                ) : (
                  <b>completo ✓</b>
                )}
              </span>
            )}
          </div>
          <small>Es solo una ayuda para ir contando: no cambia el saldo ni los reportes. Queda guardada en este equipo: al volver a entrar a este cliente sigue como la dejaste.</small>
        </aside>
      )}
      <div className="cc-tabla-scroll">
        <table className="cc-tabla">
          <thead>
            <tr>
              <th>
                <label className="cc-marca" title="Marcar o desmarcar todos los que se ven, para sumarlos en la calculadora">
                  <input
                    type="checkbox"
                    checked={movimientosVisibles.some((m) => !m.anulado) && movimientosVisibles.filter((m) => !m.anulado).every((m) => marcados.has(m.id))}
                    onChange={(e) => {
                      const ids = movimientosVisibles.filter((m) => !m.anulado).map((m) => m.id);
                      setMarcados((actual) => {
                        const nuevo = new Set(actual);
                        for (const id of ids) e.target.checked ? nuevo.add(id) : nuevo.delete(id);
                        return nuevo;
                      });
                    }}
                    aria-label="Marcar todos los movimientos que se ven"
                  />
                  Fecha
                </label>
              </th>
              <th>Referencia</th>
              <th className="num">Cantidad</th>
              <th className="num">Tasa</th>
              <th className="num">Monto</th>
              <th className="num">Total</th>
              <th aria-label="Acciones" />
            </tr>
          </thead>
          <tbody>
            {estado && (
              <tr className="cc-fila-saldo">
                <td colSpan={5}>Saldo pendiente anterior</td>
                <td className="num">
                  <Monto valor={estado.saldoAnterior} simbolo={simbolo} />
                </td>
                <td />
              </tr>
            )}
            {cargando && (
              <tr>
                <td colSpan={7} className="cc-tabla-aviso">
                  Cargando…
                </td>
              </tr>
            )}
            {!cargando && estado?.movimientos.length === 0 && (
              <tr>
                <td colSpan={7} className="cc-tabla-aviso">
                  {enRango ? "Sin movimientos en esos días." : "Sin movimientos este día."}
                </td>
              </tr>
            )}
            {!cargando && !!estado?.movimientos.length && buscarMov.trim() !== "" && (
              <tr>
                <td colSpan={7} className="cc-tabla-aviso cc-tabla-busqueda">
                  {movimientosVisibles.length === 0
                    ? `Ningún movimiento de este día coincide con "${buscarMov.trim()}".`
                    : `${movimientosVisibles.length} de ${estado.movimientos.length} movimientos coinciden con "${buscarMov.trim()}". Las sumas de abajo son de todo el día.`}
                </td>
              </tr>
            )}
            {movimientosVisibles.map((m) => (
              <Fragment key={m.id}>
              <tr
                id={`cc-mov-${m.id}`}
                className={`${m.anulado ? "cc-anulado" : marcados.has(m.id) ? "cc-fila-marcada" : ""} ${resaltado === m.id ? "cc-fila-buscada" : ""}`}
                title={`Cargado por ${m.usuario_nombre}`}
              >
                <td>
                  {m.anulado ? (
                    fechaCorta(m.fecha)
                  ) : (
                    <label className="cc-marca">
                      <input type="checkbox" checked={marcados.has(m.id)} onChange={() => marcar(m.id)} aria-label={`Marcar "${m.descripcion ?? m.tipo}" para sumarlo`} />
                      {fechaCorta(m.fecha)}
                    </label>
                  )}
                </td>
                <td className={Number(m.monto) < 0 && !m.anulado ? "cc-ref-abono" : ""}>
                  {m.descripcion ?? m.tipo}
                  {m.anulado && !m.reverso_de_id && <em> (anulado)</em>}
                  {m.editado_en && (
                    <em title={textoEditado(m)}> (editado)</em>
                  )}
                  {m.cuenta_destino && <span className="cc-cuenta-destino-chip">→ {m.cuenta_destino}</span>}
                  {m.tiene_comprobante && (
                    <button type="button" className="cc-ver-comprobante" onClick={() => verComprobante(m.id)} title="Ver la imagen del comprobante">
                      <IconoImagen size={13} /> comprobante
                    </button>
                  )}
                  {m.pagado_en && (
                    <span className="cc-estado-conf ok">
                      {!m.pagado_caja_nombre && m.pagado_medio === "OTROS" ? "pagado por otros métodos" : m.pagado_caja_tipo === "BANCO" ? `pagada por ${m.pagado_caja_nombre}` : `pagada en ${m.pagado_caja_nombre?.toLowerCase() ?? "taquilla"}${m.pagado_medio && m.pagado_medio !== "EFECTIVO" ? ` (${m.pagado_medio === "BANCOLOMBIA" ? "Bancolombia" : "otro método"})` : ""}`}
                    </span>
                  )}
                  {!!m.transferencias?.length && (
                    <button
                      type="button"
                      className="cc-chip-transferencias"
                      onClick={() =>
                        setDesglosados((d) => {
                          const n = new Set(d);
                          if (!n.delete(m.id)) n.add(m.id);
                          return n;
                        })
                      }
                      aria-expanded={desglosados.has(m.id)}
                      title="Ver cada transferencia de esta confirmación"
                    >
                      {m.transferencias.length} transferencias {desglosados.has(m.id) ? "▴" : "▾"}
                    </button>
                  )}
                  {!m.anulado && m.estado_confirmacion && (
                    <span className={`cc-estado-conf ${m.estado_confirmacion === "EN_PROCESO" ? "proceso" : "ok"}`}>
                      {m.estado_confirmacion === "EN_PROCESO" ? "pendiente de confirmar" : "confirmada"}
                    </span>
                  )}
                  {m.movimiento_caja_id && <span className="cc-chip-caja">caja</span>}
                </td>
                <td className="num">{m.cantidad_base ? <Monto valor={m.cantidad_base} simbolo="" /> : ""}</td>
                <td className="num">{m.tasa ? tasaTexto(m.tasa, m.tasa_es_porcentaje, m.comision_descontada, m.comision_incluida) : ""}</td>
                <td className="num">
                  <Monto valor={m.monto} simbolo={simbolo} />
                </td>
                <td className="num cc-total">
                  <Monto valor={m.total} simbolo={simbolo} />
                </td>
                <td className="cc-acciones">
                  {!m.anulado && m.estado_confirmacion === "EN_PROCESO" && (
                    <button className="cc-confirmar" onClick={() => confirmar(m)} aria-label="Marcar como confirmada" title="Ya fue verificada: marcar como confirmada">
                      <CheckCircle2 size={15} />
                    </button>
                  )}
                  {!m.anulado && (cuenta.modulo === "CAJA" || !!m.estado_confirmacion || m.monto.startsWith("-") || /^\s*(abono|pago)/i.test(m.descripcion ?? "")) && (
                    <button
                      className="cc-avisar"
                      onClick={() => {
                        setEstadoAviso("");
                        setAbonoParaAvisar(avisoDeMovimiento(m));
                      }}
                      aria-label="Enviarle la confirmación al cliente"
                      title="Enviarle la confirmación al cliente"
                    >
                      <MessageCircle size={14} />
                    </button>
                  )}
                  {puedeEditarMovimientos && !m.reverso_de_id && (
                    <button
                      onClick={() => (m.anulado ? void reactivar(m, true) : setMovimientoEditado(m))}
                      aria-label={`Editar ${m.descripcion ?? m.tipo}`}
                      title={m.anulado ? "Está anulado: se reactiva y se edita" : "Editar este movimiento (corrige el saldo)"}
                    >
                      <Pencil size={14} />
                    </button>
                  )}
                  {puedeEditarMovimientos && !m.anulado && !m.reverso_de_id && !m.pagado_en && (
                    <button onClick={() => setMovimientoMovido(m)} aria-label={`Mover ${m.descripcion ?? m.tipo} a otro cliente`} title="Se cargó en el cliente equivocado: pasarlo a la cuenta que era">
                      <ArrowRightLeft size={14} />
                    </button>
                  )}
                  {puedeEditarMovimientos && m.anulado && !m.reverso_de_id && (
                    <button onClick={() => void reactivar(m, false)} aria-label={`Volver a activar ${m.descripcion ?? m.tipo}`} title="Volver a activar este movimiento anulado">
                      <RotateCcw size={14} />
                    </button>
                  )}
                  {puedeAnular && !m.anulado && (
                    <button onClick={() => anular(m.id, m.descripcion ?? m.tipo)} aria-label={`Anular ${m.descripcion ?? m.tipo}`} title="Anular (registra el contrario)">
                      <Undo2 size={14} />
                    </button>
                  )}
                </td>
              </tr>
              {desglosados.has(m.id) && !!m.transferencias?.length && (
                <tr className="cc-fila-transferencias">
                  <td colSpan={7}>
                    <ol>
                      {m.transferencias.map((t) => (
                        <li key={t.id}>
                          <b>Ref {t.referencia || "—"}</b>
                          {t.remitente && <span> · {t.remitente}</span>}
                          <span>
                            {" · "}
                            {t.formula === "DIRECTO" ? (
                              <b>{formatearMonto(t.cantidad)}</b>
                            ) : (
                              <>
                                {formatearMonto(t.cantidad)}
                                {t.formula === "TASA" && t.valor ? ` × ${formatearMonto(t.valor)}` : t.formula === "DIVIDIR" && t.valor ? ` ÷ ${formatearMonto(t.valor)}` : t.formula === "COMISION" && t.valor ? ` − ${formatearMonto(t.valor)}%` : ""}
                                {" = "}
                                <b>
                                  {simbolo}
                                  {formatearMonto(t.resultado)}
                                </b>
                              </>
                            )}
                          </span>
                          {t.tiene_comprobante && (
                            <button type="button" className="cc-ver-comprobante" onClick={() => void verCapturaTransferencia(t)}>
                              <IconoImagen size={13} /> captura
                            </button>
                          )}
                        </li>
                      ))}
                    </ol>
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
          {estado && (
            <tfoot>
              {esConfirmaciones && /[1-9]/.test(estado.enviado) && (
                <tr>
                  <td colSpan={2}>Enviado por el cliente en el día</td>
                  <td className="num">
                    <b>{formatearMonto(estado.enviado)}</b>
                  </td>
                  <td colSpan={4} />
                </tr>
              )}
              <tr>
                <td colSpan={4}>{enRango ? "Sumas del período" : "Sumas del día"}</td>
                <td className="num">
                  <Monto valor={estado.sumas} simbolo={simbolo} />
                </td>
                <td colSpan={2} />
              </tr>
              <tr>
                <td colSpan={4}>{enRango ? "Abonos del período" : "Abonos del día"}</td>
                <td className="num">
                  <Monto valor={estado.abonos} simbolo={simbolo} />
                </td>
                <td colSpan={2} />
              </tr>
              <tr className="cc-fila-saldo">
                <td colSpan={5}>Saldo pendiente</td>
                <td className="num">
                  <Monto valor={estado.saldoFinal} simbolo={simbolo} />
                </td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {cuenta.estado === "DISPONIBLE" ? (
        <FilaNueva
          cuenta={actual}
          medioElegido={medio}
          saldo={estado?.cuenta.saldo_actual ?? cuenta.saldo_actual}
          referencias={referencias}
          medios={medios}
          onElegirMedio={onElegirMedio}
          onOtraCuenta={onAbrirCuenta}
          abrirCon={abrirCon}
          capturas={capturas}
          onGuardado={(abono) => {
            void cargar();
            onActualizar();
            if (abono) {
              setEstadoAviso("");
              setAbonoParaAvisar(abono);
            }
          }}
        />
      ) : (
        <p className="cc-tabla-aviso">Esta cuenta está {cuenta.estado.toLowerCase()}: no admite movimientos nuevos.</p>
      )}
    </div>
  );
}

// Lo que hace falta de un movimiento ya cargado para saber si es la misma transferencia
const NO_SE_REGISTRO = "No se registró: es la misma operación.";
type MovimientoIgual = { id: number; descripcion: string | null; fecha: string; cantidad_base: string | null; monto: string; anulado?: boolean; reverso_de_id?: number | null };

// Lo que se guarda del formulario mientras no se registra (ver "Borrador" en FilaNueva)
type BorradorFila = {
  fecha: string; referencia: string; persona: string; cuentaDestino: string; mtcn: string; confirmada: boolean; resta: boolean;
  modoAbono: boolean; cantidad: string; tasa: string; esPorcentaje: boolean; enCobro: boolean; entregaEn: string; monedaMov: string;
  recibeEn: string; montoDirecto: string; cajaId: number | ""; sentidoCaja: "auto" | "entra" | "sale"; comisionIncluida: boolean;
  sinComision: boolean; esFactura: boolean; imagenesAdjuntas: File[]; repartido: boolean; varias: boolean; transferencias: Transferencia[];
  formulaVarias: FormulaGeneral; valorVarias: string; incluidaVarias: boolean; metaVarias: string; destinoVarias: DestinoVarias;
  pago: PagoElegido; partes: ParteReparto[];
};

function FilaNueva({
  cuenta,
  medioElegido = null,
  saldo,
  referencias,
  medios = [],
  onElegirMedio,
  onGuardado: alGuardar,
  onOtraCuenta,
  abrirCon = null,
  capturas = null,
}: {
  cuenta: CuentaCorrienteResumen;
  capturas?: File[] | null;
  medioElegido?: { id: number; nombre: string } | null;
  saldo: string;
  referencias: string[];
  // si lo guardado fue un abono, lo devuelve para poder confirmárselo al cliente
  onGuardado: (abono?: { monto: string; descripcion: string; sentido?: "recibe" | "retiro" | "proceso" | "confirmada"; enviado?: string; comision?: string; texto?: string; id?: number; ids?: number[]; porRetirar?: string }) => void;
  medios?: { id: number; nombre: string }[];
  onElegirMedio?: (id: number | "") => void;
  onOtraCuenta?: (cuentaId: number) => void;
  abrirCon?: "varias" | "repartido" | null;
}) {
  const [fecha, setFecha] = useState(hoyBogota());
  const [referencia, setReferencia] = useState("");
  const [persona, setPersona] = useState("");
  // si se carga sin referencia, se le pone esta (y se cambia después de cada carga)
  const [refAuto, setRefAuto] = useState(generarReferencia);
  const [cuentaDestino, setCuentaDestino] = useState(""); // a qué cuenta del cliente se le pagó (opcional)
  // Western Union: se anota el MTCN y el movimiento nace en proceso de confirmación (Western tarda en verificar)
  const [mtcn, setMtcn] = useState("");
  // La confirmación de la transferencia es parte del movimiento: marcada entra confirmada; sin marcar, queda pendiente
  const [confirmada, setConfirmada] = useState(false);
  const [resta, setResta] = useState(false);
  // Botón "Abono": Ingreso en la moneda de la cuenta, sin tasa (solo el monto y la descripción)
  const [modoAbono, setModoAbono] = useState(false);
  const [cantidad, setCantidad] = useState("");
  // Cliente que se trabaja con comisión descontada: 1.000 - 4% = 960. El % de su primer movimiento ya viene puesto.
  // Confirmaciones: en vez de suma/abono se habla de "Compra" (le compramos al cliente lo que nos pasa: nos resta pesos o dólares
  // y queda a su favor hasta que se le paga) y "Venta" (le vendemos bolívares o dólares: nos aumenta el saldo en pesos)
  const enConfirmaciones = cuenta.modulo === "CAJA";
  // El medio de ESTE movimiento: en Confirmaciones, el elegido arriba; si no se eligió, el medio con que se registró el cliente
  const medioMov = enConfirmaciones && medioElegido ? medioElegido : { id: cuenta.canal_id, nombre: cuenta.canal_nombre };
  const medioCambiado = medioMov.id !== cuenta.canal_id;
  // qué referencias restan: en Confirmaciones, las ventas; en los demás módulos, los abonos
  const restaSegunReferencia = (r: string) => (enConfirmaciones ? /^\s*(venta|recibe)/i.test(r) : restaPorReferencia(r));
  // El cliente se trabaja con comisión (así se guardó con su primer movimiento): el formulario arranca en %, con el suyo
  const clienteConComision = cuenta.formula === "COMISION";
  // Qué hace "Comisión %": en Confirmaciones SIEMPRE descuenta de lo enviado (20.600 − 5% = 19.570), aunque el cliente
  // se haya registrado por tasa. En los demás módulos, salvo los clientes de comisión, es el monto de la comisión (el 5% de 20.600).
  const comisionDescuenta = clienteConComision || cuenta.modulo === "CAJA";
  const pctCuenta = comisionDescuenta && cuenta.comision_pct ? formatearMonto(cuenta.comision_pct) : "";
  // Cliente que se trabaja dividiendo (cuenta en USD o USDT, llega en pesos): el formulario abre en ese modo con su tasa
  // Fuera de Confirmaciones arranca normal, en la moneda de la cuenta y sin tasa: la tasa sale solo si el movimiento
  // viene en otra moneda (en una cuenta en dólares se eligen pesos: se divide con su tasa de cobro, sola)
  const iniciaEnCobro = cuenta.modulo === "CAJA" && !clienteConComision && !!cuenta.moneda_cobro_codigo && !!cuenta.tasa_cobro && cuenta.formula == null;
  const [tasa, setTasa] = useState(iniciaEnCobro ? formatearMonto(cuenta.tasa_cobro!) : pctCuenta);
  const [esPorcentaje, setEsPorcentaje] = useState(clienteConComision); // comisión: cantidad x % (o cantidad - %) en vez de cantidad x tasa
  // Movimiento hecho en la moneda de cobro (ej. pagó en pesos una cuenta en dólares): cantidad ÷ tasa
  const [enCobro, setEnCobro] = useState(iniciaEnCobro);
  // Confirmaciones, "Se entrega en": llega en una moneda y se le entrega en otra (USDT × tasa = bolívares), igual que
  // al crear el cliente. Si no es la moneda de esta cuenta, el movimiento queda en la cuenta del mismo cliente en esa
  // moneda (se le abre sola si no la tiene). El cliente se registra una vez con una moneda, pero puede hacer la
  // operación que quiera: viene puesta la de su cuenta y se cambia acá.
  const puedeElegirEntrega = enConfirmaciones;
  const entregaPorDefecto = enConfirmaciones && medioCambiado ? (ENTREGA_DEL_MEDIO[medioMov.nombre] ?? cuenta.moneda_codigo) : cuenta.moneda_codigo;
  const [entregaEn, setEntregaEn] = useState(entregaPorDefecto);
  useEffect(() => {
    setEntregaEn(entregaPorDefecto);
  }, [entregaPorDefecto]);
  // Cuentas Corrientes y por Cobrar: la cantidad puede venir en cualquier moneda (monedaMov) y el total quedar en otra (recibeEn).
  //   Si recibe en la moneda de la cuenta, entra a esta misma hoja.
  //   Si recibe en otra, queda en la cuenta de este mismo cliente en esa moneda (se le abre si no la tiene).
  // Lo que ya está cargado no cambia: es solo cómo entra este movimiento.
  const [monedaMov, setMonedaMov] = useState(cuenta.moneda_codigo);
  const [recibeEn, setRecibeEn] = useState(cuenta.moneda_codigo);
  const movEnOtraMoneda = !enConfirmaciones && monedaMov !== cuenta.moneda_codigo;
  const otraMoneda = enConfirmaciones ? entregaEn !== cuenta.moneda_codigo : recibeEn !== cuenta.moneda_codigo;
  const codigoMonto = otraMoneda ? (enConfirmaciones ? entregaEn : recibeEn) : cuenta.moneda_codigo;
  // la cantidad viene en una moneda y el total queda en otra: 5.000 USDT × 3.190 = $15.950.000 COP
  const convierte = !enConfirmaciones && monedaMov !== codigoMonto;
  // abono en la moneda de la cuenta: va directo, sin tasa. Si pagó en otra moneda, se convierte como siempre.
  const abonoDirecto = modoAbono && !convierte;
  // ---------- La tasa del día (la que se publica): se propone; si se usa otra, se pregunta si se guarda ----------
  const tablero = useTablero();
  const { usuario: yo } = useAuth();
  const puedeTablero = yo?.rol === "ADMIN" || yo?.rol === "ASESOR";
  const sugerencias = sugerenciasDeTasa(tablero, {
    medio: enConfirmaciones ? medioMov.nombre : null,
    moneda: enConfirmaciones ? null : monedaMov,
    entrega: enConfirmaciones ? entregaEn : null,
    // en Confirmaciones "Venta" resta; en las cuentas, el egreso es lo que se le vende
    venta: enConfirmaciones ? resta : !resta,
    referencia,
    porcentaje: esPorcentaje,
  });
  const principal = sugerencias.find((s) => s.porcentaje === esPorcentaje) ?? null;
  const [propuesta, setPropuesta] = useState<PropuestaTasa | null>(null);
  const [avisoTasa, setAvisoTasa] = useState<string | null>(null);
  const avisarTasa = (t: string) => {
    setAvisoTasa(t);
    setTimeout(() => setAvisoTasa(null), 6000);
  };
  const [montoDirecto, setMontoDirecto] = useState("");
  // la casilla "También entra o sale de una caja o banco" se quitó del formulario
  const masOpciones = false;
  const [cajas, setCajas] = useState<Caja[]>([]);
  const [cajaId, setCajaId] = useState<number | "">("");
  const [monedas, setMonedas] = useState<Moneda[]>([]);
  // Qué le pasa a la caja con este movimiento: se propone solo (un abono entra, una venta sale) y se puede cambiar
  const [sentidoCaja, setSentidoCaja] = useState<"auto" | "entra" | "sale">("auto");
  // Mover una caja con el movimiento es opcional (casilla "También entra o sale de una caja o banco")
  const cajaObligatoria = false;
  const conCaja = cajaObligatoria || masOpciones;
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // En el teléfono el formulario es un panel que sube desde abajo; en escritorio está siempre a la vista
  const [abierta, setAbierta] = useState(false);
  const refInput = useRef<HTMLInputElement>(null);
  // Últimas tasas y comisiones usadas: se aplican con un toque, sin escribirlas
  const [recientes, setRecientes] = useState<TasasRecientes>({ tasas: [], porcentajes: [], tasaHabitual: null, referenciaFrecuente: null });
  // Si se cambia la tasa que venía puesta, queda esa para los próximos movimientos (la última usada).
  // Se puede desmarcar cuando es una tasa de una sola vez.
  const [mantenerTasa, setMantenerTasa] = useState(true);
  // Comisión: el % ya viene sumado en lo que envió el cliente (mandó 10.600 = 10.000 + 6%): recibe 10.600 ÷ 1,06
  const [comisionIncluida, setComisionIncluida] = useState(false);
  // Familiar o amigo: en este movimiento no se cobra comisión (lo que entra es lo que sale)
  const [sinComision, setSinComision] = useState(false);
  // Pago de factura por Bancolombia: no lleva comisión
  const [esFactura, setEsFactura] = useState(false);
  // Leer la imagen del comprobante: llena el número de referencia, el monto y la fecha
  const [leyendo, setLeyendo] = useState(false);
  const [avisoLectura, setAvisoLectura] = useState<string | null>(null);
  // La imagen se guarda con el movimiento al agregarlo, para verla después (en la hoja y en Taquilla)
  // El cliente puede mandar el monto en varias transferencias: se cargan varias capturas, se suman y se guardan juntas
  const [imagenesAdjuntas, setImagenesAdjuntas] = useState<File[]>([]);
  // Confirmaciones: las cuentas que dice el capture y si alguna es de la empresa (si no, hay que confirmar dos veces)
  const [cuentasCapture, setCuentasCapture] = useState<{ cuentas: CuentasDelCapture; nuestra: boolean | null } | null>(null);
  const [preguntaCuenta, setPreguntaCuenta] = useState<{ cuentas: CuentasDelCapture; resolver: (s: boolean) => void } | null>(null);
  useEffect(() => {
    if (!imagenesAdjuntas.length) setCuentasCapture(null);
  }, [imagenesAdjuntas.length]);
  const [capturasDudosas, setCapturasDudosas] = useState(0);
  const [verificacion, setVerificacion] = useState<Verificacion | null>(null);
  // Confirmaciones, pago repartido: lo enviado se le entrega en varias monedas (800 USD: 400 en pesos, 400 en bolívares).
  // Es una casilla chica; sin marcarla el formulario es el de siempre.
  const [repartido, setRepartido] = useState(false);
  // Confirmaciones armadas con varias transferencias: cada una con su monto, su fórmula y su captura
  const [varias, setVarias] = useState(false);
  const [transferencias, setTransferencias] = useState<Transferencia[]>([transferenciaVacia()]);
  // cliente recién creado para cargarle varias transferencias o un pago repartido: abre así
  useEffect(() => {
    if (!abrirCon) return;
    if (abrirCon === "varias") setVarias(true);
    else setRepartido(true);
    setAbierta(true);
  }, [abrirCon]);
  // la comisión (o la tasa) va una sola vez sobre el total enviado
  const [formulaVarias, setFormulaVarias] = useState<FormulaGeneral>("%");
  const [valorVarias, setValorVarias] = useState("");
  const [incluidaVarias, setIncluidaVarias] = useState(false); // la comisión ya venía sumada en lo enviado
  const [metaVarias, setMetaVarias] = useState(""); // cuánto va a recibir en total
  const [destinoVarias, setDestinoVarias] = useState<DestinoVarias>("caja");
  const [previoPagar, setPrevioPagar] = useState<string | null>(null); // lo que ya tiene enviado en Cuentas por Pagar
  const [repetidasVarias, setRepetidasVarias] = useState<Record<string, string>>({});
  const [cargandoVarias, setCargandoVarias] = useState(false);
  // Confirmaciones: pasa a taquilla (como siempre) o se le paga ya por otro método, desde una cuenta de la empresa
  const [pago, setPago] = useState<PagoElegido>(PAGO_POR_TAQUILLA);
  const [partes, setPartes] = useState<ParteReparto[]>(() => partesIniciales("COP", "VES"));
  // ---------- Borrador: lo escrito y sin registrar sobrevive a una recarga ("Actualizar", F5), fotos incluidas ----------
  const claveBorrador = `fila-nueva-${cuenta.id}`;
  const borrador: BorradorFila = {
    fecha, referencia, persona, cuentaDestino, mtcn, confirmada, resta, modoAbono, cantidad, tasa, esPorcentaje, enCobro,
    entregaEn, monedaMov, recibeEn, montoDirecto, cajaId, sentidoCaja, comisionIncluida, sinComision, esFactura,
    imagenesAdjuntas, repartido, varias,
    transferencias: transferencias.map(({ referencia, remitente, cantidad, captura, dudosa }) => ({ referencia, remitente, cantidad, captura, dudosa })),
    formulaVarias, valorVarias, incluidaVarias, metaVarias, destinoVarias, pago, partes,
  };
  // hay algo que perder: montos, nombres, fotos (la referencia sola no: a veces viene puesta)
  const borradorConDatos =
    !!(cantidad.trim() || montoDirecto.trim() || persona.trim() || mtcn.trim() || cuentaDestino.trim() || imagenesAdjuntas.length) ||
    (varias && transferencias.some((t) => t.cantidad.trim() || t.referencia.trim() || t.remitente.trim() || t.captura)) ||
    (repartido && partes.some((p) => p.cantidad.trim()));
  // Registrado: el borrador se borra YA (no espera al guardado de abajo) y por unos segundos no se vuelve a escribir,
  // mientras el formulario se limpia; si no, al recargar salía "Se recuperó…" con lo que ya estaba registrado.
  const registradoEn = useRef(0);
  const onGuardado: typeof alGuardar = (abono) => {
    registradoEn.current = Date.now();
    void borrarBorrador(claveBorrador);
    alGuardar(abono);
  };
  // hasta leer lo guardado no se escribe nada (si no, el formulario vacío lo borraría antes de recuperarlo)
  const [borradorLeido, setBorradorLeido] = useState(false);
  useEffect(() => {
    let vigente = true;
    void leerBorrador<BorradorFila>(claveBorrador).then((b) => {
      if (!vigente) return;
      // si ya llegó una captura para leer (se pegó antes de abrir al cliente), manda esa: el borrador se descarta
      if (b && !capturasLeidas.current) {
        setFecha(b.fecha); setReferencia(b.referencia); setPersona(b.persona); setCuentaDestino(b.cuentaDestino); setMtcn(b.mtcn);
        setConfirmada(b.confirmada); setResta(b.resta); setModoAbono(b.modoAbono); setCantidad(b.cantidad); setTasa(b.tasa);
        setEsPorcentaje(b.esPorcentaje); setEnCobro(b.enCobro); setEntregaEn(b.entregaEn); setMonedaMov(b.monedaMov); setRecibeEn(b.recibeEn);
        setMontoDirecto(b.montoDirecto); setCajaId(b.cajaId); setSentidoCaja(b.sentidoCaja); setComisionIncluida(b.comisionIncluida);
        setSinComision(b.sinComision); setEsFactura(b.esFactura); setImagenesAdjuntas(b.imagenesAdjuntas ?? []); setRepartido(b.repartido);
        setVarias(b.varias); setTransferencias(b.transferencias?.length ? b.transferencias : [transferenciaVacia()]);
        setFormulaVarias(b.formulaVarias); setValorVarias(b.valorVarias); setIncluidaVarias(b.incluidaVarias); setMetaVarias(b.metaVarias);
        setDestinoVarias(b.destinoVarias); setPago(b.pago ?? PAGO_POR_TAQUILLA); setPartes(b.partes?.length ? b.partes : partesIniciales("COP", "VES"));
        setAbierta(true);
        setAvisoLectura("Se recuperó lo que estaba escrito antes de actualizar la página. Revisalo antes de registrar.");
      }
      setBorradorLeido(true);
    });
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveBorrador]);
  useEffect(() => {
    if (!borradorLeido) return;
    const reloj = setTimeout(() => void (borradorConDatos && Date.now() - registradoEn.current > 3000 ? guardarBorrador(claveBorrador, borrador) : borrarBorrador(claveBorrador)), 400);
    return () => clearTimeout(reloj);
    // (el borrador se arma de nuevo en cada render: se guarda cuando cambia alguno de sus datos)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [borradorLeido, borradorConDatos, ...Object.values({ ...borrador, transferencias })]);
  // ---------- Confirmaciones: la captura dice el método (Nequi, Zelle, Remitly…), y con él el medio y la comisión ----------
  const [preguntaMetodo, setPreguntaMetodo] = useState<{ total: string | null; referencia: string | null } | null>(null);
  // lo que dice la captura: "Aquí fue un pago por Bancolombia" (en todos los módulos)
  const [metodoDetectado, setMetodoDetectado] = useState<string | null>(null);
  // Cuentas: lo que ya se escribió en las referencias y descripciones del módulo (se sugiere y se va alimentando)
  const [textos, setTextos] = useState<{ referencias: string[]; descripciones: string[] }>(() => textosDelModulo.get(cuenta.modulo) ?? { referencias: [], descripciones: [] });
  useEffect(() => {
    if (enConfirmaciones) return;
    let vigente = true;
    getTextosUsados(cuenta.modulo)
      .then((t) => {
        textosDelModulo.set(cuenta.modulo, t);
        if (vigente) setTextos(t);
      })
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [cuenta.modulo, enConfirmaciones]);
  const aprenderTextos = (ref: string, des: string) => {
    const sumar = (lista: string[], t: string) => (t.trim().length >= 2 && !lista.some((x) => x.toLowerCase() === t.trim().toLowerCase()) ? [t.trim(), ...lista] : lista);
    setTextos((t) => {
      const nuevo = { referencias: sumar(t.referencias, ref), descripciones: /[a-záéíóúñ]/i.test(des) ? sumar(t.descripciones, des) : t.descripciones };
      textosDelModulo.set(cuenta.modulo, nuevo);
      return nuevo;
    });
  };
  // Confirmaciones: la cuenta de la empresa que sale en el capture; con el movimiento se alimenta sola (se puede quitar)
  const [bancoCapture, setBancoCapture] = useState<BancoReconocido | null>(null);
  // el método de la captura, y cada cuánto hay que volver a poner la cuenta (ver el efecto de la regla, más abajo)
  const metodoAplicado = useRef<Metodo | null>(null);
  const [pedidoRegla, setPedidoRegla] = useState(0);
  function aplicarMetodo(metodo: Metodo, total: string | null, referenciaLeida: string | null) {
    setPreguntaMetodo(null);
    metodoAplicado.current = metodo;
    const m = METODOS.find((x) => x.clave === metodo)!;
    // el medio de arriba se elige solo
    const medio = medios.find((x) => x.nombre === m.medio);
    // se marca arriba siempre (aunque sea el medio con que se registró el cliente)
    if (medio) onElegirMedio?.(medio.id);
    // Western: la referencia es el MTCN
    if (m.medio === "WESTERN_UNION" && referenciaLeida && /^\d{8,12}$/.test(referenciaLeida.replace(/\D/g, ""))) setMtcn(referenciaLeida.replace(/\D/g, ""));
    // Compra por Bancolombia, Nequi o bolívares: la cuenta depende de la moneda que quiere el cliente
    if (sigueLaRegla(metodo) && !resta && formulaDeOperacion(MONEDA_DEL_MEDIO[m.medio], entregaEn)) {
      if (total) {
        setCantidad(formatearMonto(total));
        setMontoDirecto("");
      }
      setPedidoRegla((n) => n + 1);
      return nombreMetodo(metodo);
    }
    // bolívares y USDT: lo que llega va en la cantidad, con la tasa del día
    const claveTasa = tasaDelMetodo(metodo);
    if (claveTasa) {
      const v = tablero?.actual?.valores[claveTasa];
      if (total) {
        setCantidad(formatearMonto(total));
        setMontoDirecto("");
      }
      setEnCobro(false);
      setEsPorcentaje(false);
      if (v) setTasa(escrita(v));
      return `${nombreMetodo(metodo)}${v ? `: tasa del día ${escrita(v)}` : ""}`;
    }
    const c = comisionPara(metodo, total, tablero?.actual?.valores);
    if (!c) return `${nombreMetodo(metodo)} (sin comisión configurada: escribila)`;
    // con comisión: lo enviado va en la cantidad y se le descuenta el %
    if (total) {
      setCantidad(formatearMonto(total));
      setMontoDirecto("");
    }
    setEnCobro(false);
    setEsPorcentaje(true);
    setTasa(c.pct);
    return `${nombreMetodo(metodo)}: comisión ${c.pct}% (${c.regla})`;
  }

  async function cargarComprobantes(archivos: File[]) {
    if (!archivos.length) return;
    setError(null);
    setAvisoLectura(null);
    setLeyendo(true);
    try {
      // ya había capturas cargadas: las nuevas se suman a lo que está escrito
      const sumando = imagenesAdjuntas.length > 0;
      const l = await leerCapturas(archivos, sumando ? persona : "");
      const yaEstaba = l.repetidas ? ` ${l.repetidas === 1 ? "Una captura ya estaba cargada" : `${l.repetidas} capturas ya estaban cargadas`} (misma referencia): no se sumó otra vez.` : "";
      if (!l.aceptadas.length) {
        setAvisoLectura(yaEstaba.trim());
        return;
      }
      setImagenesAdjuntas((lista) => [...lista, ...l.aceptadas]);
      setCapturasDudosas((n) => n + l.dudosas);
      const partes: string[] = [];
      if (l.referencias.length) partes.push(`referencia ${l.referencias.join(" / ")}`);
      if (l.total) partes.push(`monto ${formatearMonto(l.total)}${l.moneda ? ` ${l.moneda}` : ""}${l.aceptadas.length > 1 ? ` (suma de ${l.aceptadas.length} capturas)` : ""}`);
      if (sumando) {
        if (l.referencias.length) setPersona([persona.trim(), ...l.referencias].filter(Boolean).join(" / "));
        if (l.total) {
          const sumar = (previo: string) => formatearMonto(sumarDecimales(leerNumero(previo) ?? "0", l.total!));
          // se suma donde ya estaba el monto: en la cantidad (con tasa o comisión) o en el monto directo
          if (cantidad.trim()) setCantidad(sumar);
          else setMontoDirecto(sumar);
        }
      } else {
        const quien = [l.primera?.remitente, l.referencias.join(" / ")].filter(Boolean).join(" ");
        if (quien) setPersona(quien);
        if (l.total) {
          // En la moneda de la cuenta es el monto directo; en otra, es la cantidad y se aplica la tasa.
          // El cliente que trabaja con comisión siempre va por la cantidad: a lo enviado se le aplica su %.
          if ((!l.moneda || l.moneda === cuenta.moneda_codigo) && !clienteConComision) {
            setTasa("");
            setEsPorcentaje(false);
            setEnCobro(false);
            setMontoDirecto(formatearMonto(l.total));
          } else {
            setCantidad(formatearMonto(l.total));
          }
        }
        // La fecha de la captura no cambia la del movimiento: lo que se registra hoy queda en el día de hoy (con la fecha
        // de la captura quedaba escondido en otro día). Si es de otro día, se avisa y se cambia a mano en "Fecha".
        const fechaLeida = l.primera?.fecha;
        if (fechaLeida && fechaLeida < hoyBogota()) partes.push(`la captura es del ${fechaCorta(`${fechaLeida}T12:00:00-05:00`)} (el movimiento queda con la fecha de hoy)`);
      }
      if (enConfirmaciones && !sumando) {
        setBancoCapture(null);
        const leida = l.primera;
        const cuentasLeidas = { origen: leida?.cuentaOrigen ?? null, destino: leida?.cuentaDestino ?? null };
        // solo las de Venezuela (ahí están las cuentas de la empresa que se reconocen por los últimos 4 dígitos)
        const venezolana =
          esCuentaVenezolana(cuentasLeidas.origen) ||
          esCuentaVenezolana(cuentasLeidas.destino) ||
          (leida?.moneda === "VES" && !!(cuentasLeidas.origen || cuentasLeidas.destino));
        setCuentasCapture(venezolana ? { cuentas: cuentasLeidas, nuestra: null } : null);
        void reconocerBancoEmpresa(leida?.cuentaOrigen, leida?.cuentaDestino)
          .then((b) => {
            setBancoCapture(b);
            if (venezolana) setCuentasCapture({ cuentas: cuentasLeidas, nuestra: !!b });
          })
          .catch(() => {
            setBancoCapture(null);
            // sin conexión para saberlo no se frena a nadie
            if (venezolana) setCuentasCapture({ cuentas: cuentasLeidas, nuestra: true });
          });
      }
      // Qué es la captura (Bancolombia, Nequi, Zelle…): se avisa y la referencia queda "Pago de Bancolombia"
      if (!sumando) {
        const factura = enConfirmaciones && esFacturaBancolombia(l.primera);
        const metodo: Metodo | null = factura ? "BANCOLOMBIA" : detectarMetodo(l.primera);
        setMetodoDetectado(metodo ? nombreMetodo(metodo) : null);
        if (metodo) alCambiarReferencia(factura ? REFERENCIA_FACTURA : referenciaDelMetodo(metodo));
        setEsFactura(factura);
        if (factura) setEntregaEn("COP");
        // Confirmaciones: además el medio de arriba y su comisión; si no se reconoce, se pregunta
        if (enConfirmaciones) {
          if (metodo) partes.unshift(aplicarMetodo(metodo, l.total, l.referencias[0] ?? null));
          else setPreguntaMetodo({ total: l.total, referencia: l.referencias[0] ?? null });
        }
      }
      setAvisoLectura(
        (partes.length
          ? `${sumando ? "Se sumó otra captura" : "Leído de la imagen"}${l.conIA ? " con IA" : ""}: ${partes.join(", ")}. Revisalo antes de agregar.`
          : "No encontré referencia, monto ni fecha en esa imagen: quedó adjunta, escribí los datos a mano.") + yaEstaba
      );
      setAbierta(true);
    } catch (err) {
      setCapturasDudosas((n) => n + archivos.length);
      setError(err instanceof Error ? err.message : "No se pudo leer la imagen.");
    } finally {
      setLeyendo(false);
    }
  }
  /**
   * Confirmaciones: si una captura no se leyó bien o un monto se sale de lo común, se frena con un modal y se procesa
   * solo si quien carga lo confirma. Sin motivos sigue derecho. Sin conexión para ver el historial, se usan los topes.
   */
  async function confirmarVerificacion(montos: MontoAVerificar[], filas: Verificacion["filas"], dudosas: number, imagenes: File[]) {
    if (!enConfirmaciones) return true;
    const historial = await getMovimientosCuentaCorriente(cuenta.id)
      .then((lista) => (lista as MovimientoIgual[]).filter((m) => !m.anulado && !m.reverso_de_id).map((m) => m.monto))
      .catch(() => [] as string[]);
    const motivos = [...(dudosas ? [motivoDeLectura(dudosas)] : []), ...motivosDeMonto(montos, historial, cuenta.moneda_codigo)];
    if (!motivos.length) return true;
    const seguir = await new Promise<boolean>((resolver) => setVerificacion({ motivos, filas, imagenes, resolver }));
    setVerificacion(null);
    return seguir;
  }
  const cargarRecientes = useCallback(() => {
    getTasasRecientes(cuenta.id)
      .then(setRecientes)
      .catch(() => {});
  }, [cuenta.id]);
  useEffect(cargarRecientes, [cargarRecientes]);

  // La referencia más usada con esta persona y la tasa de la cuenta vienen puestas: solo se llenan casilleros vacíos
  const tasaPuesta = recientes.tasaHabitual ? formatearMonto(recientes.tasaHabitual) : "";
  const referenciaPuesta = enConfirmaciones ? "" : (recientes.referenciaFrecuente ?? "");
  useEffect(() => {
    setTasa((t) => (t.trim() || esPorcentaje || enCobro ? t : tasaPuesta));
    setReferencia((r) => {
      if (r.trim() || !referenciaPuesta) return r;
      setResta(restaSegunReferencia(referenciaPuesta));
      return referenciaPuesta;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasaPuesta, referenciaPuesta]);

  // Sin tasa propia de la cuenta, viene puesta la tasa del día que aplica (se puede cambiar a mano)
  // (si lo que está puesto lo puso el tablero y cambia el medio o la moneda, se cambia por la que aplica ahora)
  const tasaDelTablero = useRef("");
  useEffect(() => {
    if (abonoDirecto || !principal || principal.porDefecto || principal.porcentaje || esPorcentaje || enCobro || clienteConComision || tasaPuesta) return;
    // (sin efectos dentro de setTasa: React puede llamar esa función dos veces y la segunda deshacía el cambio)
    if (tasa.trim() && tasa !== tasaDelTablero.current) return; // la escribieron a mano: se respeta
    tasaDelTablero.current = principal.valor;
    setTasa(principal.valor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [principal?.clave, principal?.valor, esPorcentaje, enCobro, clienteConComision, tasaPuesta, abonoDirecto]);

  // Al pasar a "Comisión %" se propone el último porcentaje usado (queda guardado en este equipo)
  function activarPorcentaje() {
    setEsPorcentaje(true);
    if (tasa.trim() && !enCobro) return; // viniendo de dividir, lo escrito era una tasa: no sirve como %
    try {
      setTasa(pctCuenta || (recientes.porcentajes[0] ? formatearMonto(recientes.porcentajes[0]) : (localStorage.getItem(CLAVE_ULTIMA_COMISION) ?? "")));
    } catch {
      // sin almacenamiento disponible: se escribe a mano
    }
  }
  const cobroCodigo = cuenta.moneda_cobro_codigo && cuenta.tasa_cobro ? cuenta.moneda_cobro_codigo : null;
  // Dividir: lo que llega en otra moneda se divide por la tasa y queda en la moneda de la cuenta (82.500 COP ÷ 3.280 = 25,15 USD).
  // Con moneda de cobro configurada es esa. En Confirmaciones se puede dividir siempre, como al crear el cliente:
  // lo que llega es la moneda del medio; si es la misma de la cuenta, bolívares (o pesos si la cuenta no es en pesos).
  const delMedio = MONEDA_DEL_MEDIO[medioMov.nombre];
  const codigoDivision =
    // (la moneda de cobro no aplica si por este medio llega otra: un cliente que cobra en pesos y manda bolívares)
    (otraMoneda || (enConfirmaciones && delMedio && delMedio !== codigoMonto && delMedio !== cobroCodigo) ? null : cobroCodigo) ??
    (enConfirmaciones
      ? delMedio && delMedio !== codigoMonto
        ? delMedio
        : codigoMonto === "COP"
          ? "VES"
          : "COP"
      : // Cuentas Corrientes y por Cobrar: lo que llega en otra moneda se puede dividir por la tasa y queda en la de la
        // cuenta (500.000 COP ÷ 3.900 = 128,21 USD). Con la moneda del movimiento elegida, es esa; si no, pesos.
        convierte
        ? monedaMov
        : cuenta.moneda_codigo !== "COP" && !movEnOtraMoneda
          ? "COP"
          : null);
  // cambió la moneda y ya no hay qué dividir
  useEffect(() => {
    if (!codigoDivision) setEnCobro(false);
  }, [codigoDivision]);
  // La última tasa con la que se dividió en esta cuenta queda recordada en este equipo
  const claveTasaDividir = `cc-tasa-dividir-${cuenta.id}`;
  function activarCobro() {
    if (enCobro) return;
    setEnCobro(true);
    setEsPorcentaje(false);
    // viene la tasa de cobro de la cuenta; sin ella se escribe (lo que había era una tasa de multiplicar o un %)
    let recordada = "";
    try {
      recordada = localStorage.getItem(claveTasaDividir) ?? "";
    } catch {
      // sin almacenamiento: se escribe
    }
    const delDia = enConfirmaciones ? null : tasaDeOperacion("COP", codigoMonto, tablero?.actual?.valores);
    setTasa(cuenta.tasa_cobro ? formatearMonto(cuenta.tasa_cobro) : recordada || (delDia ? formatearMonto(delDia) : ""));
  }
  // Cuentas Corrientes y por Cobrar: se entregan pesos y su contabilidad queda en dólares: se divide por la tasa, sola
  useEffect(() => {
    if (!enConfirmaciones && convierte && monedaMov === "COP" && codigoDivision === "COP") activarCobro();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [convierte, monedaMov, codigoMonto]);
  // Los guardados van en fila, uno detrás de otro: así quedan en el orden en que se cargaron
  const cola = useRef<Promise<unknown>>(Promise.resolve());
  const pendientes = useRef(0);
  // Un solo guardado a la vez: mientras revisa y guarda, otro clic o Enter no registra lo mismo otra vez
  const guardandoYa = useRef(false);
  // el total queda en otra moneda y el cliente no tiene cuenta en esa moneda: se pregunta antes de abrirle otra
  const [preguntaMoneda, setPreguntaMoneda] = useState<{ codigo: string; resolver: (v: "una" | "otra" | null) => void } | null>(null);
  const preguntarMoneda = (codigo: string) => new Promise<"una" | "otra" | null>((resolver) => setPreguntaMoneda({ codigo, resolver }));
  const responderMoneda = (v: "una" | "otra" | null) => {
    preguntaMoneda?.resolver(v);
    setPreguntaMoneda(null);
  };
  const [ocupado, setOcupado] = useState(false);
  // el último que se agregó: si se vuelve a agregar igualito al rato, se pregunta antes
  const ultimoAgregado = useRef<{ clave: string; cuando: number; parecido: CaptureParecido } | null>(null);
  const decimales = otraMoneda ? (codigoMonto === "COP" ? 0 : 2) : Number(cuenta.moneda_decimales ?? 0);

  // Confirmaciones: las monedas hacen falta para elegir en cuál se le entrega (antes solo se cargaban al marcar la caja)
  useEffect(() => {
    getMonedas()
      .then(setMonedas)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!conCaja || cajas.length > 0) return;
    getCajas()
      .then((lista) => {
        setCajas(lista);
        // La última caja usada viene elegida, igual que la tasa (en Cuentas por Cobrar no: se elige cada vez)
        if (cuenta.modulo === "POR_COBRAR" || cuenta.modulo === "POR_PAGAR") return;
        try {
          const ultima = Number(localStorage.getItem(CLAVE_ULTIMA_CAJA));
          if (lista.some((c) => c.id === ultima)) setCajaId((actual) => (actual === "" ? ultima : actual));
        } catch {
          // sin almacenamiento: se elige a mano
        }
      })
      .catch(() => setCajas([]));
    getMonedas()
      .then(setMonedas)
      .catch(() => setMonedas([]));
  }, [conCaja, cajas.length, cuenta.modulo]);

  const nCantidad = cantidad.trim() ? leerNumero(cantidad) : null;
  // Lo escrito en la casilla (ej. "3" si es comisión) y el multiplicador que se guarda (3% -> "0.03")
  // (sin comisión: es como si en la casilla dijera 0, sin tocar el % habitual del cliente)
  const exonerado = (sinComision || esFactura) && esPorcentaje && comisionDescuenta;
  const nEscrita = exonerado ? "0" : tasa.trim() ? leerNumero(tasa.replace(/%/g, "")) : null;
  const fraccion = nEscrita && esPorcentaje ? multiplicarDecimales(nEscrita, "0.01", 8) : null;
  // con comisión descontada el multiplicador es lo que queda: 4% -> 0.96
  // (o, si el % ya venía sumado en lo enviado, lo que hay que sacarle: 6% -> 1 ÷ 1,06)
  const incluida = comisionDescuenta && esPorcentaje && comisionIncluida;
  const nTasa = fraccion ? (comisionDescuenta ? factorDeComision(nEscrita!, incluida) : fraccion) : nEscrita;
  // lo que daría de la otra forma, para elegir de un vistazo
  const montoSiIncluida =
    comisionDescuenta && esPorcentaje && nCantidad && nEscrita && /[1-9]/.test(nEscrita) ? multiplicarDecimales(nCantidad.replace(/^-/, ""), factorDeComision(nEscrita, true), Number(cuenta.moneda_decimales ?? 0)) : null;
  const nDirecto = montoDirecto.trim() ? leerNumero(montoDirecto) : null;
  const conTasa = !abonoDirecto && (tasa.trim() !== "" || exonerado);
  // ¿la tasa puesta es la del tablero? (se ve en morado: está vinculada al sistema)
  const tasaVinculada = exonerado ? null : coincideConTablero(tasa, sugerencias.filter((s) => s.porcentaje === esPorcentaje));
  // Ventas y abonos: se puede anotar quién hizo la transferencia; si entró por Zelle es obligatorio
  // Quién envió o el número de la transferencia: siempre se puede anotar; si entró por Zelle es obligatorio
  const pidePersona = !referencia.includes(SEPARADOR_PERSONA);
  // Si se anota un número de transferencia, no puede haber ya un movimiento con ese número
  const esWestern = /western/i.test(referencia) || medioMov.nombre === "WESTERN_UNION";
  const nMtcn = esWestern ? mtcn.replace(/\D/g, "") : "";
  // quién envió + el MTCN: así queda en la referencia del movimiento y entra en la revisión de números repetidos
  // Western Union y Zelle tardan en verificarse: pueden quedar pendientes, y ahí se elige si ya están confirmadas
  const esZelle = /zelle/i.test(referencia) || medioMov.nombre === "ZELLE";
  const llevaConfirmacion = esWestern || (enConfirmaciones && !resta && esZelle);
  // en Confirmaciones, una Compra que no es por Western entra confirmada de una vez: pasa directo a Taquilla
  const confirmadaDirecto = enConfirmaciones && !resta && !llevaConfirmacion;
  // En Confirmaciones todo movimiento lleva referencia: si no se escribió (ni hay MTCN), se le genera una
  const faltaReferencia =
    enConfirmaciones && nMtcn.length < 6 && !codigosDeReferencia(pidePersona ? persona : (referencia.split(SEPARADOR_PERSONA)[1] ?? "")).length;
  const personaCompleta = [faltaReferencia && pidePersona ? refAuto : "", persona.trim(), nMtcn ? `MTCN ${nMtcn}` : ""].filter(Boolean).join(" ");
  // con varias capturas hay varias referencias: ninguna puede estar ya registrada
  const numerosMovimiento = nMtcn.length >= 4 ? [nMtcn] : pidePersona ? codigosDeReferencia(persona) : [];
  const numeroMovimiento = numerosMovimiento[0] ?? null;
  const [repetido, setRepetido] = useState<CaptureParecido | null>(null);
  const capturaParecida = useCaptureParecido();
  // En Confirmaciones el bloqueo es por medio de pago (el del cliente): la misma referencia puede estar en Bancolombia
  // y en Nequi, pero no dos veces en el mismo medio. En los demás módulos el medio no es el canal: se busca en todos.
  const canalDelBloqueo = enConfirmaciones ? medioMov.id : undefined;
  useEffect(() => {
    setRepetido(null);
    if (!numeroMovimiento) return;
    const t = setTimeout(() => {
      buscarCapturasParecidas(numeroMovimiento, canalDelBloqueo)
        .then((l) => setRepetido(l[0] ?? null))
        .catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, [numeroMovimiento, canalDelBloqueo]);
  const avisoRepetido = (m: CaptureParecido, numero: string | null = numeroMovimiento) =>
    `${m.exacta ? "Ya hay un movimiento con la referencia" : "Hay un movimiento con una referencia parecida a"} ${numero}${canalDelBloqueo && m.canal_nombre ? ` por ${m.canal_nombre.replace(/_/g, " ")}` : ""}: "${m.descripcion}" de ${m.tercero_nombre}, del ${fechaCorta(m.fecha)}.`;
  const personaObligatoria = pidePersona && /zelle/i.test(referencia);
  // Confirmaciones: si no se escribe la operación, es "Compra Nequi" / "Venta Zelle"… según el botón y el medio del cliente.
  // (La referencia de la transferencia es el otro casillero: llenar ese no tiene que pedir este.)
  const medioDelCliente = medioMov.nombre === "SIN_BANCO" ? "" : medioMov.nombre.toLowerCase().replace(/_/g, " ").replace(/(^|\s)\S/g, (l) => l.toUpperCase());
  const operacionPorDefecto = `${resta ? "Venta" : "Compra"}${medioDelCliente ? ` ${medioDelCliente}` : ""}`;
  const referenciaFinal = (referencia.trim() || (enConfirmaciones ? operacionPorDefecto : "")) + (faltaReferencia && !pidePersona ? ` ${refAuto}` : "");
  const sinSigno = (v: string) => v.replace(/^-/, "");
  // Se escribió una tasa distinta a la que venía puesta
  // (la tasa de un abono en otra moneda es de ese día: no cambia la tasa de la cuenta)
  const tasaModificada = !modoAbono && !esPorcentaje && !enCobro && !!nEscrita && /[1-9]/.test(nEscrita) && nEscrita !== (recientes.tasaHabitual ?? "");

  // MONTO: cantidad x tasa, o el monto escrito a mano si no hay tasa (ej. "Abono efectivo")
  let monto: string | null = null;
  if (conTasa) {
    if (nCantidad && nTasa) monto = enCobro ? dividirDecimales(sinSigno(nCantidad), nTasa, decimales) : multiplicarDecimales(sinSigno(nCantidad), nTasa, decimales);
  } else if (nDirecto) {
    monto = sinSigno(nDirecto);
  }
  const montoConSigno = monto && /[1-9]/.test(monto) ? (resta ? `-${monto}` : monto) : null;
  // el total corrido es el de esta cuenta: si el movimiento va a la cuenta en otra moneda, acá no cambia
  const totalNuevo = montoConSigno && !otraMoneda ? sumarDecimales(saldo, montoConSigno) : null;

  // Lo que se mueve en la caja: la plata de verdad. Una venta de 403 USD saca 403 USD; un abono en pesos mete esos pesos.
  const monedaExtranjera =
    conTasa && !esPorcentaje && !enCobro && nCantidad && nTasa && codigoMonto === "COP" ? monedaDeLaTasa(nTasa, referencia) : null;
  const movimientoCaja = !monto
    ? null
    : enCobro && cobroCodigo && cobroCodigo === codigoDivision && nCantidad
      ? { codigo: cobroCodigo, cantidad: sinSigno(nCantidad) }
      : convierte && conTasa && nCantidad
        ? { codigo: monedaMov, cantidad: sinSigno(nCantidad) }
        : monedaExtranjera && nCantidad
          ? { codigo: monedaExtranjera as string, cantidad: sinSigno(nCantidad) }
          : { codigo: codigoMonto, cantidad: monto };
  // lo que resta entra a la caja: un abono, o en Confirmaciones una Venta (nos pagan); una Compra o una suma sale
  const entraACaja = sentidoCaja === "auto" ? resta : sentidoCaja === "entra";
  const monedaCaja = movimientoCaja ? monedas.find((m) => m.codigo === movimientoCaja.codigo) : undefined;
  const monedaEntrega = monedas.find((m) => m.codigo === (enConfirmaciones ? entregaEn : recibeEn));
  const monedaCantidad = monedas.find((m) => m.codigo === monedaMov);
  // la referencia dice la moneda: "Venta de Bs" deja el movimiento en bolívares, "Zelle" en dólares… (se puede cambiar a mano)
  useEffect(() => {
    if (enConfirmaciones) return;
    const codigo = monedaDeReferencia(referencia);
    if (codigo && monedas.some((m) => m.codigo === codigo)) setMonedaMov(codigo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referencia, monedas.length]);
  const simbolo = codigoMonto === "COP" ? "$" : "";

  // Confirmaciones, Compra: al pegar la captura, o al cambiar el medio o la moneda que quiere el cliente, la cuenta se pone
  // sola (las muchachas se equivocaban eligiéndola). Después se puede cambiar a mano: se repone solo si cambia uno de esos.
  const formulaRegla = enConfirmaciones && !resta ? formulaDeOperacion(delMedio, entregaEn) : null;
  const parRegla = useRef(`${delMedio}|${entregaEn}`);
  const pedidoVisto = useRef(0);
  useEffect(() => {
    const par = `${delMedio}|${entregaEn}`;
    const toca = par !== parRegla.current || pedidoRegla !== pedidoVisto.current;
    parRegla.current = par;
    pedidoVisto.current = pedidoRegla;
    if (!toca || !formulaRegla || (metodoAplicado.current && !sigueLaRegla(metodoAplicado.current))) return;
    const valores = tablero?.actual?.valores;
    const delDia = tasaDeOperacion(delMedio, entregaEn, valores);
    // el cliente que tiene su propia tasa de cobro la conserva
    const tasaPropia = !otraMoneda && cobroCodigo === delMedio ? formatearMonto(cuenta.tasa_cobro!) : "";
    const puesta =
      formulaRegla === "comision"
        ? (comisionPara("BANCOLOMBIA", nCantidad, valores)?.pct ?? pctCuenta)
        : formulaRegla === "dividir"
          ? tasaPropia || (delDia ? escrita(delDia) : "")
          : delDia
            ? escrita(delDia)
            : tasaPuesta;
    if (delDia) tasaDelTablero.current = escrita(delDia);
    setEnCobro(formulaRegla === "dividir");
    setEsPorcentaje(formulaRegla === "comision");
    setTasa(puesta);
    setFormulaVarias(formulaRegla === "dividir" ? "÷" : formulaRegla === "comision" ? "%" : "x");
    setValorVarias(puesta);
    // lo que estaba en monto directo (la captura en la moneda de la cuenta) pasa a ser la cantidad de la cuenta
    if (!cantidad.trim() && montoDirecto.trim()) {
      setCantidad(montoDirecto);
      setMontoDirecto("");
    }
    if (formulaRegla !== "comision") setEsFactura(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delMedio, entregaEn, pedidoRegla]);
  // qué dice la regla, solo si es lo que está puesto (a mano se puede haber elegido otra cuenta)
  const notaRegla =
    formulaRegla === "dividir" && enCobro
      ? `Llega en ${delMedio} y quiere ${entregaEn}: se divide por la tasa.${tasa.trim() ? "" : " Falta escribir la tasa."}`
      : formulaRegla === "multiplicar" && !enCobro && !esPorcentaje
        ? `Llega en ${delMedio} y quiere ${entregaEn}: se multiplica por la tasa.`
        : formulaRegla === "comision" && esPorcentaje
          ? esFactura
            ? "Pago de factura: sin comisión."
            : "Retiro en pesos: se le quita la comisión."
          : null;

  // un atajo: la moneda, la referencia (Venta/Compra según egreso o ingreso) y, si es un medio, la descripción
  function usarAtajoMoneda(a: (typeof ATAJOS_MONEDA)[number]) {
    salirDeAbono();
    setMonedaMov(a.codigo);
    alCambiarReferencia(a.referencia(!resta));
    // la descripción puesta por otro atajo (ej. "Zelle") se cambia; la escrita a mano se respeta
    const puestaPorAtajo = ATAJOS_MONEDA.some((x) => x.descripcion && x.descripcion === persona.trim());
    if (!persona.trim() || puestaPorAtajo) setPersona(a.descripcion ?? "");
  }
  // elegir la moneda en la lista: si la referencia está vacía (o es la de otra moneda), se escribe sola
  function elegirMonedaMov(codigo: string) {
    setMonedaMov(codigo);
    const actual = monedaDeReferencia(referencia);
    const atajo = ATAJOS_MONEDA.find((a) => a.codigo === codigo);
    if (atajo && !modoAbono && (!referencia.trim() || (actual && actual !== codigo))) alCambiarReferencia(atajo.referencia(!resta));
  }
  // "Abono": pasa a Ingreso, en la moneda de la cuenta y sin tasa; queda el monto del abono y su descripción
  function usarAbono() {
    if (modoAbono) return salirDeAbono(true);
    setModoAbono(true);
    setResta(true);
    setMonedaMov(cuenta.moneda_codigo);
    setRecibeEn(cuenta.moneda_codigo);
    setEsPorcentaje(false);
    setEnCobro(false);
    setTasa("");
    if (!/^\s*abono/i.test(referencia)) setReferencia("Abono");
    // la descripción que puso un atajo (ej. "Zelle") no es la del abono
    if (ATAJOS_MONEDA.some((x) => x.descripcion && x.descripcion === persona.trim())) setPersona("");
    // lo que ya estaba escrito en la cantidad pasa a ser el monto del abono
    if (!montoDirecto.trim() && cantidad.trim()) {
      setMontoDirecto(cantidad);
      setCantidad("");
    }
  }
  // "Abonó en": abona 500 dólares a una cuenta en pesos (× tasa) o pesos a una cuenta en dólares (÷ tasa):
  // se convierte a la moneda de la cuenta y eso se le descuenta; a la caja entra lo que trajo (los 500 USD)
  function abonarEn(codigo: string) {
    const deLaCuenta = codigo === cuenta.moneda_codigo;
    setMonedaMov(codigo);
    setRecibeEn(cuenta.moneda_codigo);
    setEnCobro(false);
    setTasa("");
    if (!referencia.trim() || REFERENCIA_ABONO.test(referencia.trim())) setReferencia(deLaCuenta ? "Abono" : `Abono en ${NOMBRE_MONEDA[codigo] ?? codigo}`);
    // lo que ya se escribió pasa a la casilla que toca: monto directo (moneda de la cuenta) o cantidad (otra moneda)
    if (deLaCuenta && !montoDirecto.trim() && cantidad.trim()) {
      setMontoDirecto(cantidad);
      setCantidad("");
    } else if (!deLaCuenta && !cantidad.trim() && montoDirecto.trim()) {
      setCantidad(montoDirecto);
      setMontoDirecto("");
    }
  }
  // abono en otra moneda: viene puesta la tasa del día de esa moneda (se puede cambiar); dividir la pone activarCobro
  useEffect(() => {
    if (!modoAbono || !convierte || enCobro || tasa.trim()) return;
    if (principal && !principal.porDefecto && !principal.porcentaje) setTasa(principal.valor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modoAbono, convierte, enCobro, monedaMov, principal?.valor]);
  function salirDeAbono(limpiarReferencia = false) {
    if (!modoAbono) return;
    setModoAbono(false);
    // la referencia que puso el botón ("Abono", "Abono en dólares") no sirve para un egreso
    if (limpiarReferencia && REFERENCIA_ABONO.test(referencia.trim())) setReferencia("");
    setEsPorcentaje(clienteConComision);
    setTasa(clienteConComision ? pctCuenta : tasaPuesta);
  }

  function alCambiarReferencia(valor: string) {
    setReferencia(valor);
    // escribir otra operación (no "Abono…") saca del abono; mientras se borra o se escribe "Ab…" se queda
    const t = valor.trim().toLowerCase();
    if (modoAbono && t && !t.startsWith("abono") && !"abono".startsWith(t)) salirDeAbono();
    // "Abono ..." resta, igual que en el Excel donde va en negativo
    if (restaSegunReferencia(valor)) setResta(true);
    else if (enConfirmaciones && /^\s*compra/i.test(valor)) setResta(false);
    else if (enConfirmaciones && /^\s*venta/i.test(valor)) setResta(true);
    if (/comisi[oó]n/i.test(valor) && !esPorcentaje) activarPorcentaje();
  }

  // Pegar una captura (Ctrl+V) en cualquier parte de la pantalla la lee como comprobante,
  // aunque el cursor no esté dentro del formulario
  const pegarImagen = useRef<(imagenes: File[]) => void>(() => {});
  pegarImagen.current = (imagenes) => {
    // con varias transferencias, cada captura va a su fila (lo maneja ese cuadro)
    if (varias) return;
    if (!leyendo) void cargarComprobantes(imagenes);
  };
  // lo que ya se había pegado antes de reconocer al cliente: sigue aquí, no hay que volver a pegarlo
  const capturasLeidas = useRef<File[] | null>(null);
  useEffect(() => {
    if (!capturas?.length || capturasLeidas.current === capturas) return;
    capturasLeidas.current = capturas; // cada captura se lee una sola vez
    setAbierta(true);
    pegarImagen.current(capturas);
  }, [capturas]);
  useEffect(() => {

    const alPegar = (e: globalThis.ClipboardEvent) => {
      const imagenes = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (!imagenes.length) return; // texto u otra cosa: se pega normal
      e.preventDefault();
      pegarImagen.current(imagenes);
    };
    document.addEventListener("paste", alPegar);
    return () => document.removeEventListener("paste", alPegar);
  }, []);
  // Arrastrar una imagen (de WhatsApp en pantalla dividida, del escritorio…) a cualquier parte de la pantalla
  const [arrastrando, setArrastrando] = useState(false);
  useEffect(() => {
    let profundidad = 0; // dragenter/dragleave saltan en cada elemento hijo
    const alEntrar = (e: DragEvent) => {
      if (!puedeSerImagen(e.dataTransfer)) return;
      profundidad++;
      setArrastrando(true);
    };
    const alSalir = () => {
      profundidad = Math.max(0, profundidad - 1);
      if (!profundidad) setArrastrando(false);
    };
    const alPasar = (e: DragEvent) => {
      if (!puedeSerImagen(e.dataTransfer)) return;
      e.preventDefault(); // sin esto el navegador abre el enlace o la imagen en vez de dejarla soltar
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const alSoltar = (e: DragEvent) => {
      profundidad = 0;
      setArrastrando(false);
      const dt = e.dataTransfer;
      if (!puedeSerImagen(dt)) return;
      // un texto soltado dentro de una casilla se deja normal
      const destino = e.target as HTMLElement | null;
      const soloTexto = dt && ![...dt.types].includes("Files") && !dt.getData("text/html") && destino?.closest("input, textarea");
      if (soloTexto) return;
      e.preventDefault();
      setAbierta(true);
      void imagenesDelArrastre(dt!).then(({ imagenes, aviso }) => {
        if (imagenes.length) pegarImagen.current(imagenes);
        else if (aviso) setAvisoLectura(aviso);
      });
    };
    document.addEventListener("dragenter", alEntrar);
    document.addEventListener("dragleave", alSalir);
    document.addEventListener("dragover", alPasar);
    document.addEventListener("drop", alSoltar);
    return () => {
      document.removeEventListener("dragenter", alEntrar);
      document.removeEventListener("dragleave", alSalir);
      document.removeEventListener("dragover", alPasar);
      document.removeEventListener("drop", alSoltar);
    };
  }, []);

  // Lo que llegó: la moneda del medio (USD por Zelle, USDT, bolívares…); si el medio no la define, la de la cuenta
  const codigoLlega = delMedio ?? cuenta.moneda_codigo;
  // Confirmaciones: cuánto entra o sale de la cuenta de la empresa del capture (lo que mandó el cliente, en su moneda)
  const monedaBanco = bancoCapture ? (bancoCapture.moneda ?? "COP") : null;
  const montoBanco =
    !bancoCapture || conCaja || !monedaBanco
      ? null
      : conTasa && nCantidad && codigoLlega === monedaBanco
        ? sinSigno(nCantidad)
        : montoConSigno && codigoMonto === monedaBanco
          ? sinSigno(montoConSigno)
          : null;
  // Las referencias de las transferencias se revisan contra las ya registradas (por el medio de este movimiento)
  const referenciasVarias = varias ? transferencias.map((t) => t.referencia.trim()).filter((r) => r.length >= 4).join("|") : "";
  useEffect(() => {
    if (!referenciasVarias) return setRepetidasVarias({});
    const t = setTimeout(async () => {
      const encontradas: Record<string, string> = {};
      const vistas = new Set<string>();
      for (const ref of referenciasVarias.split("|")) {
        const clave = ref.toLowerCase();
        if (vistas.has(clave)) {
          encontradas[clave] = `La referencia ${ref} está dos veces en esta lista.`;
          continue;
        }
        vistas.add(clave);
        const ya = (await buscarCapturasParecidas(ref, canalDelBloqueo).catch(() => []))[0];
        if (ya) encontradas[clave] = avisoRepetido(ya, ref);
      }
      setRepetidasVarias(encontradas);
    }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referenciasVarias, canalDelBloqueo]);

  // Lo que el cliente ya tiene juntado en Cuentas por Pagar, en la moneda en que llegan las transferencias
  useEffect(() => {
    if (!varias || !enConfirmaciones || resta) return setPrevioPagar(null);
    let vigente = true;
    getCuentasCorrientes({ terceroId: cuenta.tercero_id })
      .then((l) => {
        const suya = l.find((c) => c.modulo === "POR_PAGAR" && c.moneda_codigo === codigoLlega && c.saldo_actual.startsWith("-"));
        if (vigente) setPrevioPagar(suya ? suya.saldo_actual.replace(/^-/, "") : null);
      })
      .catch(() => vigente && setPrevioPagar(null));
    return () => {
      vigente = false;
    };
  }, [varias, enConfirmaciones, resta, cuenta.tercero_id, codigoLlega, cargandoVarias]);

  const filasDeTransferencias = (cantidades: (string | null)[]) =>
    transferencias.map((t, i) => ({ etiqueta: `Transferencia ${i + 1}${t.referencia.trim() ? ` · ${t.referencia.trim()}` : ""}`, valor: dineroEn(cantidades[i] ?? "0", codigoLlega) }));

  /** Varias transferencias: una referencia no puede ir dos veces en la lista, y lo parecido se compara con su capture. */
  async function revisarVarias() {
    // la transferencia que no trae referencia se carga con una generada (se ve en la lista)
    if (enConfirmaciones && transferencias.some((t) => !codigosDeReferencia(t.referencia).length)) {
      const usadas = new Set<string>();
      for (const t of transferencias) {
        if (codigosDeReferencia(t.referencia).length) continue;
        let nueva = generarReferencia();
        while (usadas.has(nueva)) nueva = generarReferencia();
        usadas.add(nueva);
        t.referencia = [nueva, t.referencia.trim()].filter(Boolean).join(" ");
      }
      setTransferencias([...transferencias]);
    }
    const refs = referenciasVarias ? referenciasVarias.split("|") : [];
    if (new Set(refs.map((r) => r.toLowerCase())).size < refs.length) {
      setError("Hay una referencia que está dos veces en esta lista: corregila antes de cargar.");
      return false;
    }
    const imagenes = transferencias.flatMap((t) => (t.captura ? [t.captura] : []));
    if (await capturaParecida.revisar(refs, canalDelBloqueo, imagenes)) return true;
    setError(NO_SE_REGISTRO);
    return false;
  }

  /** Las transferencias van a Cuentas por Pagar: lo enviado se le junta ahí (sin comisión) hasta que complete. */
  async function cargarVariasAPagar() {
    const r = calcularResumen(transferencias, formulaVarias, valorVarias, codigoLlega, codigoMonto, incluidaVarias);
    if (r.cantidades.some((c) => !c || !/[1-9]/.test(c))) return setError("Falta el monto de una transferencia.");
    if (!(await revisarVarias())) return;
    if (esWestern && nMtcn.length < 6) return setError("Por Western Union hace falta el MTCN (el número de referencia del envío).");
    const monedaLlega = monedas.find((m) => m.codigo === codigoLlega);
    if (!monedaLlega) return setError(`No encuentro la moneda ${codigoLlega}.`);
    const refs = transferencias.map((t) => t.referencia.trim()).filter(Boolean);
    const remitentes = [...new Set(transferencias.map((t) => t.remitente.trim()).filter(Boolean))];
    const resumen = transferencias.map((t, i) => `Transferencia ${i + 1}${t.referencia.trim() ? ` · Ref ${t.referencia.trim()}` : ""} · ${dineroEn(r.cantidades[i]!, codigoLlega)}`).join("\n");
    const verificado = await confirmarVerificacion(
      [{ monto: r.totalEnviado, codigo: codigoLlega }],
      [
        ...filasDeTransferencias(r.cantidades),
        { etiqueta: "Total enviado", valor: dineroEn(r.totalEnviado, codigoLlega) },
      ],
      transferencias.filter((t) => t.dudosa).length,
      transferencias.flatMap((t) => (t.captura ? [t.captura] : []))
    );
    if (!verificado) return setError("No se procesó: revisá los montos.");
    const p = progresoMeta(r, metaVarias, previoPagar, formulaVarias, incluidaVarias, codigoLlega, codigoMonto);
    const progreso = p ? textoProgreso(p, codigoMonto) : "";
    const seguir = window.confirm(
      `A Cuentas por Pagar: ${transferencias.length} transferencias\n\n${resumen}\n\nTotal enviado: ${dineroEn(r.totalEnviado, codigoLlega)}` +
        (previoPagar && /[1-9]/.test(previoPagar) ? `\nYa tenía: ${dineroEn(previoPagar, codigoLlega)}` : "") +
        (progreso ? `\n${progreso}` : "") +
        `\n\nQueda guardado sin descontar la comisión; no pasa a taquilla todavía.\n\n¿Enviar?`
    );
    if (!seguir) return;
    setCargandoVarias(true);
    try {
      const cuentaPagar = await crearCuentaCorriente({ terceroId: cuenta.tercero_id, canalId: cuenta.canal_id, modulo: "POR_PAGAR", monedaId: monedaLlega.id, usarExistente: true });
      const quien = [refs.join(" / "), remitentes.join(", "), nMtcn ? `MTCN ${nMtcn}` : ""].filter(Boolean).join(" ");
      const creado = await registrarMovimientoCC({
        cuentaId: cuentaPagar.id,
        terceroId: cuenta.tercero_id,
        canalId: cuentaPagar.canal_id,
        monedaId: cuentaPagar.moneda_id,
        canalMovimientoId: medioMov.id,
        tipo: "ABONO",
        descripcion: `${referenciaFinal}${quien ? `${SEPARADOR_PERSONA}${quien}` : ""}`,
        fecha: fecha === hoyBogota() ? undefined : `${fecha}T12:00:00-05:00`,
        monto: `-${r.totalEnviado}`,
        totalEnviado: r.totalEnviado,
        cuentaDestino: cuentaDestino.trim() || undefined,
        transferencias: transferencias.map((t, i) => ({
          referencia: t.referencia.trim() || undefined,
          remitente: t.remitente.trim() || undefined,
          cantidad: r.cantidades[i]!,
          formula: "DIRECTO" as const,
          resultado: r.cantidades[i]!,
        })),
      });
      const ids = creado.transferencias ?? [];
      await Promise.all(
        transferencias.map((t, i) => {
          const tr = ids.find((x) => x.orden === i + 1);
          return t.captura && tr ? subirComprobanteTransferencia(tr.id, t.captura).catch(() => {}) : Promise.resolve();
        })
      );
      const texto =
        `Estimado(a), le informamos que recibimos sus transferencias.\n\n${resumen}\n\nTotal enviado: ${dineroEn(r.totalEnviado, codigoLlega)}` +
        (previoPagar && /[1-9]/.test(previoPagar) ? `\nTotal enviado hasta hoy: ${dineroEn(sumarDecimales(previoPagar, r.totalEnviado), codigoLlega)}` : "") +
        (progreso ? `\n${progreso}` : "");
      setTransferencias([transferenciaVacia()]);
      setIncluidaVarias(false);
      setMetaVarias("");
      setDestinoVarias("caja");
      setVarias(false);
      setReferencia(referenciaPuesta);
      setPersona("");
    setRefAuto(generarReferencia());
      setRefAuto(generarReferencia());
      setCuentaDestino("");
      setMtcn("");
      onGuardado({ monto: r.totalEnviado, descripcion: `${referenciaFinal}${SEPARADOR_PERSONA}${refs.join(" / ")}`, texto });
    } catch (err) {
      setError(`No se cargó: ${err instanceof ApiError ? err.message : "error de conexión"}`);
    } finally {
      setCargandoVarias(false);
    }
  }

  async function cargarVarias() {
    if (guardandoYa.current) return;
    guardandoYa.current = true;
    setOcupado(true);
    try {
      await cargarVariasUnaVez();
    } finally {
      guardandoYa.current = false;
      setOcupado(false);
    }
  }

  async function cargarVariasUnaVez() {
    setError(null);
    if (destinoVarias === "pagar") return cargarVariasAPagar();
    const r = calcularResumen(transferencias, formulaVarias, valorVarias, codigoLlega, codigoMonto, incluidaVarias);
    if (r.error || !r.resultado) return setError(r.error ?? "Revisá los montos.");
    if (!(await revisarVarias())) return;
    if (esWestern && nMtcn.length < 6) return setError("Por Western Union hace falta el MTCN (el número de referencia del envío).");
    if (otraMoneda && !monedaEntrega) return setError(`No encuentro la moneda ${codigoMonto}.`);
    const pagarCon = !resta && pago.modo === "otro" ? pago : null;
    if (pagarCon && !pagarCon.cajaId) return setError("Elegí de qué cuenta de la empresa se le paga (o dejalo en \"Pasa a taquilla\").");
    if (pagarCon && llevaConfirmacion && !confirmada) return setError("Para pagarla ya tiene que entrar confirmada: marcá que la transferencia ya está confirmada.");
    const total = r.resultado;
    const pagarParte = !resta && pago.modo === "parte" ? pago : null;
    const nParte = pagarParte ? montoParte(pagarParte, total) : null;
    if (pagarParte && !pagarParte.cajaId) return setError("Elegí de qué cuenta de la empresa se le paga la parte por banco.");
    if (pagarParte && !nParte) return setError(`Lo que va por banco tiene que ser un número menor que el total (${formatearMonto(total)}). Si es todo, elegí "Otro método de pago".`);
    if (pagarParte && llevaConfirmacion && !confirmada) return setError("Para pagarle una parte ya tiene que entrar confirmada: marcá que la transferencia ya está confirmada.");
    const refs = transferencias.map((t) => t.referencia.trim()).filter(Boolean);
    const remitentes = [...new Set(transferencias.map((t) => t.remitente.trim()).filter(Boolean))];
    const pMeta = progresoMeta(r, metaVarias, previoPagar, formulaVarias, incluidaVarias, codigoLlega, codigoMonto);
    const progresoCaja = pMeta ? textoProgreso(pMeta, codigoMonto) : "";
    // la línea de la comisión o la tasa, igual en el resumen y en el aviso
    const lineaFormula = !r.valor
      ? ""
      : formulaVarias === "%"
        ? `Comisión ${formatearMonto(r.valor)}%: − ${dineroEn(r.descuento ?? "0", codigoLlega)}`
        : `Tasa: ${formulaVarias === "÷" ? "÷" : "×"} ${formatearMonto(r.valor)}`;
    // el resumen completo antes de enviar: cada transferencia, lo enviado, la comisión y lo que se le paga
    const resumen = transferencias.map((t, i) => `Transferencia ${i + 1}${t.referencia.trim() ? ` · Ref ${t.referencia.trim()}` : ""} · ${dineroEn(r.cantidades[i]!, codigoLlega)}`).join("\n");
    const verificado = await confirmarVerificacion(
      [{ monto: total, codigo: codigoMonto }],
      [
        ...filasDeTransferencias(r.cantidades),
        { etiqueta: "Total enviado", valor: dineroEn(r.totalEnviado, codigoLlega) },
        ...(lineaFormula ? [{ etiqueta: formulaVarias === "%" ? "Comisión" : "Tasa", valor: lineaFormula.replace(/^[^:]*: /, "") }] : []),
        { etiqueta: resta ? "Monto" : "Se le entrega", valor: dineroEn(total, codigoMonto) },
      ],
      transferencias.filter((t) => t.dudosa).length,
      transferencias.flatMap((t) => (t.captura ? [t.captura] : []))
    );
    if (!verificado) return setError("No se procesó: revisá los montos.");
    const seguir = window.confirm(
      `${resta ? "Venta" : "Compra"} con ${transferencias.length} transferencias\n\n${resumen}\n\nTotal enviado: ${dineroEn(r.totalEnviado, codigoLlega)}${lineaFormula ? `\n${lineaFormula}` : ""}\nSe le paga: ${dineroEn(total, codigoMonto)}` +
        `${pagarCon ? `\nSe paga ya por ${pagarCon.nombre}.` : !resta ? "\nPasa a taquilla." : ""}\n\n¿Enviar?`
    );
    if (!seguir) return;
    setCargandoVarias(true);
    const signo = resta ? "-" : "";
    const enProceso = llevaConfirmacion && !confirmada;
    try {
      const destino = otraMoneda
        ? await crearCuentaCorriente({ terceroId: cuenta.tercero_id, canalId: cuenta.canal_id, modulo: "CAJA", monedaId: monedaEntrega!.id, usarExistente: true })
        : cuenta;
      const quien = [refs.join(" / "), remitentes.join(", "), nMtcn ? `MTCN ${nMtcn}` : ""].filter(Boolean).join(" ");
      // como un movimiento de siempre: lo enviado × la tasa, o − la comisión (o dividido, anotado en la referencia)
      const conValor = !!r.valor;
      const formulaMov =
        !conValor || formulaVarias === "÷"
          ? { monto: `${signo}${total}` }
          : formulaVarias === "%"
            ? { cantidadBase: `${signo}${r.totalEnviado}`, tasa: factorDeComision(r.valor!, incluidaVarias), tasaEsPorcentaje: true, comisionDescontada: true, comisionIncluida: incluidaVarias }
            : { cantidadBase: `${signo}${r.totalEnviado}`, tasa: r.valor! };
      const creado = await registrarMovimientoCC({
        cuentaId: destino.id,
        terceroId: cuenta.tercero_id,
        canalId: destino.canal_id,
        monedaId: destino.moneda_id,
        canalMovimientoId: medioMov.id,
        tipo: resta ? "ABONO" : "CARGO",
        descripcion:
          `${referenciaFinal}${quien ? `${SEPARADOR_PERSONA}${quien}` : ""}` +
          (conValor && formulaVarias === "÷" ? ` (${formatearMonto(r.totalEnviado)} ${codigoLlega} a ${formatearMonto(r.valor!)})` : ""),
        fecha: fecha === hoyBogota() ? undefined : `${fecha}T12:00:00-05:00`,
        ...formulaMov,
        totalEnviado: r.totalEnviado,
        cuentaDestino: cuentaDestino.trim() || undefined,
        imagenes: transferencias.flatMap((t) => (t.captura ? [t.captura] : [])),
        pagoAparte: !!pagarCon || !!pagarParte,
        ...(llevaConfirmacion
          ? { estadoConfirmacion: confirmada ? ("CONFIRMADA" as const) : ("EN_PROCESO" as const) }
          : confirmadaDirecto
            ? { estadoConfirmacion: "CONFIRMADA" as const }
            : {}),
        // cada transferencia con lo que envió (la comisión o la tasa va en el movimiento, sobre el total)
        transferencias: transferencias.map((t, i) => ({
          referencia: t.referencia.trim() || undefined,
          remitente: t.remitente.trim() || undefined,
          cantidad: r.cantidades[i]!,
          formula: "DIRECTO" as const,
          resultado: r.cantidades[i]!,
        })),
      });
      // cada captura con su transferencia
      const ids = creado.transferencias ?? [];
      await Promise.all(
        transferencias.map((t, i) => {
          const tr = ids.find((x) => x.orden === i + 1);
          return t.captura && tr ? subirComprobanteTransferencia(tr.id, t.captura).catch(() => {}) : Promise.resolve();
        })
      );
      let pagadaPor: string | null = null;
      if (pagarCon) {
        try {
          await pagarConfirmacionOtroMetodo(creado.movimiento.id, pagarCon.cajaId!, pagarCon.bolivares ? (pagarCon.envio ?? "P2P") : undefined);
          pagadaPor = pagarCon.nombre;
        } catch (e) {
          setError(`La confirmación quedó registrada, pero no se pudo pagar por ${pagarCon.nombre} (${e instanceof ApiError ? e.message : "error de conexión"}): quedó para pagar en taquilla.`);
        }
      }
      let lineaParcial = "";
      let porRetirar = pagadaPor ? "0" : undefined; // lo que de esta operación queda para retirar en taquilla
      if (pagarParte && nParte) {
        try {
          const rp = await pagarParteConfirmacion(creado.movimiento.id, pagarParte.cajaId!, nParte);
          lineaParcial = `\nPagado por ${pagarParte.nombre}: ${dineroEn(nParte, codigoMonto)}\nPara retirar en efectivo: ${dineroEn(rp.falta, codigoMonto)}`;
          porRetirar = rp.falta;
        } catch (e) {
          setError(`La confirmación quedó registrada, pero no se pudo pagar la parte por ${pagarParte.nombre} (${e instanceof ApiError ? e.message : "error de conexión"}): quedó entera para pagar en taquilla.`);
        }
      }
      // el aviso para el cliente: cada transferencia y el total
      const texto =
        `Estimado(a), le informamos que ${enProceso ? "la operación está en proceso de confirmación" : pagadaPor ? "la operación ha sido confirmada y pagada" : resta ? "su compra ha sido registrada" : "la operación ha sido confirmada"}.\n\n` +
        `${resumen}\n\nTotal enviado: ${dineroEn(r.totalEnviado, codigoLlega)}${lineaFormula ? `\n${lineaFormula}` : ""}\n${resta ? "Monto" : "Recibe"}: ${dineroEn(total, codigoMonto)}` +
        (pagadaPor ? `\nPagado por: ${pagadaPor}` : lineaParcial ? lineaParcial : enProceso ? "\nEn breves minutos estará disponible" : resta ? "" : "\nDisponible para recoger") +
        (progresoCaja ? `\n\n${progresoCaja}` : "");
      setTransferencias([transferenciaVacia()]);
      setIncluidaVarias(false);
      setMetaVarias("");
      setVarias(false);
      setPago(PAGO_POR_TAQUILLA);
      setReferencia(referenciaPuesta);
      setPersona("");
    setRefAuto(generarReferencia());
      setRefAuto(generarReferencia());
      setCuentaDestino("");
      setMtcn("");
      setConfirmada(false);
      if (otraMoneda) {
        onGuardado();
        onOtraCuenta?.(destino.id);
        return;
      }
      onGuardado({ monto: total, descripcion: `${referenciaFinal}${SEPARADOR_PERSONA}${refs.join(" / ")}`, sentido: enProceso ? "proceso" : resta ? "recibe" : "retiro", texto, id: creado.movimiento.id, porRetirar });
    } catch (err) {
      setError(`No se cargó: ${err instanceof ApiError ? err.message : "error de conexión"}`);
    } finally {
      setCargandoVarias(false);
    }
  }

  async function guardarRepartido() {
    if (personaObligatoria && persona.trim().length < 2) return setError("Si es por Zelle hace falta el nombre de quien envió la transferencia.");
    if (esWestern && nMtcn.length < 6) return setError("Por Western Union hace falta el MTCN (el número de referencia del envío).");
    if (cantidad.trim() && !nCantidad) return setError("La cantidad no es un número válido.");
    const cuentas = partes.map((p) => calcularParte(p, codigoLlega));
    const mala = cuentas.find((c) => c.error);
    if (mala) return setError(mala.error);
    // dos partes pueden ir en la misma moneda (ej. una parte en pesos con tasa y otra en pesos con comisión)
    const repartidoTotal = cuentas.reduce((suma, c) => sumarDecimales(suma, c.cantidad!), "0");
    if (nCantidad && Number(sinSigno(nCantidad)) !== Number(repartidoTotal)) {
      return setError(`Las partes suman ${formatearMonto(repartidoTotal)} ${codigoLlega} y en Cantidad dice ${formatearMonto(sinSigno(nCantidad))}. Ajustá las partes (o dejá Cantidad vacía).`);
    }
    if (!(await capturaParecida.revisar(numerosMovimiento, canalDelBloqueo, imagenesAdjuntas))) return setError(NO_SE_REGISTRO);
    const verificado = await confirmarVerificacion(
      cuentas.map((c, i) => ({ monto: c.total!, codigo: partes[i]!.moneda })),
      [
        { etiqueta: "Total enviado", valor: dineroEn(repartidoTotal, codigoLlega) },
        ...cuentas.map((c, i) => ({ etiqueta: `Parte ${i + 1}`, valor: dineroEn(c.total!, partes[i]!.moneda) })),
      ],
      capturasDudosas,
      imagenesAdjuntas
    );
    if (!verificado) return setError("No se procesó: revisá los montos.");
    // las partes que se pagan ya por un banco (en una venta no se paga nada: es el cliente el que paga)
    const pagoDe = (i: number) => (!resta ? (partes[i]?.pago ?? null) : null);
    if (partes.some((_, i) => pagoDe(i)) && llevaConfirmacion && !confirmada)
      return setError("Para pagar una parte por banco la transferencia ya tiene que entrar confirmada: marcá que ya está confirmada (o dejá esa parte en \"Pasa a taquilla\").");
    setEnviando(true);
    const hechas: string[] = [];
    const noPagadas: string[] = []; // las partes que se pagaron por banco y fallaron al pagar: quedan en taquilla
    const idsAca: number[] = []; // las partes que quedaron en esta cuenta
    let enEstaCuenta = "0";
    const signo = resta ? "-" : "";
    const enProceso = llevaConfirmacion && !confirmada;
    try {
      // la misma captura queda guardada en cada parte
      const imagen = imagenesAdjuntas.length ? await unirImagenes(imagenesAdjuntas).catch(() => null) : null;
      for (const [i, c] of cuentas.entries()) {
        const p = partes[i]!;
        const moneda = monedas.find((m) => m.codigo === p.moneda);
        if (!moneda) throw new Error(`No encuentro la moneda ${p.moneda}.`);
        // la parte en la moneda de esta cuenta va acá; las otras, a la cuenta del mismo cliente en esa moneda
        const destino =
          p.moneda === cuenta.moneda_codigo
            ? cuenta
            : await crearCuentaCorriente({ terceroId: cuenta.tercero_id, canalId: cuenta.canal_id, modulo: "CAJA", monedaId: moneda.id, usarExistente: true });
        const creado = await registrarMovimientoCC({
          cuentaId: destino.id,
          terceroId: cuenta.tercero_id,
          canalId: destino.canal_id,
          monedaId: destino.moneda_id,
          canalMovimientoId: medioMov.id,
          tipo: resta ? "ABONO" : "CARGO",
          descripcion:
            `${referenciaFinal}${personaCompleta ? `${SEPARADOR_PERSONA}${personaCompleta}` : ""}` +
            // al dividir, lo que se movió de verdad queda anotado: (400 USD a 3.900)
            (c.tasa && p.operador === "÷" ? ` (${formatearMonto(c.cantidad!)} ${codigoLlega} a ${formatearMonto(c.tasa)})` : "") +
            `${SEPARADOR_PERSONA}parte ${i + 1} de ${partes.length}`,
          fecha: fecha === hoyBogota() ? undefined : `${fecha}T12:00:00-05:00`,
          ...(c.tasa && p.operador === "x"
            ? { cantidadBase: `${signo}${c.cantidad!}`, tasa: c.tasa }
            : c.tasa && p.operador === "%"
              ? // comisión: lo enviado menos el %, como un movimiento con comisión de siempre
                // con "recibe exacto" el % va sumado (110 para recibir 100): comisión incluida
                { cantidadBase: `${signo}${c.cantidad!}`, tasa: factorDeComision(c.tasa, !!c.incluida), tasaEsPorcentaje: true, comisionDescontada: true, comisionIncluida: !!c.incluida }
              : { monto: `${signo}${c.total!}` }),
          cuentaDestino: cuentaDestino.trim() || undefined,
          // la misma foto va en todas las partes: su huella, solo con la primera
          ...(i === 0 ? { imagenes: imagenesAdjuntas } : {}),
          pagoAparte: !!pagoDe(i),
          ...(llevaConfirmacion
            ? { estadoConfirmacion: confirmada ? ("CONFIRMADA" as const) : ("EN_PROCESO" as const) }
            : confirmadaDirecto
              ? { estadoConfirmacion: "CONFIRMADA" as const }
              : {}),
        });
        if (imagen) await subirComprobanteMovimiento(creado.movimiento.id, imagen).catch(() => {});
        // se le paga ya por un banco: queda pagada y no pasa a taquilla
        const pagoParte = pagoDe(i);
        let pagadaPorBanco = false;
        if (pagoParte) {
          try {
            await pagarConfirmacionOtroMetodo(creado.movimiento.id, pagoParte.cajaId, p.moneda === "VES" ? envioPropuesto() : undefined);
            pagadaPorBanco = true;
          } catch (e) {
            noPagadas.push(`${dineroEn(c.total!, p.moneda)} por ${pagoParte.nombre} (${e instanceof ApiError ? e.message : "error de conexión"})`);
          }
        }
        hechas.push(`${dineroEn(c.total!, p.moneda)}${pagadaPorBanco ? ` (pagado por ${pagoParte!.nombre})` : !resta && pagoDe(i) === null && partes.some((_, j) => pagoDe(j)) ? " (en taquilla)" : ""}`);
        if (pagadaPorBanco) continue; // ya se le pagó: no queda nada por retirar de esta parte
        if (destino.id === cuenta.id) {
          idsAca.push(creado.movimiento.id);
          enEstaCuenta = sumarDecimales(enEstaCuenta, c.total!);
        }
      }
      // el aviso para el cliente lleva todo junto: lo que envió y lo que recibe en cada moneda
      const ref = nMtcn ? `MTCN ${nMtcn}` : codigosDeReferencia(persona).join(" / ") || "—";
      // si todas las partes se le pagaron por banco, no hay nada para recoger en taquilla
      const todoPagado = !resta && hechas.every((h) => / \(pagado por /.test(h));
      const texto =
        `Estimado(a), le informamos que ${enProceso ? "la operación está en proceso de confirmación" : resta ? "su compra ha sido registrada" : todoPagado ? "la operación ha sido confirmada y pagada" : "la operación ha sido confirmada"}.\n\n` +
        `Ref: ${ref}\nEnvió: ${dineroEn(repartidoTotal, codigoLlega)}\n${resta ? "Monto" : "Recibe"}: ${hechas.join(" + ")}\n` +
        (enProceso ? "En breves minutos estará disponible" : resta || todoPagado ? "" : "Disponible para recoger");
      const descripcionAviso = `${referenciaFinal}${personaCompleta ? `${SEPARADOR_PERSONA}${personaCompleta}` : ""}`;
      setImagenesAdjuntas([]);
      setCapturasDudosas(0);
      setAvisoLectura(null);
      setRepartido(false);
      setPartes(partesIniciales("COP", "VES"));
      setReferencia(referenciaPuesta);
      setPersona("");
    setRefAuto(generarReferencia());
      setRefAuto(generarReferencia());
      setCuentaDestino("");
      setMtcn("");
      setConfirmada(false);
      setCantidad("");
      if (noPagadas.length) setError(`Se registró todo, pero no se pudo pagar por banco: ${noPagadas.join("; ")}. Esa parte quedó para pagar en taquilla.`);
      onGuardado({ monto: cuentas[0]!.total!, descripcion: descripcionAviso, sentido: enProceso ? "proceso" : resta ? "recibe" : "retiro", texto: texto.trim(), ids: idsAca, porRetirar: enEstaCuenta });
    } catch (err) {
      const mensaje = err instanceof ApiError ? err.message : (err as Error).message || "error de conexión";
      setError(
        hechas.length
          ? `Se registraron ${hechas.length} de ${partes.length} partes (${hechas.join(" + ")}) y la siguiente falló: ${mensaje}. Revisá la hoja del cliente antes de volver a cargar, para no repetir las que ya entraron.`
          : `No se registró nada: ${mensaje}`
      );
    } finally {
      setEnviando(false);
    }
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardandoYa.current) return;
    guardandoYa.current = true;
    setOcupado(true);
    try {
      await guardarUnaVez();
    } finally {
      guardandoYa.current = false;
      setOcupado(false);
    }
  }

  /** La cuenta del capture no es de la empresa: se registra solo si se confirma dos veces. */
  async function confirmarCuentaDelCapture() {
    if (!enConfirmaciones || !cuentasCapture || cuentasCapture.nuestra !== false) return true;
    const seguir = await new Promise<boolean>((resolver) => setPreguntaCuenta({ cuentas: cuentasCapture.cuentas, resolver }));
    setPreguntaCuenta(null);
    if (seguir) setCuentasCapture(null); // ya se confirmó: no se vuelve a preguntar por este capture
    return seguir;
  }

  async function guardarUnaVez() {
    setError(null);
    if (!(await confirmarCuentaDelCapture())) return setError("No se registró: la cuenta del capture no es de las registradas de la empresa.");
    if (repartido) return guardarRepartido();
    if (varias) return setError("Con varias transferencias se registra con el botón \"Cargar\" del cuadro de transferencias.");
    if (!referenciaFinal) {
      return setError(
        persona.trim()
          ? 'Falta el primer casillero, "Referencia": ahí va qué es el movimiento (ej. Venta de Zelle, Abono efectivo). El número de la transferencia ya está en el de al lado.'
          : 'Escribí en "Referencia" qué es el movimiento (ej. Venta de Zelle, Abono efectivo).'
      );
    }
    if (personaObligatoria && persona.trim().length < 2) return setError("Si es por Zelle hace falta el nombre de quien envió la transferencia.");
    if (esWestern && nMtcn.length < 6) return setError("Por Western Union hace falta el MTCN (el número de referencia del envío).");
    if (cantidad.trim() && !nCantidad) return setError("La cantidad no es un número válido.");
    if (conTasa && (!nTasa || !/[1-9]/.test(nTasa) || nTasa.startsWith("-"))) return setError(esPorcentaje ? "El porcentaje no es un número válido." : "La tasa no es un número válido.");
    if (conTasa && esPorcentaje && comisionDescuenta && Number(nEscrita) >= 100) return setError("La comisión tiene que ser menor al 100%.");
    if (conTasa && !nCantidad) return setError(esPorcentaje ? "Para la comisión hace falta la cantidad sobre la que se cobra." : "Con tasa hace falta la cantidad.");
    if (!montoConSigno) return setError(conTasa ? "El monto da cero: revisá cantidad y tasa." : "Escribí cantidad y tasa, o el monto directo.");
    // Un monto desproporcionado casi siempre es una referencia pegada donde va la cantidad (pasó: 256.698.950 × 3 =
    // $770.096.850). Se frena y se pregunta antes de anotarlo.
    const montoNumero = Number(sinSigno(montoConSigno));
    const tope = codigoMonto === "COP" ? 100_000_000 : codigoMonto === "VES" ? 50_000_000 : 50_000;
    if (!enConfirmaciones && montoNumero > tope) {
      const seguir = window.confirm(
        `Revisá el monto\n\nEl movimiento va a quedar por ${formatearMonto(sinSigno(montoConSigno))} ${codigoMonto}${nCantidad ? ` (cantidad ${formatearMonto(sinSigno(nCantidad))})` : ""}.\n` +
          `Es un monto muy grande: ¿no se pegó una referencia donde va la cantidad?\n\n¿Registrarlo igual?`
      );
      if (!seguir) return setError("No se agregó: revisá la cantidad (puede que se haya pegado una referencia).");
    }
    // Multiplicar por una tasa de miles da pesos: si el total va a quedar anotado en dólares, USDT o euros, casi seguro
    // la moneda está mal elegida (100 × 3.100 quedaba como 310.000 USDT). Se frena y se pregunta.
    if (conTasa && !esPorcentaje && !enCobro && ["USD", "USDT", "EUR"].includes(codigoMonto) && Number(nTasa) >= 500) {
      const campoMoneda = enConfirmaciones ? "Se entrega en" : "Moneda a recibir";
      const seguir = window.confirm(
        `Revisá la moneda\n\n${formatearMonto(sinSigno(nCantidad!))} × ${formatearMonto(nTasa!)} = ${formatearMonto(monto!)}, y va a quedar anotado en ${codigoMonto}.\n` +
          `Con esa tasa el total suele ser en pesos: en "${campoMoneda}" elegí Pesos (COP).\n\n¿Registrarlo igual como ${formatearMonto(monto!)} ${codigoMonto}?`
      );
      if (!seguir) return setError(`No se agregó: el total iba a quedar como ${formatearMonto(monto!)} ${codigoMonto}. Elegí la moneda correcta en "${campoMoneda}".`);
    }
    if (otraMoneda && !monedaEntrega) return setError(`No encuentro la moneda ${codigoMonto}.`);
    const pagarCon = enConfirmaciones && !resta && pago.modo === "otro" ? pago : null;
    if (pagarCon && !pagarCon.cajaId) return setError("Elegí de qué cuenta de la empresa se le paga (o dejalo en \"Pasa a taquilla\").");
    if (pagarCon && llevaConfirmacion && !confirmada) return setError("Para pagarla ya tiene que entrar confirmada: marcá que la transferencia ya está confirmada.");
    // una parte por banco y el resto en efectivo en taquilla
    const pagarParte = enConfirmaciones && !resta && pago.modo === "parte" ? pago : null;
    const nParte = pagarParte ? montoParte(pagarParte, monto) : null;
    if (pagarParte && !pagarParte.cajaId) return setError("Elegí de qué cuenta de la empresa se le paga la parte por banco.");
    if (pagarParte && !nParte) return setError(`Lo que va por banco tiene que ser un número menor que el total (${monto ? formatearMonto(monto) : "—"}). Si es todo, elegí "Otro método de pago".`);
    if (pagarParte && llevaConfirmacion && !confirmada) return setError("Para pagarle una parte ya tiene que entrar confirmada: marcá que la transferencia ya está confirmada.");
    // de una moneda a otra: sin tasa no hay cómo pasarlo, y un % no cambia la moneda
    if (convierte && !conTasa) return setError(`Para pasar de ${monedaMov} a ${codigoMonto} hace falta la cantidad y la tasa (× o ÷). Si no se quiere convertir, elegí ${monedaMov} también en "Moneda a recibir".`);
    if (convierte && esPorcentaje) return setError(`Un % no pasa de ${monedaMov} a ${codigoMonto}: usá la tasa (× o ÷).`);
    if (conCaja && cajaId === "") return setError(cajaObligatoria ? "Elegí qué caja alimenta este movimiento." : "Elegí la caja o banco que también se mueve.");
    if (conCaja && !monedaCaja) return setError(`No encuentro la moneda ${movimientoCaja?.codigo ?? ""} para mover la caja.`);
    if (!(await capturaParecida.revisar(numerosMovimiento, canalDelBloqueo, imagenesAdjuntas))) return setError(NO_SE_REGISTRO);

    // Zelle no trae número: el mismo capture se puede registrar dos veces, incluso a otro cliente
    if (enConfirmaciones && !resta && esZelle && canalDelBloqueo) {
      const montos = [conTasa && nCantidad ? sinSigno(nCantidad) : null, monto].filter((v): v is string => !!v);
      const igual = await buscarOperacionIgual(canalDelBloqueo, montos, cuenta.id).catch(() => null);
      if (igual && !(await capturaParecida.mostrar([igual], imagenesAdjuntas))) return setError(NO_SE_REGISTRO);
    }

    // Misma persona que envía y mismo monto que un movimiento ya cargado en esta cuenta: puede ser la misma
    // transferencia. Se avisa y quien carga decide si la agrega igual (dos envíos iguales también pasan).
    // si ya se preguntó por un movimiento igual, no se vuelve a preguntar con otro cuadro
    let yaPregunto = false;
    const quienEnvia = textoLlano(persona);
    if (quienEnvia.length >= 3) {
      const valores = [conTasa && nCantidad ? sinSigno(nCantidad) : null, monto].filter((v): v is string => !!v).map(Number);
      const igual = await getMovimientosCuentaCorriente(cuenta.id)
        .then((lista) =>
          (lista as (MovimientoIgual)[])
            .reverse()
            .find(
              (m) =>
                !m.anulado &&
                !m.reverso_de_id &&
                !!m.descripcion &&
                textoLlano((m.descripcion.split(SEPARADOR_PERSONA)[1] ?? "").replace(/ \([\d.,]+ [A-Z]{3,5} a [\d.,]+\)$/, "")) === quienEnvia &&
                valores.some((v) => v === Math.abs(Number(m.cantidad_base ?? NaN)) || v === Math.abs(Number(m.monto)))
            )
        )
        .catch(() => undefined); // sin conexión para consultar: no se frena la carga
      if (igual) {
        const cuanto = igual.cantidad_base ? formatearMonto(sinSigno(igual.cantidad_base)) : `${simbolo}${formatearMonto(sinSigno(igual.monto))}`;
        const parecido: CaptureParecido = {
          id: igual.id,
          transferencia_id: null,
          fecha: igual.fecha,
          descripcion: igual.descripcion ?? "",
          monto: igual.monto,
          moneda_codigo: cuenta.moneda_codigo,
          referencia: "",
          tiene_comprobante: true,
          exacta: false,
          bloquea: false,
          tercero_nombre: cuenta.tercero_nombre,
          canal_nombre: medioMov.nombre,
          registrado_por: null,
        };
        yaPregunto = true;
        if (!(await capturaParecida.mostrar([parecido], imagenesAdjuntas))) return setError(`No se agregó: ya había un movimiento de "${persona.trim()}" por ${cuanto} del ${fechaCorta(igual.fecha)}.`);
      }
    }

    // El mismo movimiento (misma referencia, persona y monto) agregado otra vez hace un momento: casi siempre es un
    // doble clic o se creyó que no había quedado. Se muestra el que ya está y quien carga decide.
    const claveRepetida = [cuenta.id, referenciaFinal, textoLlano(persona), montoConSigno, nCantidad ?? "", nTasa ?? "", fecha].join("|");
    const anterior = ultimoAgregado.current;
    if (!yaPregunto && anterior && anterior.clave === claveRepetida && Date.now() - anterior.cuando < 3 * 60_000) {
      if (!(await capturaParecida.mostrar([anterior.parecido], imagenesAdjuntas))) return setError("No se agregó: ese mismo movimiento ya se había agregado hace un momento.");
    }

    // Un cliente se lleva en una sola cuenta: si el total queda en otra moneda y no tiene cuenta en esa moneda, no se le
    // abre otra sin preguntar. Con la cuenta vacía, simplemente pasa a esa moneda.
    let enEstaCuenta = false;
    if (!enConfirmaciones && otraMoneda && monedaEntrega) {
      const suyas = await getCuentasCorrientes({ terceroId: cuenta.tercero_id }).catch(() => null);
      const yaTiene = suyas?.some((c) => c.modulo === cuenta.modulo && c.moneda_id === monedaEntrega.id);
      if (suyas && !yaTiene) {
        const vacia = !cuenta.ultimo_movimiento && !/[1-9]/.test(cuenta.saldo_actual);
        const eleccion = vacia ? "una" : await preguntarMoneda(codigoMonto);
        if (!eleccion) return setError("No se agregó: elegí cómo llevar la cuenta del cliente.");
        enEstaCuenta = eleccion === "una";
      }
    }

    const verificado = await confirmarVerificacion(
      [{ monto: sinSigno(montoConSigno), codigo: codigoMonto }],
      [
        ...(conTasa && nCantidad ? [{ etiqueta: "Cantidad", valor: `${formatearMonto(sinSigno(nCantidad))} ${enCobro ? codigoDivision : codigoLlega}` }] : []),
        ...(conTasa && nEscrita ? [{ etiqueta: esPorcentaje ? "Comisión" : "Tasa", valor: `${enCobro ? "÷ " : ""}${formatearMonto(nEscrita)}${esPorcentaje ? "%" : ""}` }] : []),
        { etiqueta: resta ? "Monto" : "Se le entrega", valor: dineroEn(sinSigno(montoConSigno), codigoMonto) },
        ...(persona.trim() ? [{ etiqueta: "Referencia", valor: persona.trim() }] : []),
      ],
      capturasDudosas,
      imagenesAdjuntas
    );
    if (!verificado) return setError("No se procesó: revisá los montos.");

    // La fila se limpia ya, para poder seguir cargando la siguiente sin esperar al servidor.
    // Si el guardado falla, se devuelve lo escrito (salvo que ya se esté escribiendo otra).
    if (conTasa && enCobro && !cuenta.tasa_cobro) {
      try {
        localStorage.setItem(claveTasaDividir, tasa.trim());
      } catch {
        // no es grave: solo no se recuerda
      }
    }
    if (conTasa && esPorcentaje) {
      try {
        localStorage.setItem(CLAVE_ULTIMA_COMISION, tasa.replace(/%/g, "").trim());
      } catch {
        // no es grave: solo no se recuerda
      }
    }
    // La tasa con la que se cobró en la otra moneda queda como la tasa de la cuenta (la última usada)
    const tasaCobroNueva = !otraMoneda && enCobro && conTasa && cuenta.moneda_cobro_id && nTasa !== cuenta.tasa_cobro ? { monedaCobroId: cuenta.moneda_cobro_id, tasaCobro: nTasa! } : null;
    const adjuntas = imagenesAdjuntas;
    const banco = bancoCapture && montoBanco && bancoCapture.monedaId ? { ...bancoCapture, monto: montoBanco } : null;
    setImagenesAdjuntas([]);
    setCapturasDudosas(0);
    setAvisoLectura(null);
    setBancoCapture(null);
    const escrito = { referencia, persona, mtcn, confirmada, cuentaDestino, cantidad, tasa, montoDirecto, resta, esPorcentaje, enCobro, entregaEn, esFactura, modoAbono };
    setEnCobro(iniciaEnCobro);
    setEntregaEn(entregaPorDefecto);
    setEsFactura(false);
    metodoAplicado.current = null;
    // el formulario vuelve a arrancar: eso no es elegir otra moneda
    parRegla.current = `${delMedio}|${entregaPorDefecto}`;
    const escritoMoneda = { monedaMov, recibeEn };
    const monedaPropuesta = monedaDeReferencia(referenciaPuesta);
    setMonedaMov(monedaPropuesta && monedas.some((m) => m.codigo === monedaPropuesta) ? monedaPropuesta : cuenta.moneda_codigo);
    setRecibeEn(cuenta.moneda_codigo);
    setPago(PAGO_POR_TAQUILLA);
    setSentidoCaja("auto");
    if (conCaja && cajaId !== "") {
      try {
        localStorage.setItem(CLAVE_ULTIMA_CAJA, String(cajaId));
      } catch {
        // no es grave: solo no se recuerda
      }
    }
    // La tasa que queda para el próximo: la nueva si se marcó mantenerla; si no, la que venía puesta
    // (la tasa de un movimiento que se entrega en otra moneda no es la habitual de esta cuenta)
    const tasaQueQueda = tasaModificada && !otraMoneda ? (mantenerTasa ? nEscrita! : recientes.tasaHabitual) : null;
    const tasaSiguiente = tasaModificada && mantenerTasa && !otraMoneda ? formatearMonto(nEscrita!) : tasaPuesta;
    setRecientes((r) => (tasaModificada && mantenerTasa && !otraMoneda ? { ...r, tasaHabitual: nEscrita! } : r));
    // Se usó otra tasa que la del día: se guarda o no según lo que respondió (se pregunta una sola vez)
    if (
      yo &&
      puedeTablero &&
      principal &&
      !principal.porDefecto &&
      !principal.porcentaje &&
      !esPorcentaje &&
      !enCobro &&
      nEscrita &&
      /[1-9]/.test(nEscrita) &&
      Number(nEscrita) !== Number(principal.valor.replace(/\./g, "").replace(",", "."))
    )
      decidirTasaUsada(yo.id, { clave: principal.clave, etiqueta: principal.etiqueta, nueva: nEscrita, actual: principal.valor }, setPropuesta, avisarTasa);
    setMantenerTasa(true);
    setComisionIncluida(false);
    setSinComision(false);
    setReferencia(referenciaPuesta);
    setPersona("");
    setRefAuto(generarReferencia());
    setCuentaDestino("");
    setMtcn("");
    setConfirmada(false);
    setCantidad("");
    // el cliente de comisión sigue en comisión, con su %
    // el que se trabaja dividiendo sigue con la tasa que se acaba de usar
    setTasa(clienteConComision ? pctCuenta || tasa : iniciaEnCobro && enCobro ? tasa : tasaSiguiente);
    setMontoDirecto("");
    setResta(restaSegunReferencia(referenciaPuesta));
    setEsPorcentaje(clienteConComision);
    // después de un abono el formulario sigue en abono: para cargar varios seguidos
    if (modoAbono) {
      setReferencia("Abono");
      setResta(true);
      setTasa("");
      setEsPorcentaje(false);
      setEnCobro(false);
      setMonedaMov(cuenta.moneda_codigo);
    }
    if (window.matchMedia("(max-width: 860px)").matches) setAbierta(false);
    else refInput.current?.focus();
    const signo = resta ? "-" : "";
    const datos = {
      // la huella de cada foto: la misma foto no entra en dos confirmaciones
      imagenes: adjuntas,
      cuentaId: cuenta.id,
      terceroId: cuenta.tercero_id,
      canalId: cuenta.canal_id,
      monedaId: cuenta.moneda_id,
      // Confirmaciones: el movimiento queda con su medio (puede no ser el medio con que se registró el cliente)
      ...(enConfirmaciones ? { canalMovimientoId: medioMov.id } : {}),
      tipo: resta ? ("ABONO" as const) : ("CARGO" as const),
      descripcion:
        (pidePersona && personaCompleta ? `${referenciaFinal}${SEPARADOR_PERSONA}${personaCompleta}` : referenciaFinal) +
        // lo que se movió de verdad en la moneda de cobro queda anotado en la referencia
        (conTasa && (enCobro || convierte) ? ` (${formatearMonto(sinSigno(nCantidad!))} ${enCobro ? codigoDivision : monedaMov} a ${formatearMonto(nTasa!)})` : ""),
      // Hoy va con la hora real; otra fecha, al mediodía de ese día
      fecha: fecha === hoyBogota() ? undefined : `${fecha}T12:00:00-05:00`,
      ...(conTasa && !enCobro ? { cantidadBase: `${signo}${sinSigno(nCantidad!)}`, tasa: nTasa!, tasaEsPorcentaje: esPorcentaje, comisionDescontada: esPorcentaje && comisionDescuenta, comisionIncluida: incluida, ...(convierte ? { monedaBaseId: monedaCantidad?.id } : {}) } : { monto: montoConSigno }),
      cuentaDestino: cuentaDestino.trim() || undefined,
      pagoAparte: !!pagarCon || !!pagarParte,
      ...(llevaConfirmacion
        ? { estadoConfirmacion: confirmada ? ("CONFIRMADA" as const) : ("EN_PROCESO" as const) }
        : confirmadaDirecto
          ? { estadoConfirmacion: "CONFIRMADA" as const }
          : {}),
      // la cuenta de la empresa del capture: lo que llegó a ella entra, lo que salió de ella sale (al anular, se devuelve)
      ...(banco
        ? {
            cajaId: banco.cajaId,
            monedaCajaId: banco.monedaId!,
            montoCaja: `${banco.rol === "destino" ? "" : "-"}${banco.monto}`,
            observacionCaja: `Confirmación ${cuenta.tercero_nombre} · ${referenciaFinal}${persona.trim() ? ` · ${persona.trim()}` : ""} (${banco.dato})`.slice(0, 200),
            referenciaCaja: codigosDeReferencia(persona)[0] ?? undefined,
          }
        : {}),
      ...(conCaja && cajaId !== "" && movimientoCaja && monedaCaja
        ? { cajaId, monedaCajaId: monedaCaja.id, montoCaja: `${entraACaja ? "" : "-"}${movimientoCaja.cantidad}` }
        : {}),
    };
    pendientes.current++;
    setEnviando(true);
    let otraCuentaId: number | null = null;
    const turno = cola.current.then(async () => {
      if (!otraMoneda) return registrarMovimientoCC(datos);
      // su contabilidad pasa a esa moneda: queda en esta misma cuenta
      if (enEstaCuenta) {
        await cambiarMonedaCuenta(cuenta.id, monedaEntrega!.id);
        otraCuentaId = cuenta.id;
        return registrarMovimientoCC({ ...datos, monedaId: monedaEntrega!.id });
      }
      // en otra moneda y sin convertir: va a la cuenta del mismo cliente en esa moneda (se abre si no la tiene)
      const destino = enConfirmaciones
        ? await crearCuentaCorriente({ terceroId: cuenta.tercero_id, canalId: cuenta.canal_id, modulo: "CAJA", monedaId: monedaEntrega!.id, usarExistente: true })
        : ((await getCuentasCorrientes({ terceroId: cuenta.tercero_id })).find((c) => c.modulo === cuenta.modulo && c.moneda_id === monedaEntrega!.id) ??
          (await crearCuentaCorriente({
            terceroId: cuenta.tercero_id,
            canalId: cuenta.canal_id,
            modulo: cuenta.modulo,
            monedaId: monedaEntrega!.id,
            ...(cuenta.grupo_cobro ? { grupoCobro: cuenta.grupo_cobro } : {}),
            // se dividió: la cuenta nueva queda con esa tasa, como un cliente que se trabaja dividiendo
            ...(escrito.enCobro && monedaCantidad && nTasa ? { monedaCobroId: monedaCantidad.id, tasaCobro: nTasa } : {}),
          })));
      otraCuentaId = destino.id;
      return registrarMovimientoCC({ ...datos, cuentaId: destino.id, canalId: destino.canal_id, monedaId: destino.moneda_id });
    });
    cola.current = turno.catch(() => {});
    try {
      const creado = await turno;
      if (!enConfirmaciones) aprenderTextos(escrito.referencia, escrito.persona);
      ultimoAgregado.current = {
        clave: claveRepetida,
        cuando: Date.now(),
        parecido: {
          id: creado.movimiento.id,
          transferencia_id: null,
          fecha: new Date().toISOString(),
          descripcion: datos.descripcion,
          monto: montoConSigno,
          moneda_codigo: codigoMonto,
          referencia: "",
          tiene_comprobante: adjuntas.length > 0,
          exacta: false,
          bloquea: false,
          tercero_nombre: cuenta.tercero_nombre,
          canal_nombre: medioMov.nombre,
          registrado_por: null,
        },
      };
      // pagada por otro método: se le paga ya, desde la cuenta de la empresa elegida (no pasa a taquilla)
      let pagadaPor: string | null = null;
      if (pagarCon) {
        try {
          await pagarConfirmacionOtroMetodo(creado.movimiento.id, pagarCon.cajaId!, pagarCon.bolivares ? (pagarCon.envio ?? "P2P") : undefined);
          pagadaPor = pagarCon.nombre;
        } catch (e) {
          setError(`La confirmación quedó registrada, pero no se pudo pagar por ${pagarCon.nombre} (${e instanceof ApiError ? e.message : "error de conexión"}): quedó para pagar en taquilla.`);
        }
      }
      // una parte por banco: sale ya de esa cuenta y la taquilla ve solo lo que falta
      let parcial: { banco: string; pagado: string; falta: string } | null = null;
      if (pagarParte && nParte) {
        try {
          const r = await pagarParteConfirmacion(creado.movimiento.id, pagarParte.cajaId!, nParte);
          parcial = { banco: pagarParte.nombre, pagado: nParte, falta: r.falta };
        } catch (e) {
          setError(`La confirmación quedó registrada, pero no se pudo pagar la parte por ${pagarParte.nombre} (${e instanceof ApiError ? e.message : "error de conexión"}): quedó entera para pagar en taquilla.`);
        }
      }
      // la tasa queda guardada apenas se registra el movimiento, sin esperar a que suba la imagen
      if (tasaQueQueda) await guardarTasaHabitual(cuenta.id, tasaQueQueda).catch(() => {});
      // la imagen del comprobante queda guardada con el movimiento; si no sube, el movimiento igual quedó
      // (varias capturas quedan en una sola imagen, una debajo de la otra)
      if (adjuntas.length) {
        await unirImagenes(adjuntas)
          .then((imagen) => subirComprobanteMovimiento(creado.movimiento.id, imagen))
          .catch((e) =>
            setError(`El movimiento se guardó, pero la imagen del comprobante no: ${(e as Error).message}`)
          );
      }
      // si no tiene permiso para cambiarla, la tasa de la cuenta queda como estaba
      if (tasaCobroNueva) await configurarCobroCuenta(cuenta.id, tasaCobroNueva).catch(() => {});
      cargarRecientes();
      // operación con comisión descontada: el aviso lleva lo que el cliente envió en total y el %
      const envio = esPorcentaje && comisionDescuenta && nCantidad && nEscrita ? { enviado: sinSigno(nCantidad), comision: nEscrita } : {};
      if (otraCuentaId !== null) {
        // quedó en la otra cuenta del cliente: se abre esa, que es donde está el movimiento (y desde ahí se le avisa)
        onGuardado();
        onOtraCuenta?.(otraCuentaId);
        return;
      }
      onGuardado(
        datos.estadoConfirmacion === "EN_PROCESO"
          ? { id: creado.movimiento.id, monto: montoConSigno.replace(/^-/, ""), descripcion: datos.descripcion, sentido: "proceso", ...envio }
          : enConfirmaciones
          ? {
              id: creado.movimiento.id,
              monto: montoConSigno.replace(/^-/, ""),
              descripcion: datos.descripcion,
              sentido: datos.tipo === "ABONO" ? "recibe" : "retiro",
              ...(pagadaPor ? { porRetirar: "0" } : parcial ? { porRetirar: parcial.falta } : {}),
              ...envio,
              // pagada en el momento: el aviso dice por dónde se le pagó
              ...(pagadaPor
                ? {
                    texto: avisoDePagada(
                      escrito.mtcn.replace(/\D/g, "").length >= 6 ? `MTCN ${escrito.mtcn.replace(/\D/g, "")}` : codigosDeReferencia(escrito.persona).join(" / "),
                      dineroEn(montoConSigno.replace(/^-/, ""), codigoMonto),
                      pagadaPor
                    ),
                  }
                : parcial
                  ? {
                      texto: avisoDePagoParcial(
                        escrito.mtcn.replace(/\D/g, "").length >= 6 ? `MTCN ${escrito.mtcn.replace(/\D/g, "")}` : codigosDeReferencia(escrito.persona).join(" / "),
                        dineroEn(montoConSigno.replace(/^-/, ""), codigoMonto),
                        dineroEn(parcial.pagado, codigoMonto),
                        parcial.banco,
                        dineroEn(parcial.falta, codigoMonto)
                      ),
                    }
                  : {}),
            }
          : datos.tipo === "ABONO" || /^\s*(abono|pago)/i.test(datos.descripcion)
            ? { monto: montoConSigno.replace(/^-/, ""), descripcion: datos.descripcion, ...envio }
            : undefined
      );
    } catch (err) {
      const mensaje = err instanceof ApiError ? err.message : "No se pudo guardar el movimiento.";
      setError(`"${escrito.referencia.trim() || referenciaFinal}" no se guardó: ${mensaje}`);
      setAbierta(true);
      if ((refInput.current?.value ?? "") === referenciaPuesta) {
        setReferencia(escrito.referencia);
        setPersona(escrito.persona);
        setCuentaDestino(escrito.cuentaDestino);
        setMtcn(escrito.mtcn);
        setConfirmada(escrito.confirmada);
        setCantidad(escrito.cantidad);
        setTasa(escrito.tasa);
        setMontoDirecto(escrito.montoDirecto);
        setResta(escrito.resta);
        setEsPorcentaje(escrito.esPorcentaje);
        setEnCobro(escrito.enCobro);
        setEntregaEn(escrito.entregaEn);
        setEsFactura(escrito.esFactura);
        setModoAbono(escrito.modoAbono);
        parRegla.current = `${delMedio}|${escrito.entregaEn}`;
        setMonedaMov(escritoMoneda.monedaMov);
        setRecibeEn(escritoMoneda.recibeEn);
      }
    } finally {
      pendientes.current--;
      if (pendientes.current === 0) setEnviando(false);
    }
  }

  return (
    <>
    <button type="button" className="cc-fab" onClick={() => setAbierta(true)}>
      <Plus size={18} /> Nuevo movimiento
    </button>
    {abierta && <div className="cc-velo" onClick={() => setAbierta(false)} />}
    {verificacion && <VerificarMontosModal verificacion={verificacion} />}
    {preguntaCuenta && <CuentaDesconocidaModal cuentas={preguntaCuenta.cuentas} onResponder={preguntaCuenta.resolver} />}
    {capturaParecida.modal}
    {preguntaMoneda && (
      <Modal titulo={`¿En qué moneda se lleva ${cuenta.tercero_nombre}?`} onCerrar={() => responderMoneda(null)}>
        <div className="cc-unir-modal">
          <p>
            Su cuenta está en <b>{cuenta.moneda_codigo}</b> y este movimiento queda en <b>{preguntaMoneda.codigo}</b>.
          </p>
          <div className="cc-elegir-moneda">
            <button type="button" className="cc-opcion-moneda recomendada" onClick={() => responderMoneda("una")}>
              <b>Llevar su cuenta en {preguntaMoneda.codigo}</b>
              <small>
                Una sola cuenta. Lo que ya tiene anotado (saldo {dineroEn(cuenta.saldo_actual, cuenta.moneda_codigo)}) queda tal cual, ahora en {preguntaMoneda.codigo}: elegilo si eso ya
                está en {preguntaMoneda.codigo === "USD" ? "dólares" : preguntaMoneda.codigo}.
              </small>
            </button>
            <button type="button" className="cc-opcion-moneda" onClick={() => responderMoneda("otra")}>
              <b>Abrirle otra cuenta en {preguntaMoneda.codigo}</b>
              <small>Queda aparte: el cliente tendrá dos cuentas, una en {cuenta.moneda_codigo} y otra en {preguntaMoneda.codigo}.</small>
            </button>
          </div>
          <div className="cc-form-acciones">
            <button type="button" className="cc-btn-secundario" onClick={() => responderMoneda(null)}>
              Cancelar
            </button>
          </div>
        </div>
      </Modal>
    )}
    {arrastrando && !varias && (
      <div className="cc-soltar-aqui" aria-hidden="true">
        <Camera size={28} />
        Soltá la imagen del comprobante
      </div>
    )}
    <form className={`cc-nueva ${abierta ? "abierta" : ""}`} onSubmit={guardar}>
      <div className="cc-nueva-titulo">
        {modoAbono ? "Nuevo abono" : "Nuevo movimiento"}
        <label className={`cc-leer-comprobante ${leyendo ? "leyendo" : ""}`}>
          <Camera size={15} /> {leyendo ? "Leyendo la imagen…" : "Cargar o pegar comprobante"}
          <input
            type="file"
            title="Elegí la imagen, o pegala con Ctrl+V en cualquier parte de la pantalla"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={leyendo}
            onChange={(e) => {
              void cargarComprobantes([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
        <button type="button" className="cc-cerrar-panel" onClick={() => setAbierta(false)} aria-label="Cerrar">
          <X size={18} />
        </button>
      </div>
      {/* Confirmaciones: con qué medio entra este movimiento. El cliente es el mismo aunque cambie de medio. */}
      {enConfirmaciones && medios.length > 0 && onElegirMedio ? (
        <div className="cc-medio-mov-elegir">
          <span>Medio de este movimiento</span>
          <div className="cc-chips" role="radiogroup" aria-label="Medio de este movimiento">
            {/* el medio con que se registró el cliente va primero; los demás, para registrarle una operación por otro medio */}
            <button
              type="button"
              role="radio"
              aria-checked={!medioCambiado}
              className={!medioCambiado ? "activo" : ""}
              onClick={() => {
                metodoAplicado.current = null;
                onElegirMedio("");
              }}
            >
              {nombreDeMedio(cuenta.canal_nombre) || "Medio del cliente"}
            </button>
            {medios
              .filter((m) => m.id !== cuenta.canal_id)
              .map((m) => (
                <button
                  type="button"
                  key={m.id}
                  role="radio"
                  aria-checked={medioMov.id === m.id}
                  className={medioMov.id === m.id ? "activo" : ""}
                  onClick={() => {
                    metodoAplicado.current = null;
                    onElegirMedio(m.id);
                  }}
                >
                  {nombreDeMedio(m.nombre)}
                </button>
              ))}
          </div>
        </div>
      ) : (
        enConfirmaciones &&
        medioMov.nombre !== "SIN_BANCO" && (
          <p className={`cc-medio-mov ${medioCambiado ? "cambiado" : ""}`}>
            Medio de este movimiento: <strong>{medioDelCliente}</strong>
            {medioCambiado ? " (elegido arriba)" : " · para registrarlo por otro medio, elegilo en los botones de arriba"}
          </p>
        )
      )}
      {!enConfirmaciones && monedas.length > 0 && (
        <div className={`cc-moneda-mov ${movEnOtraMoneda || otraMoneda ? "otra" : ""}`}>
          <div className="cc-atajos-moneda" role="group" aria-label="Atajos de moneda">
            <button
              type="button"
              className={`abono ${modoAbono ? "activo" : ""}`}
              onClick={usarAbono}
              aria-pressed={modoAbono}
              title={`Ingreso en ${cuenta.moneda_codigo} (la moneda de la cuenta), sin tasa: el monto del abono y su descripción`}
            >
              Abono
            </button>
            {ATAJOS_MONEDA.filter((a) => monedas.some((m) => m.codigo === a.codigo)).map((a) => (
              <button
                key={a.texto}
                type="button"
                className={!modoAbono && monedaMov === a.codigo && monedaDeReferencia(referencia) === a.codigo && (a.descripcion ? /zelle/i.test(referencia) : !/zelle/i.test(referencia)) ? "activo" : ""}
                onClick={() => usarAtajoMoneda(a)}
                title={`Moneda ${a.codigo} y referencia "${a.referencia(!resta)}"`}
              >
                {a.texto}
              </button>
            ))}
          </div>
          {modoAbono ? (
            <div className="cc-abono-en" role="group" aria-label="Moneda en que abonó">
              <span>Abonó en</span>
              {[...monedas]
                .sort((a, b) => Number(b.codigo === cuenta.moneda_codigo) - Number(a.codigo === cuenta.moneda_codigo))
                .map((m) => {
                  const nombre = NOMBRE_MONEDA[m.codigo] ?? m.codigo;
                  return (
                    <button key={m.id} type="button" className={monedaMov === m.codigo ? "activo" : ""} aria-pressed={monedaMov === m.codigo} onClick={() => abonarEn(m.codigo)}>
                      {nombre.charAt(0).toUpperCase() + nombre.slice(1)}
                      {m.codigo === cuenta.moneda_codigo ? " · la de la cuenta" : ""}
                    </button>
                  );
                })}
            </div>
          ) : (
            <label>
              Moneda de este movimiento
              <select value={monedaMov} onChange={(e) => elegirMonedaMov(e.target.value)} aria-label="Moneda en la que llega este movimiento">
                {monedas.map((m) => (
                  <option key={m.id} value={m.codigo}>
                    {m.nombre} ({m.codigo})
                    {m.codigo === cuenta.moneda_codigo ? " · la de la cuenta" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {/* el abono queda siempre en la moneda de la cuenta */}
          {!modoAbono && (
            <label>
              Moneda a recibir
              <select value={recibeEn} onChange={(e) => setRecibeEn(e.target.value)} aria-label="Moneda en la que queda el total para el cliente">
                {monedas.map((m) => (
                  <option key={m.id} value={m.codigo}>
                    {m.nombre} ({m.codigo})
                    {m.codigo === cuenta.moneda_codigo ? " · la de la cuenta" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {abonoDirecto && (
            <p className="cc-moneda-mov-nota abono">
              Abono en <b>{codigoMonto}</b>, la moneda de la cuenta: va directo, sin tasa, y se resta de lo que debe. Si abonó en otra moneda, elegila en <i>Abonó en</i> y se convierte.
            </p>
          )}
          {modoAbono && convierte && (
            <p className="cc-moneda-mov-nota abono">
              Abona en <b>{NOMBRE_MONEDA[monedaMov] ?? monedaMov}</b>: se pasa a <b>{codigoMonto}</b> (la moneda de la cuenta) {enCobro ? "dividiendo por" : "multiplicando por"} la tasa, y eso se le descuenta.
              {nCantidad && nTasa && monto && (
                <>
                  {" "}
                  <b className="cc-abono-cuenta">
                    {formatearMonto(sinSigno(nCantidad))} {monedaMov} {enCobro ? "÷" : "×"} {formatearMonto(nTasa)} = {formatearMonto(monto)} {codigoMonto}
                  </b>
                </>
              )}
            </p>
          )}
          {!modoAbono && (convierte || otraMoneda) && (
            <p className="cc-moneda-mov-nota">
              {convierte ? (
                <>
                  Poné la cantidad en <b>{monedaMov}</b> y la tasa (× o <i>Dividir ÷</i>): el total queda en <b>{codigoMonto}</b>.
                </>
              ) : (
                <>
                  Queda en <b>{codigoMonto}</b>, sin convertir.
                </>
              )}{" "}
              {otraMoneda
                ? `Va a la cuenta en ${codigoMonto} de ${cuenta.tercero_nombre} (se le abre sola si no la tiene). Esta hoja en ${cuenta.moneda_codigo} no cambia.`
                : "Entra a esta misma hoja."}
            </p>
          )}
        </div>
      )}
      {enConfirmaciones && !repartido && (
        <label className="cc-reparto-check" title="El cliente mandó el dinero en varias transferencias: cada una con su monto, su tasa o comisión y su captura">
          <input
            type="checkbox"
            checked={varias}
            onChange={(e) => {
              setVarias(e.target.checked);
              // la primera fila arranca con la tasa o comisión que estaba puesta
              if (e.target.checked) {
                setTransferencias([transferenciaVacia()]);
                // la comisión o la tasa arranca con la que estaba puesta
                setFormulaVarias(esPorcentaje ? "%" : enCobro ? "÷" : "x");
                setValorVarias(tasa);
              }
            }}
          />
          Varias transferencias
        </label>
      )}
      {enConfirmaciones && varias && (
        <VariasTransferencias
          llega={codigoLlega}
          queda={codigoMonto}
          filas={transferencias}
          onCambio={setTransferencias}
          formula={formulaVarias}
          onFormula={setFormulaVarias}
          valor={valorVarias}
          onValor={setValorVarias}
          incluida={incluidaVarias}
          onIncluida={setIncluidaVarias}
          meta={metaVarias}
          onMeta={setMetaVarias}
          previo={previoPagar}
          destino={resta ? "caja" : destinoVarias}
          onDestino={resta ? undefined : setDestinoVarias}
          repetidas={repetidasVarias}
          cargando={cargandoVarias || ocupado}
          textoBoton={!resta && pago.modo === "otro" && pago.nombre ? `Enviar y pagar por ${pago.nombre}` : !resta ? "Enviar a caja" : "Enviar"}
          onCargar={() => void cargarVarias()}
        />
      )}
      {enConfirmaciones && !varias && (
        <label className="cc-reparto-check" title="El cliente quiere lo que envió repartido: una parte en pesos, otra en bolívares, etc.">
          <input type="checkbox" checked={repartido} onChange={(e) => setRepartido(e.target.checked)} />
          Pago repartido en varias monedas
        </label>
      )}
      {enConfirmaciones && repartido && (
        <RepartoMonedas llega={codigoLlega} monedas={monedas} partes={partes} totalEnviado={nCantidad ? sinSigno(nCantidad) : null} onCambio={setPartes} conPago={!resta} />
      )}
      {enConfirmaciones && !resta && !repartido && <PagoConfirmacion valor={pago} onCambio={setPago} medioNombre={medioMov.nombre} total={varias ? null : monto} codigo={codigoMonto} />}
      {puedeElegirEntrega && !repartido && (
        <label className={`cc-entrega-en ${otraMoneda ? "otra" : ""}`}>
          ¿Qué moneda quiere el cliente? Se entrega en
          <select value={entregaEn} onChange={(e) => setEntregaEn(e.target.value)} aria-label="Moneda en la que se le entrega al cliente">
            {monedas.map((m) => (
              <option key={m.id} value={m.codigo}>
                {m.nombre} ({m.codigo})
              </option>
            ))}
            {!monedas.some((m) => m.codigo === entregaEn) && <option value={entregaEn}>{entregaEn}</option>}
          </select>
          <small>
            {otraMoneda
              ? `El total queda en ${entregaEn}, en la cuenta en ${entregaEn} de ${cuenta.tercero_nombre} (se le abre sola si no la tiene). Al agregar se abre esa hoja.`
              : `Está registrado en ${cuenta.moneda_codigo}, pero puede pedir otra: elegila acá y la cuenta (× tasa o ÷ dividir) queda en esa moneda.`}
          </small>
          {notaRegla && <b className="cc-entrega-regla">{notaRegla}</b>}
        </label>
      )}
      {enConfirmaciones && !repartido && formulaRegla === "comision" && (
        <label className="cc-reparto-check" title="Por Bancolombia, el pago de una factura no lleva comisión">
          <input
            type="checkbox"
            checked={esFactura}
            onChange={(e) => {
              setEsFactura(e.target.checked);
              if (e.target.checked) alCambiarReferencia(REFERENCIA_FACTURA);
              else if (referencia === REFERENCIA_FACTURA) alCambiarReferencia("");
              setPedidoRegla((n) => n + 1);
            }}
          />
          Pago de factura (sin comisión)
        </label>
      )}
      <div className={`cc-nueva-campos ${abonoDirecto ? "abono" : ""}`}>
        <label className="cc-c-fecha">
          Fecha
          <input type="date" value={fecha} max={hoyBogota()} onChange={(e) => setFecha(e.target.value)} />
        </label>
        <label className="cc-c-ref">
          {/* En Confirmaciones este casillero es la operación (se arma sola si queda vacío); la referencia de la transferencia va en el de al lado */}
          {enConfirmaciones ? "Operación" : "Referencia"}
          <input
            ref={refInput}
            list="cc-referencias"
            value={referencia}
            onChange={(e) => alCambiarReferencia(e.target.value)}
            placeholder={enConfirmaciones ? `${operacionPorDefecto} (se pone sola)` : "Escribe la referencia (queda para la próxima)"}
            autoComplete="off"
          />
          <datalist id="cc-referencias">
            {(enConfirmaciones ? OPERACIONES_CONFIRMACIONES : [...new Set([...referencias, ...textos.referencias])]).map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </label>
        {pidePersona && (
          <label className="cc-c-persona">
            {enConfirmaciones
              ? "Referencia de la transferencia y quién envió (si se deja vacía, se genera una)"
              : modoAbono
                ? "Descripción del abono"
                : `Descripción${personaObligatoria ? " (quién envió)" : ""}`}
            <input
              value={persona}
              onChange={(e) => setPersona(e.target.value)}
              list={enConfirmaciones ? undefined : "cc-descripciones"}
              placeholder={
                enConfirmaciones ? "Número de referencia, y el nombre de quien envió" : modoAbono ? "Efectivo, Nequi, Bancolombia, quién pagó…" : "Bancolombia, Zelle, nombre de quien envió…"
              }
              autoComplete="off"
            />
            {!enConfirmaciones && (
              <datalist id="cc-descripciones">
                {textos.descripciones.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            )}
            {repetido && <small className="cc-repetido">{avisoRepetido(repetido)}</small>}
          </label>
        )}
        {esWestern && (
          <label className="cc-c-mtcn">
            MTCN (referencia de Western Union)
            <input value={mtcn} onChange={(e) => setMtcn(e.target.value)} inputMode="numeric" placeholder="10 dígitos" autoComplete="off" />
          </label>
        )}
        {enConfirmaciones && (
          <label className="cc-c-destino">
            Cuenta a la que se pagó (opcional)
            <input value={cuentaDestino} onChange={(e) => setCuentaDestino(e.target.value)} placeholder="ej. Bancolombia ahorros 1234, Nequi 300…" autoComplete="off" maxLength={120} />
          </label>
        )}
        <div className="cc-c-signo" role="group" aria-label={enConfirmaciones ? "Compra o venta" : "Egreso o ingreso"}>
          <button
            type="button"
            className={!resta ? "activo suma" : ""}
            onClick={() => {
              setResta(false);
              salirDeAbono(true);
            }}
            aria-pressed={!resta}
            title={enConfirmaciones ? "Le compramos al cliente: nos resta pesos o dólares" : "Egreso: le dimos o vendimos al cliente, suma a lo que debe"}
          >
            {enConfirmaciones ? "Compra" : "Egreso"}
          </button>
          <button
            type="button"
            className={resta ? "activo resta" : ""}
            onClick={() => setResta(true)}
            aria-pressed={resta}
            title={enConfirmaciones ? "Le vendemos al cliente: nos aumenta el saldo en pesos" : "Ingreso: el cliente nos paga o abona, resta de lo que debe"}
          >
            {enConfirmaciones ? "Venta" : "Ingreso"}
          </button>
        </div>
        {/* abono en la moneda de la cuenta: sin cantidad ni tasa, solo el monto */}
        {!abonoDirecto && (
        <>
        <label className="cc-c-num">
          {enCobro ? `Cantidad en ${codigoDivision}` : movEnOtraMoneda || convierte ? `Cantidad en ${NOMBRE_MONEDA[monedaMov] ?? monedaMov}` : "Cantidad"}
          <input value={cantidad} onChange={(e) => setCantidad(e.target.value)} inputMode="decimal" placeholder="700.000" autoComplete="off" />
          <small>{nCantidad ? formatearMonto(sinSigno(nCantidad)) : " "}</small>
        </label>
        <span className="cc-operador" aria-hidden="true">
          {enCobro ? "÷" : "×"}
        </span>
        <div className="cc-c-num corto">
          <div className="cc-modo-tasa" role="group" aria-label="Tasa o comisión en porcentaje">
            <button
              type="button"
              className={!esPorcentaje && !enCobro ? "activo" : ""}
              onClick={() => {
                setEsPorcentaje(false);
                setEnCobro(false);
                if (esPorcentaje || enCobro) setTasa(tasaPuesta);
              }}
              aria-pressed={!esPorcentaje && !enCobro}
            >
              Tasa
            </button>
            <button
              type="button"
              className={esPorcentaje ? "activo" : ""}
              onClick={() => {
                setEnCobro(false);
                activarPorcentaje();
              }}
              aria-pressed={esPorcentaje}
            >
              Comisión %
            </button>
            {codigoDivision && (
              <button
                type="button"
                className={enCobro ? "activo" : ""}
                onClick={activarCobro}
                aria-pressed={enCobro}
                title={`Lo que llega en ${codigoDivision} se divide por la tasa y queda en ${codigoMonto}`}
              >
                Dividir ÷
              </button>
            )}
          </div>
          <input
            value={exonerado ? "0" : tasa}
            disabled={exonerado}
            onChange={(e) => setTasa(e.target.value)}
            inputMode="decimal"
            placeholder={esPorcentaje ? "3 (%)" : "3,2"}
            autoComplete="off"
            aria-label={esPorcentaje ? "Porcentaje de comisión" : "Tasa"}
            className={tasaVinculada ? "td-tasa-tablero" : undefined}
          />
          {tasaVinculada ? <MarcaTablero sugerencia={tasaVinculada} /> : <small>{nEscrita ? `${formatearMonto(nEscrita)}${esPorcentaje ? "%" : ""}` : " "}</small>}
        </div>
        <span className="cc-operador" aria-hidden="true">
          =
        </span>
        </>
        )}
        <label className="cc-c-num monto">
          {abonoDirecto ? `Monto del abono (${codigoMonto})` : modoAbono ? `Se abona en ${codigoMonto}` : "Monto"}
          {conTasa ? (
            <output className={`cc-resultado ${resta ? "cc-neg" : ""}`}>{monto ? `${resta ? "- " : ""}${simbolo}${formatearMonto(monto)}${otraMoneda ? ` ${codigoMonto}` : ""}` : "—"}</output>
          ) : (
            <input
              value={montoDirecto}
              onChange={(e) => setMontoDirecto(e.target.value)}
              inputMode="decimal"
              placeholder={abonoDirecto ? "700.000" : "sin tasa: monto directo"}
              autoComplete="off"
            />
          )}
          <small>{!conTasa && nDirecto ? `${resta ? "- " : ""}${simbolo}${formatearMonto(sinSigno(nDirecto))}` : " "}</small>
        </label>
        <button type="submit" className="cc-guardar" disabled={ocupado} aria-busy={ocupado}>
          {ocupado ? (
            <>
              <Loader2 size={15} className="cc-girando" /> Guardando…
            </>
          ) : (
            "Agregar"
          )}
        </button>
      </div>

      {avisoLectura && metodoDetectado && <p className="cc-metodo-detectado">Aquí fue un pago por {metodoDetectado}</p>}
      {avisoLectura && <p className="cc-aviso-lectura">{avisoLectura}</p>}
      {enConfirmaciones && bancoCapture && !conCaja && (
        <p className="cc-banco-capture">
          <Landmark size={15} />
          <span>
            {bancoCapture.rol === "destino" ? "Llegó a" : "Salió de"} <b>{bancoCapture.nombre}</b> ({bancoCapture.dato}):{" "}
            {montoBanco ? (
              <>
                al agregar {bancoCapture.rol === "destino" ? "entran" : "salen"} <b>{dineroEn(montoBanco, monedaBanco!)}</b> en Capital de giros.
              </>
            ) : (
              <>se alimenta cuando el monto esté en {monedaBanco}.</>
            )}
          </span>
          <button type="button" onClick={() => setBancoCapture(null)} title="No mover esa cuenta con este movimiento">
            No alimentar
          </button>
        </p>
      )}
      {/* no se reconoció el método de la captura: se elige y se aplica su medio y su comisión */}
      {preguntaMetodo && (
        <div className="cc-pregunta-metodo" role="group" aria-label="Método de pago de la captura">
          <span>No reconocí el método de esta captura. ¿Por dónde llegó?</span>
          <div className="cc-chips">
            {METODOS.map((m) => (
              <button
                key={m.clave}
                type="button"
                onClick={() => {
                  const texto = aplicarMetodo(m.clave, preguntaMetodo.total, preguntaMetodo.referencia);
                  setMetodoDetectado(m.nombre);
                  alCambiarReferencia(referenciaDelMetodo(m.clave));
                  setAvisoLectura((a) => `${texto}. ${a ?? ""}`.trim());
                }}
              >
                {m.nombre}
              </button>
            ))}
            <button type="button" className="cc-pregunta-otro" onClick={() => setPreguntaMetodo(null)}>
              Otro (lo elijo yo)
            </button>
          </div>
        </div>
      )}
      {imagenesAdjuntas.length > 0 && (
        <p className="cc-imagen-adjunta">
          <IconoImagen size={14} />{" "}
          {imagenesAdjuntas.length === 1
            ? "Imagen del comprobante lista: se guarda con el movimiento. Si mandó el monto en varias transferencias, cargá o pegá las otras capturas y se suman."
            : `${imagenesAdjuntas.length} capturas cargadas: los montos están sumados y se guardan juntas con el movimiento.`}
          <button
            type="button"
            onClick={() => {
              setImagenesAdjuntas([]);
              setCapturasDudosas(0);
            }}
          >
            Quitar
          </button>
        </p>
      )}
      {/* Discreto: familiar o amigo al que no se le cobra comisión en este movimiento */}
      {comisionDescuenta && esPorcentaje && !esFactura && (
        <label className="cc-sin-comision">
          <input type="checkbox" checked={sinComision} onChange={(e) => setSinComision(e.target.checked)} />
          Familiar o amigo: sin comisión{sinComision ? " (recibe lo mismo que envió)" : ""}
        </label>
      )}
      {comisionDescuenta && esPorcentaje && nEscrita && /[1-9]/.test(nEscrita) && !exonerado && (
        <label className="cc-check cc-mantener-tasa">
          <input type="checkbox" checked={comisionIncluida} onChange={(e) => setComisionIncluida(e.target.checked)} />
          Lo enviado ya trae el {formatearMonto(nEscrita)}% sumado
          <small>
            {montoSiIncluida
              ? `Marcalo si mandó el monto con la comisión encima: recibe ${simbolo}${formatearMonto(montoSiIncluida)} y queda registrado lo que envió.`
              : "Ej.: mandó 10.600 = 10.000 + 6%. Recibe 10.000 y queda registrado que envió 10.600."}
          </small>
        </label>
      )}
      {tasaModificada && (
        <label className="cc-check cc-mantener-tasa">
          <input type="checkbox" checked={mantenerTasa} onChange={(e) => setMantenerTasa(e.target.checked)} />
          Mantener {formatearMonto(nEscrita!)} como la tasa de esta cuenta
          {tasaPuesta && <small>{mantenerTasa ? `Desmarcalo si es solo por esta vez (volvería a ${tasaPuesta}).` : `Después de este movimiento vuelve a ${tasaPuesta}.`}</small>}
        </label>
      )}
      {(() => {
        // En modo cobro la última es la tasa de la cuenta; en comisión, los porcentajes; si no, las tasas
        const lista = esPorcentaje ? recientes.porcentajes : enCobro && cuenta.tasa_cobro ? [...new Set([cuenta.tasa_cobro, ...recientes.tasas])].slice(0, 5) : recientes.tasas;
        if (lista.length === 0) return null;
        return (
          <div className="cc-recientes">
            <span>{esPorcentaje ? "Últimas comisiones" : "Últimas tasas"}</span>
            {lista.map((v, i) => {
              const escrita = formatearMonto(v);
              return (
                <button key={v} type="button" className={tasa.trim() === escrita ? "activo" : ""} onClick={() => setTasa(escrita)} title={i === 0 ? "La última usada" : undefined}>
                  {escrita}{esPorcentaje ? "%" : ""}
                </button>
              );
            })}
          </div>
        );
      })()}

      {/* la tasa del día que aplica: se toca y se pone (si se quiere otra, se escribe) */}
      {!exonerado && !enCobro && (
        <ChipsTasaDelDia
          sugerencias={sugerencias.filter((s) => s.porcentaje === esPorcentaje)}
          actual={tasa}
          onElegir={(s) => setTasa(s.valor)}
        />
      )}
      {propuesta && yo && (
        <AvisoGuardarTasa
          usuarioId={yo.id}
          propuesta={propuesta}
          onListo={(t) => {
            setPropuesta(null);
            if (t) avisarTasa(t);
          }}
        />
      )}
      {avisoTasa && <p className="cc-aviso-lectura">{avisoTasa}</p>}

      {llevaConfirmacion && (
        <label className={`cc-check cc-confirmada ${confirmada ? "si" : ""}`}>
          <input type="checkbox" checked={confirmada} onChange={(e) => setConfirmada(e.target.checked)} />
          La transferencia ya está confirmada
          <small>{confirmada ? "Entra ya confirmada y pasa a Taquilla para pagarse." : "Sin marcar, queda pendiente: se confirma después, acá o en Taquilla."}</small>
        </label>
      )}
      <div className="cc-nueva-pie">
        {enviando && <span className="cc-guardando">Guardando…</span>}
        {enCobro && monto && nCantidad && nEscrita && (
          <span className="cc-explica-comision">
            {formatearMonto(sinSigno(nCantidad))} {codigoDivision} ÷ {formatearMonto(nEscrita)} ={" "}
            <strong>
              {simbolo}
              {formatearMonto(monto)} {codigoMonto}
            </strong>{" "}
            en la contabilidad
          </span>
        )}
        {esPorcentaje && monto && nCantidad && nEscrita && (
          <span className="cc-explica-comision">
            {incluida ? (
              <>
                {simbolo}
                {formatearMonto(sinSigno(nCantidad))} ya trae el {formatearMonto(nEscrita)}% sumado ={" "}
              </>
            ) : comisionDescuenta ? (
              <>
                {simbolo}
                {formatearMonto(sinSigno(nCantidad))} {exonerado ? `sin comisión (${esFactura ? "pago de factura" : "familiar o amigo"})` : `− ${formatearMonto(nEscrita)}% de comisión`} ={" "}
              </>
            ) : (
              <>
                Comisión: el {formatearMonto(nEscrita)}% de {simbolo}
                {formatearMonto(sinSigno(nCantidad))} ={" "}
              </>
            )}
            <strong>{simbolo}{formatearMonto(monto)}</strong>
          </span>
        )}
        {totalNuevo && (
          <span className="cc-total-nuevo">
            El total quedaría en{" "}
            <strong>
              <Monto valor={totalNuevo} simbolo={simbolo} />
            </strong>
          </span>
        )}
      </div>
      {error && <p className="cc-form-error">{error}</p>}
    </form>
    </>
  );
}
