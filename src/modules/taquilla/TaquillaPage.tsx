import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { CheckCircle2, HandCoins, History, Image as IconoImagen, Landmark, Lock, LockOpen, Search, ShieldCheck, Wallet } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { Header } from "../../components/common/Header";
import { MiDiaHoy } from "../rendimiento/MiDiaHoy";
import { Modal } from "../../components/common/Modal";
import { Paginador, usePagina } from "../../components/common/Paginador";
import { ApiError } from "../../api/client";
import { getUrlComprobante } from "../../api/cuentasCorrientes.api";
import {
  abrirCajaTaquilla,
  cerrarCajaTaquilla,
  buscarSolicitudesPagadas,
  confirmarSolicitudTaquilla,
  getTaquilla,
  moverCajaTaquilla,
  moverConCajaFuerte,
  pagarSolicitud,
  type CodigoTaquilla,
  type MedioTaquilla,
  textoMedio,
  type NumeroTaquilla,
  usarTaquilla,
  type MontosPorMoneda,
  type QuienRetira,
  type SaldoTaquilla,
  type SolicitudTaquilla,
  type Taquilla,
} from "../../api/taquilla.api";
import { formatearMonto, leerNumero, pctDeComision, sumarDecimales } from "../../utils/montos";
import "../cuentasCorrientes/cuentasCorrientes.css";
import { OperacionesTaquilla } from "./OperacionesTaquilla";
import { HistorialTaquilla, type Pestana } from "./HistorialTaquilla";
import { usePedido } from "../../hooks/usePedido";
import { textoConfirmada } from "./textoConfirmada";
import { CuentasCorrientesPage } from "../cuentasCorrientes/CuentasCorrientesPage";
import { AvisoClienteModal } from "../../components/whatsapp/AvisoClienteModal";
import { mensajeParaCliente, montoParaMensaje } from "./mensajeCliente";
import { QuienRetiraModal } from "./QuienRetiraModal";
import { DeudasTaquillaModal } from "./DeudasTaquillaModal";
import "./taquilla.css";

const NOMBRE_MONEDA: Record<string, string> = { COP: "Pesos", USD: "Dólares", EUR: "Euros" };

/** Todo lo que se movió por Bancolombia u otros métodos en esta caja (no toca el efectivo): pagos de solicitudes y operaciones. */
function PagosPorMedio({ medio, taquilla, onVer, onCerrar }: { medio: "BANCOLOMBIA" | "OTROS"; taquilla: Taquilla; onVer: (s: SolicitudTaquilla) => void; onCerrar: () => void }) {
  const filas = [
    ...taquilla.pagadasHoy
      .filter((s) => s.pagado_medio === medio)
      .map((s) => ({
        clave: `s${s.id}`,
        fecha: s.pagado_en ?? s.fecha,
        tipo: "Pago de solicitud",
        descripcion: `${(s.descripcion ?? "").split(" · ")[0]}${referenciaDe(s) ? ` · Ref ${referenciaDe(s)}` : ""}`,
        cliente: s.cliente_nombre,
        por: s.pagado_por_nombre,
        monto: `− ${dinero(s.monto, s.moneda_codigo)}`,
        solicitud: s as SolicitudTaquilla | null,
      })),
    ...taquilla.operaciones
      .filter((o) => o.medio === medio && o.estado !== "ANULADA")
      .map((o) => ({
        clave: `o${o.id}`,
        fecha: o.created_at,
        tipo: `${o.tipo === "INGRESO" ? "Ingreso" : "Egreso"}${o.estado === "PENDIENTE" ? " (por confirmar)" : ""}`,
        descripcion: (o.descripcion ?? "").split("\n").filter(Boolean).join(" · ") || "—",
        cliente: o.cliente_nombre ?? "—",
        por: o.usuario_nombre,
        monto: `${o.tipo === "EGRESO" ? "− " : "+ "}${dinero(o.total, o.moneda_codigo)}`,
        solicitud: null as SolicitudTaquilla | null,
      })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha));
  const nombre = medio === "OTROS" ? "otros métodos" : "Bancolombia";
  return (
    <Modal titulo={`Movimientos por ${nombre}`} ancho="ancho" onCerrar={onCerrar}>
      <p className="tq-grupo-total">No descuentan ni suman a la caja de efectivo. {filas.length === 0 && `Todavía no hay movimientos por ${nombre} en esta caja.`}</p>
      {filas.length > 0 && (
        <div className="tq-medio-tabla">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Tipo</th>
                <th>Cliente</th>
                <th>Descripción</th>
                <th>Por</th>
                <th>Monto</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.clave} className={f.solicitud ? "tq-medio-clic" : ""} onClick={() => f.solicitud && onVer(f.solicitud)} title={f.solicitud ? "Ver todos los datos y el comprobante" : undefined}>
                  <td>{fechaHora(f.fecha)}</td>
                  <td>{f.tipo}</td>
                  <td>{f.cliente}</td>
                  <td>{f.descripcion}</td>
                  <td>{f.por ?? "—"}</td>
                  <td className="num">{f.monto}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

/** Lo que suma cada moneda en una lista de solicitudes. */
function totalesDe(lista: SolicitudTaquilla[]) {
  const t = new Map<string, string>();
  for (const s of lista) t.set(s.moneda_codigo, sumarDecimales(t.get(s.moneda_codigo) ?? "0", s.monto));
  return [...t.entries()].map(([codigo, total]) => ({ codigo, total }));
}

function dinero(monto: string, codigo: string) {
  const negativo = monto.startsWith("-");
  const numero = formatearMonto(negativo ? monto.slice(1) : monto, codigo);
  const texto = codigo === "COP" ? `$${numero}` : `${numero} ${codigo}`;
  return negativo ? `- ${texto}` : texto;
}

function fechaHora(fecha: string) {
  return new Date(fecha).toLocaleString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", hour: "numeric", minute: "2-digit" });
}

/** La referencia anotada en la solicitud: lo que va después del " · ". */
const referenciaDe = (s: SolicitudTaquilla) => (s.descripcion ?? "").split(" · ")[1] ?? "";
const porConfirmar = (s: SolicitudTaquilla) => s.estado_confirmacion === "EN_PROCESO";

/**
 * Taquilla: acá llegan todas las solicitudes de Confirmaciones para entregarle el efectivo al cliente.
 * Se trabaja con sesión de caja: se abre con tanto en pesos, dólares y euros, cada "Se pagó" descuenta,
 * y al final del día se cierra contando el efectivo para cuadrar.
 */
export function TaquillaPage({ numero = 1 }: { numero?: NumeroTaquilla }) {
  // Taquilla 1, 2 o 3: misma pantalla, cada una con su caja
  usarTaquilla(numero);
  const [taquilla, setTaquilla] = useState<Taquilla | null>(null);
  // ?buscar=: se llega ya buscando a ese cliente (desde Capital de giros, para pagarle)
  const [parametros] = useSearchParams();
  const [buscar, setBuscar] = useState(() => parametros.get("buscar") ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pagando, setPagando] = useState<number | null>(null);
  const [moviendo, setMoviendo] = useState<SaldoTaquilla | null>(null);
  const [abriendo, setAbriendo] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [detalle, setDetalle] = useState<SolicitudTaquilla | null>(null);
  // los cierres anteriores y todo lo que hizo esta taquilla (n cambia para abrirlo de nuevo en otra pestaña)
  const [historial, setHistorial] = useState<{ pestana: Pestana; n: number } | null>(null);
  // Confirmaciones dentro de taquilla: llega el cliente, transfiere y la cajera le registra la confirmación ahí mismo
  const [verConfirmaciones, setVerConfirmaciones] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setTaquilla(await getTaquilla());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  // Las solicitudes llegan desde Confirmaciones: se refresca solo para verlas aparecer
  useEffect(() => {
    void cargar();
    const t = setInterval(cargar, 20_000);
    return () => clearInterval(t);
  }, [cargar]);

  const coincide = useCallback(
    (s: SolicitudTaquilla) => {
      const texto = buscar.trim().toLowerCase();
      if (!texto) return true;
      return [s.cliente_nombre, s.cliente_telefono, s.cliente_cedula, s.descripcion, s.cliente_referencia].some((v) => (v ?? "").toLowerCase().includes(texto));
    },
    [buscar]
  );
  const pendientes = useMemo(() => (taquilla?.pendientes ?? []).filter(coincide), [taquilla, coincide]);
  const pagadas = useMemo(() => (taquilla?.pagadasHoy ?? []).filter(coincide), [taquilla, coincide]);
  const pagPagadas = usePagina(pagadas);
  // Un cliente con varias transferencias por pagar sale una sola vez; al abrirlo se ven todas
  const gruposPendientes = useMemo(() => {
    const grupos = new Map<string, SolicitudTaquilla[]>();
    for (const s of pendientes) {
      const clave = s.tercero_id ? `t${s.tercero_id}` : `n${s.cliente_nombre.trim().toLowerCase()}`;
      grupos.set(clave, [...(grupos.get(clave) ?? []), s]);
    }
    return [...grupos.entries()].map(([clave, lista]) => ({ clave, lista }));
  }, [pendientes]);
  const pagPendientes = usePagina(gruposPendientes);
  const [grupoAbierto, setGrupoAbierto] = useState<string | null>(null);
  const [verMedio, setVerMedio] = useState<"BANCOLOMBIA" | "OTROS" | null>(null);
  const grupoVisto = gruposPendientes.find((g) => g.clave === grupoAbierto && g.lista.length > 1) ?? null;
  const abierta = taquilla?.sesion.abierta ?? false;

  // Protección entre taquillas: al buscar una referencia se mira también si ya se pagó, acá o en la otra taquilla
  const [yaPagadas, setYaPagadas] = useState<SolicitudTaquilla[]>([]);
  useEffect(() => {
    const texto = buscar.trim();
    if (texto.length < 3) return setYaPagadas([]);
    let vigente = true;
    const espera = setTimeout(() => {
      buscarSolicitudesPagadas(texto)
        .then((r) => vigente && setYaPagadas(r))
        .catch(() => vigente && setYaPagadas([]));
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [buscar, taquilla]);

  // Lo que se le avisa al cliente cuando se le entrega o se le confirma: sale una ventana con el mensaje ya escrito
  const [aviso, setAviso] = useState<{ titulo: string; resumen: string; nombre: string; telefono: string | null; mensaje: string; moneda: string } | null>(null);
  const referenciaDe = (s: SolicitudTaquilla) => (s.descripcion ?? "").split(" · ")[1]?.trim() || null;

  // En efectivo descuenta de la caja; por Bancolombia no la toca (solo queda contado arriba)
  // En efectivo primero se pregunta quién retira (el cliente u otra persona, con sus datos)
  const [porRetirar, setPorRetirar] = useState<SolicitudTaquilla | null>(null);
  // Deudas y préstamos de Cuentas por Cobrar: pagó su deuda o se le prestó, en efectivo de esta caja
  const [verDeudas, setVerDeudas] = useState(false);
  const [avisoDeuda, setAvisoDeuda] = useState<string | null>(null);
  // Sofía puede llegar buscando a alguien o pidiendo una ventana (historial, pagos por medio, deudas, confirmaciones)
  usePedido(({ ver, pestana, buscar: nombre }) => {
    if (nombre) setBuscar(nombre);
    if (!ver) return;
    setHistorial(ver === "historial" ? { pestana: (pestana ?? "movimientos") as Pestana, n: Date.now() } : null);
    setVerMedio(ver === "bancolombia" ? "BANCOLOMBIA" : ver === "otros" ? "OTROS" : null);
    setGrupoAbierto(null);
    setDetalle(null);
    if (ver === "confirmaciones") setVerConfirmaciones(true);
    if (ver === "deudas") {
      if (abierta) setVerDeudas(true);
      else setError("Para Deudas y préstamos primero hay que abrir la caja.");
    }
  }, !!taquilla);
  async function pagar(s: SolicitudTaquilla, medio: MedioTaquilla = "EFECTIVO", retira?: QuienRetira | null) {
    if (medio === "EFECTIVO" && retira === undefined) return setPorRetirar(s);
    if (medio !== "EFECTIVO" && !window.confirm(`¿Se le pagó ${dinero(s.monto, s.moneda_codigo)} a ${s.cliente_nombre} ${textoMedio(medio)}? No se descuenta de la caja.`)) return;
    setPorRetirar(null);
    setPagando(s.id);
    try {
      setTaquilla(await pagarSolicitud(s.id, medio, retira ?? null));
      setDetalle(null);
      setError(null);
      setAviso({
        titulo: "Transacción entregada",
        resumen: `Se le pagó ${dinero(s.monto, s.moneda_codigo)} a ${s.cliente_nombre}${medio !== "EFECTIVO" ? ` ${textoMedio(medio)}` : " en efectivo"}${retira?.nombre ? `. Retiró ${retira.nombre}` : ""}.`,
        nombre: s.cliente_nombre,
        telefono: s.cliente_telefono,
        moneda: s.moneda_codigo,
        mensaje: mensajeParaCliente({
          nombre: s.cliente_nombre,
          que: "entregada",
          detalle: [`Monto: ${montoParaMensaje(s.monto, s.moneda_codigo)}`, medio === "EFECTIVO" ? "Entregado en efectivo" : `Pagado ${textoMedio(medio)}`],
          referencia: referenciaDe(s),
          recibe: retira?.nombre ? retira : { nombre: s.cliente_nombre, cedula: s.cliente_cedula, telefono: s.cliente_telefono },
        }),
      });
    } catch (e) {
      const mensaje = e instanceof ApiError ? e.message : "No se pudo registrar el pago.";
      setError(/saldo insuficiente/i.test(mensaje) ? `La caja de taquilla no tiene ${dinero(s.monto, s.moneda_codigo)} para pagarle a ${s.cliente_nombre}. Sumale efectivo a la caja primero.` : mensaje);
    } finally {
      setPagando(null);
    }
  }

  // El mensaje para el cliente cuando su transferencia queda confirmada (ya puede venir a retirar)
  function avisarConfirmada(s: SolicitudTaquilla) {
    setAviso({
      titulo: "Transacción confirmada",
      resumen: `La transferencia de ${s.cliente_nombre} por ${dinero(s.monto, s.moneda_codigo)} quedó confirmada.`,
      nombre: s.cliente_nombre,
      telefono: s.cliente_telefono,
      moneda: s.moneda_codigo,
      mensaje: mensajeParaCliente({ nombre: s.cliente_nombre, que: "lista", detalle: [`Monto a recibir: ${montoParaMensaje(s.monto, s.moneda_codigo)}`], referencia: referenciaDe(s), recibe: { nombre: s.cliente_nombre, cedula: s.cliente_cedula, telefono: s.cliente_telefono } }),
    });
  }

  // Western o Zelle ya verificó: se confirma acá mismo y queda lista para pagarse
  async function confirmar(s: SolicitudTaquilla) {
    if (!window.confirm(`¿Confirmar la transferencia de ${s.cliente_nombre} por ${dinero(s.monto, s.moneda_codigo)}? Queda lista para pagarse.`)) return;
    setPagando(s.id);
    try {
      await confirmarSolicitudTaquilla(s.id);
      avisarConfirmada(s);
      const nueva = await getTaquilla();
      setTaquilla(nueva);
      // el detalle abierto se actualiza: ahora muestra Se pagó
      setDetalle((d) => (d && d.id === s.id ? (nueva.pendientes.find((x) => x.id === s.id) ?? null) : d));
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "No se pudo confirmar la transferencia.");
    } finally {
      setPagando(null);
    }
  }

  const botonPagar = (s: SolicitudTaquilla) =>
    porConfirmar(s) ? (
      <button
        className="tq-confirmar"
        onClick={(e) => {
          e.stopPropagation();
          void confirmar(s);
        }}
        disabled={pagando !== null}
        title="La transferencia ya fue verificada: confirmarla para poder pagarla"
      >
        <CheckCircle2 size={18} /> {pagando === s.id ? "Confirmando…" : "Confirmar transferencia"}
      </button>
    ) : (
      <span className="tq-pagos">
        <button
          className="tq-pagar"
          onClick={(e) => {
            e.stopPropagation();
            void pagar(s);
          }}
          disabled={pagando !== null || !abierta}
          title={abierta ? "Se le entregó en efectivo: descuenta de la caja" : "Primero abrí la caja de taquilla"}
        >
          <CheckCircle2 size={18} /> {pagando === s.id ? "Registrando…" : "Se pagó"}
        </button>
        <button
          className="tq-pagar-banco"
          onClick={(e) => {
            e.stopPropagation();
            void pagar(s, "BANCOLOMBIA");
          }}
          disabled={pagando !== null}
          title="Se le pagó por transferencia de Bancolombia: no descuenta de la caja"
        >
          <Landmark size={15} /> Por Bancolombia
        </button>
        <button
          className="tq-pagar-banco"
          onClick={(e) => {
            e.stopPropagation();
            void pagar(s, "OTROS");
          }}
          disabled={pagando !== null}
          title="Se le pagó por otro método (no en efectivo de esta caja): no descuenta de la caja"
        >
          <Wallet size={15} /> Otros métodos
        </button>
      </span>
    );

  // Al buscar (una referencia, un nombre…) los resultados salen pegados al buscador, no al final de la pantalla
  const buscando = buscar.trim() !== "";
  const listas = (
    <>
      {/* Lo buscado ya se retiró: se avisa dónde y cuándo, arriba de todo */}
      {yaPagadas.length > 0 && (
        <section className="tq-lista tq-ya-pagadas" aria-label="Ya retiradas">
          <h2>
            Ya se pagó: no se puede retirar otra vez <span>{yaPagadas.length}</span>
          </h2>
          <ul>
            {yaPagadas.map((s) => (
              <li key={s.id} className="tq-solicitud" onClick={() => setDetalle(s)} title="Ver todos los datos y el comprobante">
                <div className="tq-solicitud-datos">
                  <strong>{s.cliente_nombre}</strong>
                  <span>
                    Ref: <b>{referenciaDe(s) || "—"}</b>
                  </span>
                  <span className="tq-ya-pagada-donde">
                    Pagada en {s.pagado_caja_nombre ?? "taquilla"}
                    {` ${textoMedio(s.pagado_medio)}`}
                    {s.pagado_en ? ` el ${fechaHora(s.pagado_en)}` : ""}
                    {s.pagado_por_nombre ? ` por ${s.pagado_por_nombre}` : ""}
                  </span>
                </div>
                <div className="tq-solicitud-monto">
                  <span>Recibió</span>
                  <strong>{dinero(s.monto, s.moneda_codigo)}</strong>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="tq-lista" aria-label="Solicitudes por pagar">
        <h2>
          Por pagar <span>{pendientes.length}</span>
        </h2>
        {!taquilla && !error && <p className="cc-lista-aviso">Cargando…</p>}
        {taquilla && pendientes.length === 0 && <p className="cc-lista-aviso">{buscar ? "Ninguna solicitud coincide." : "No hay solicitudes por pagar."}</p>}
        <ul>
          {pagPendientes.visibles.map(({ clave, lista }) => {
            const s = lista[0]!;
            if (lista.length > 1)
              return (
                <li key={clave} className="tq-solicitud tq-solicitud-grupo" onClick={() => setGrupoAbierto(clave)} title="Ver todas sus transferencias, con el comprobante de cada una">
                  <div className="tq-solicitud-datos">
                    <strong>
                      {s.cliente_nombre} <span className="tq-grupo-cantidad">{lista.length} transferencias</span>
                    </strong>
                    <span>{[s.cliente_cedula ? `CC ${s.cliente_cedula}` : null, s.cliente_telefono].filter(Boolean).join(" · ") || "sin cédula ni teléfono"}</span>
                    <span>Refs: {lista.map((x) => referenciaDe(x) || "—").join(" · ")}</span>
                  </div>
                  <div className="tq-solicitud-monto">
                    <span>Recibe en total</span>
                    <strong>{totalesDe(lista).map((t) => dinero(t.total, t.codigo)).join(" + ")}</strong>
                  </div>
                  <button type="button" className="tq-pagar-banco tq-ver-grupo" onClick={(e) => (e.stopPropagation(), setGrupoAbierto(clave))}>
                    Ver las {lista.length}
                  </button>
                </li>
              );
            return (
            <li key={s.id} className={`tq-solicitud ${porConfirmar(s) ? "sin-confirmar" : ""}`} onClick={() => setDetalle(s)} title="Ver todos los datos y el comprobante">
              <div className="tq-solicitud-datos">
                <strong>
                  {s.cliente_nombre}
                  {s.tiene_comprobante && <IconoImagen size={15} aria-label="Tiene imagen del comprobante" />}
                </strong>
                <span>{[s.cliente_cedula ? `CC ${s.cliente_cedula}` : null, s.cliente_telefono].filter(Boolean).join(" · ") || "sin cédula ni teléfono"}</span>
                <span>
                  Ref: <b>{referenciaDe(s) || "—"}</b> · {fechaHora(s.fecha)}
                </span>
                {s.confirmado_en && !porConfirmar(s) && (
                  <span className="tq-sello-confirmado">
                    <ShieldCheck size={13} /> {textoConfirmada(s)}
                  </span>
                )}
              </div>
              <div className="tq-solicitud-monto">
                <span>{Number(s.pagado_parcial ?? 0) > 0 ? "Retira en efectivo" : "Recibe"}</span>
                <strong>{dinero(s.monto, s.moneda_codigo)}</strong>
                {Number(s.pagado_parcial ?? 0) > 0 && <small className="tq-ya-banco">ya recibió {dinero(s.pagado_parcial!, s.moneda_codigo)} por banco</small>}
              </div>
              {botonPagar(s)}
            </li>
            );
          })}
        </ul>
        <Paginador {...pagPendientes} />
      </section>

      {pagadas.length > 0 && (
        <section className="tq-lista tq-pagadas" aria-label="Pagadas">
          <h2>
            {abierta ? "Pagadas en esta caja" : "Pagadas hoy"} <span>{pagadas.length}</span>
          </h2>
          <ul>
            {pagPagadas.visibles.map((s) => (
              <li key={s.id} className="tq-solicitud" onClick={() => setDetalle(s)} title="Ver todos los datos y el comprobante">
                <div className="tq-solicitud-datos">
                  <strong>{s.cliente_nombre}</strong>
                  <span>
                    Ref: <b>{referenciaDe(s) || "—"}</b>
                  </span>
                  <span>
                    Pagada {textoMedio(s.pagado_medio)}{" "}
                    {s.pagado_en ? fechaHora(s.pagado_en) : ""}
                    {s.pagado_por_nombre ? ` por ${s.pagado_por_nombre}` : ""}
                  </span>
                </div>
                <div className="tq-solicitud-monto">
                  <span>Recibió</span>
                  <strong>{dinero(s.monto, s.moneda_codigo)}</strong>
                </div>
              </li>
            ))}
          </ul>
          <Paginador {...pagPagadas} />
        </section>
      )}
    </>
  );

  return (
    <div className="cc-page">
      <Header />
      {/* lo que lleva hoy: los clientes que atendió */}
      <MiDiaHoy tipo="taquilla" />
      {/* Arriba de todo: el buscador */}
      <div className="cc-buscador-top tq-buscador">
        <Search size={20} />
        <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por nombre, teléfono, cédula o referencia" aria-label="Buscar solicitud" autoFocus />
      </div>

      {/* al buscar, el aviso de error también va arriba, junto a los resultados */}
      {buscando && error && <p className="cc-form-error tq-error">{error}</p>}
      {buscando && listas}

      {/* La caja, en chico: cuánto hay en cada moneda y abrir o cerrar */}
      <section className="tq-caja" aria-label="Caja de taquilla">
        <div className="tq-caja-franja">
          <span className="tq-caja-titulo">
            {taquilla?.caja.nombre ?? `Taquilla ${numero}`}
            {taquilla && <span className={`tq-estado ${abierta ? "abierta" : "cerrada"}`}>{abierta ? "abierta" : "cerrada"}</span>}
          </span>
          {(taquilla?.caja.saldos ?? []).map((m) => (
            <button
              key={m.codigo}
              className="tq-moneda-chica"
              onClick={() => abierta && setMoviendo(m)}
              disabled={!abierta}
              title={abierta ? `Sumar o descontar ${NOMBRE_MONEDA[m.codigo]?.toLowerCase()}` : "Abrí la caja para mover efectivo"}
            >
              <span>{NOMBRE_MONEDA[m.codigo] ?? m.codigo}</span>
              <strong>{dinero(m.monto, m.codigo)}</strong>
            </button>
          ))}
          {taquilla && (
            <button type="button" className="tq-banco-chip" onClick={() => setVerMedio("BANCOLOMBIA")} title="Ver todo lo que se pagó por Bancolombia: no descuenta de la caja">
              <Landmark size={13} />
              <span>Pagos Bancolombia</span>
              <strong>
                {taquilla.pagosBancolombia.cantidad}
                {taquilla.pagosBancolombia.totales.length > 0 && ` · ${taquilla.pagosBancolombia.totales.map((t) => dinero(t.total, t.codigo)).join(" + ")}`}
              </strong>
            </button>
          )}
          {taquilla && (
            <button type="button" className="tq-banco-chip" onClick={() => setVerMedio("OTROS")} title="Ver todo lo que se pagó por otros métodos: no descuenta de la caja">
              <Wallet size={13} />
              <span>Otros métodos</span>
              <strong>
                {taquilla.pagosOtros.cantidad}
                {taquilla.pagosOtros.totales.length > 0 && ` · ${taquilla.pagosOtros.totales.map((t) => dinero(t.total, t.codigo)).join(" + ")}`}
              </strong>
            </button>
          )}
          {taquilla && abierta && (
            <button className="cc-btn-secundario tq-caja-accion" onClick={() => (setAvisoDeuda(null), setVerDeudas(true))} title="Un cliente vino a pagar lo que debe o se le prestó: queda en su cuenta por cobrar">
              <HandCoins size={14} /> Deudas y préstamos
            </button>
          )}
          {taquilla && (
            <button className="cc-btn-secundario tq-caja-accion tq-btn-confirmaciones" onClick={() => setVerConfirmaciones(true)} title="Registrar la confirmación de un cliente que transfiere acá en taquilla (el mismo módulo de Confirmaciones)">
              <ShieldCheck size={14} /> Confirmaciones
            </button>
          )}
          {taquilla && (
            <button className="cc-btn-secundario tq-caja-accion" onClick={() => setHistorial({ pestana: "movimientos", n: 0 })} title="Cierres anteriores, lo entregado, las transferencias confirmadas y los ingresos y egresos">
              <History size={14} /> Historial
            </button>
          )}
          {taquilla &&
            (abierta ? (
              <button className="cc-btn-secundario tq-caja-accion" onClick={() => setCerrando(true)}>
                <Lock size={14} /> Cerrar y cuadrar
              </button>
            ) : (
              <button className="cc-guardar tq-caja-accion" onClick={() => setAbriendo(true)}>
                <LockOpen size={14} /> Abrir caja
              </button>
            ))}
        </div>
        {taquilla && !abierta && <p className="tq-sesion-nota cerrada">La caja está cerrada: para pagar solicitudes hay que abrirla con el efectivo con que arranca el día.</p>}

        {/* El detalle de la sesión y el último cuadre quedan plegados */}
        {taquilla && abierta && taquilla.sesion.abierta_en && (
          <details className="tq-caja-detalle">
            <summary>
              Abierta el {fechaHora(taquilla.sesion.abierta_en)} por {taquilla.sesion.abierta_por} · ver lo que entró y salió
            </summary>
            <table>
              <thead>
                <tr>
                  <th>Moneda</th>
                  <th>Abrió con</th>
                  <th>Entró</th>
                  <th>Salió</th>
                  <th>Debe haber</th>
                </tr>
              </thead>
              <tbody>
                {taquilla.caja.saldos.map((m) => (
                  <tr key={m.codigo}>
                    <td>{NOMBRE_MONEDA[m.codigo] ?? m.codigo}</td>
                    <td>{dinero(m.inicial ?? "0", m.codigo)}</td>
                    <td>{dinero(m.entradas, m.codigo)}</td>
                    <td>{dinero(m.salidas, m.codigo)}</td>
                    <td>
                      <b>{dinero(m.monto, m.codigo)}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
        {taquilla?.ultimoCierre && !abierta && (
          <details className="tq-caja-detalle">
            <summary>
              Último cuadre · {fechaHora(taquilla.ultimoCierre.cerrada_en)} · {taquilla.ultimoCierre.por}
            </summary>
            <table>
              <thead>
                <tr>
                  <th>Moneda</th>
                  <th>Abrió con</th>
                  <th>Debía haber</th>
                  <th>Se contó</th>
                  <th>Diferencia</th>
                </tr>
              </thead>
              <tbody>
                {taquilla.ultimoCierre.monedas.map((m) => (
                  <tr key={m.codigo}>
                    <td>{NOMBRE_MONEDA[m.codigo] ?? m.codigo}</td>
                    <td>{dinero(m.saldo_inicial, m.codigo)}</td>
                    <td>{dinero(m.saldo_esperado, m.codigo)}</td>
                    <td>{dinero(m.saldo_real, m.codigo)}</td>
                    <td className={/[1-9]/.test(m.diferencia) ? (m.diferencia.startsWith("-") ? "falta" : "sobra") : ""}>
                      {/[1-9]/.test(m.diferencia) ? `${m.diferencia.startsWith("-") ? "Falta" : "Sobra"} ${dinero(m.diferencia.replace(/^-/, ""), m.codigo)}` : "Cuadra"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </section>

      {/* Lo que más usan: la conversión, justo debajo del buscador y la caja */}
      {taquilla && <OperacionesTaquilla taquilla={taquilla} onCambio={setTaquilla} />}

      {/* Lo que entró o salió de esta caja desde otros módulos: suma o resta en la caja, pero no es de ventanilla */}
      {!!taquilla?.deOtrosModulos?.length && (
        <section className="tq-otros-modulos">
          <h3>Entró o salió desde otros módulos</h3>
          <ul>
            {taquilla.deOtrosModulos.map((o) => (
              <li key={o.id} className={o.tipo === "INGRESO" ? "entra" : "sale"}>
                <time>{new Date(o.created_at).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" })}</time>
                <span>
                  <b>{o.cliente}</b> · {o.descripcion ?? ""} <small>({o.usuario_nombre})</small>
                </span>
                <strong>{o.tipo === "INGRESO" ? "+" : "−"} {dinero(o.monto, o.codigo)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}


      {!buscando && error && <p className="cc-form-error tq-error">{error}</p>}

      {/* Sin buscar, las solicitudes van abajo de todo */}
      {!buscando && listas}

      {verConfirmaciones && (
        <Modal titulo="Confirmaciones" ancho="ancho" cerrarConEsc={false} onCerrar={() => (setVerConfirmaciones(false), void cargar())}>
          <div className="tq-confirmaciones">
            <CuentasCorrientesPage modo="cajas" incrustado />
          </div>
        </Modal>
      )}
      {historial && <HistorialTaquilla key={historial.n} inicial={historial.pestana} nombre={taquilla?.caja.nombre ?? `Taquilla ${numero}`} onCerrar={() => setHistorial(null)} />}
      {verMedio && taquilla && <PagosPorMedio medio={verMedio} taquilla={taquilla} onVer={setDetalle} onCerrar={() => setVerMedio(null)} />}
      {grupoVisto && (
        <Modal titulo={`${grupoVisto.lista[0]!.cliente_nombre} · ${grupoVisto.lista.length} transferencias por pagar`} ancho="ancho" onCerrar={() => setGrupoAbierto(null)}>
          <p className="tq-grupo-total">
            Total: <b>{totalesDe(grupoVisto.lista).map((t) => dinero(t.total, t.codigo)).join(" + ")}</b> · tocá una para ver todos sus datos y el comprobante
          </p>
          <ul className="tq-lista tq-grupo-lista">
            {grupoVisto.lista.map((s) => (
              <li key={s.id} className={`tq-solicitud ${porConfirmar(s) ? "sin-confirmar" : ""}`} onClick={() => setDetalle(s)} title="Ver todos los datos y el comprobante">
                <div className="tq-solicitud-datos">
                  <strong>
                    Ref: {referenciaDe(s) || "—"}
                    {s.tiene_comprobante && <IconoImagen size={15} aria-label="Tiene imagen del comprobante" />}
                  </strong>
                  <span>
                    {(s.descripcion ?? "").split(" · ")[0]} · {fechaHora(s.fecha)}
                  </span>
                  {s.confirmado_en && !porConfirmar(s) && (
                    <span className="tq-sello-confirmado">
                      <ShieldCheck size={13} /> {textoConfirmada(s)}
                    </span>
                  )}
                </div>
                <div className="tq-solicitud-monto">
                  <span>{Number(s.pagado_parcial ?? 0) > 0 ? "Retira en efectivo" : "Recibe"}</span>
                  <strong>{dinero(s.monto, s.moneda_codigo)}</strong>
                </div>
                {botonPagar(s)}
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {detalle && <DetalleSolicitud solicitud={detalle} accion={detalle.pagado_en ? null : botonPagar(detalle)} onCerrar={() => setDetalle(null)} />}

      {moviendo && (
        <MoverCajaModal
          saldo={moviendo}
          enCajaFuerte={taquilla?.cajaFuerte.saldos.find((s) => s.codigo === moviendo.codigo)?.monto ?? "0"}
          onCerrar={() => setMoviendo(null)}
          onHecho={(nueva) => {
            setTaquilla(nueva);
            setMoviendo(null);
            setError(null);
          }}
        />
      )}
      {abriendo && taquilla && (
        <SesionModal
          modo="abrir"
          saldos={taquilla.caja.saldos}
          cajaFuerte={taquilla.cajaFuerte.saldos}
          onCerrar={() => setAbriendo(false)}
          onHecho={(nueva) => {
            setTaquilla(nueva);
            setAbriendo(false);
            setError(null);
          }}
        />
      )}
      {cerrando && taquilla && (
        <SesionModal
          modo="cerrar"
          saldos={taquilla.caja.saldos}
          cajaFuerte={taquilla.cajaFuerte.saldos}
          onCerrar={() => setCerrando(false)}
          onHecho={(nueva) => {
            setTaquilla(nueva);
            setCerrando(false);
            setError(null);
          }}
        />
      )}
      {verDeudas && (
        <DeudasTaquillaModal
          onCerrar={() => setVerDeudas(false)}
          onHecho={(t, resumen) => {
            setTaquilla(t);
            setVerDeudas(false);
            setAvisoDeuda(resumen);
          }}
        />
      )}
      {avisoDeuda && (
        <div className="tq-aviso-deuda" role="status">
          <CheckCircle2 size={16} /> {avisoDeuda}
          <button type="button" onClick={() => setAvisoDeuda(null)} aria-label="Cerrar el aviso">
            ×
          </button>
        </div>
      )}
      {porRetirar && (
        <QuienRetiraModal solicitud={porRetirar} monto={dinero(porRetirar.monto, porRetirar.moneda_codigo)} onPagar={(r) => void pagar(porRetirar, "EFECTIVO", r)} onCerrar={() => setPorRetirar(null)} />
      )}
      {aviso && (
        <AvisoClienteModal
          titulo={aviso.titulo}
          resumen={aviso.resumen}
          nombre={aviso.nombre}
          telefono={aviso.telefono}
          mensaje={aviso.mensaje}
          monedaCodigo={aviso.moneda}
          onCerrar={() => setAviso(null)}
        />
      )}
    </div>
  );
}

/** Todos los datos de la solicitud y la imagen del comprobante. */
function DetalleSolicitud({ solicitud: s, accion, onCerrar }: { solicitud: SolicitudTaquilla; accion: React.ReactNode; onCerrar: () => void }) {
  const [imagen, setImagen] = useState<string | null>(null);
  const [errorImagen, setErrorImagen] = useState<string | null>(null);

  useEffect(() => {
    if (!s.tiene_comprobante) return;
    getUrlComprobante(s.id)
      .then(setImagen)
      .catch((e) => setErrorImagen((e as Error).message));
  }, [s.id, s.tiene_comprobante]);

  // Con comisión descontada la tasa guardada es lo que queda (0.9435): se muestra el % que se descontó
  const comision = s.comision_descontada && s.tasa ? pctDeComision(s.tasa, s.comision_incluida) : null;
  const datos: [string, string | null][] = [
    ["Cliente", s.cliente_nombre],
    ["Cédula", s.cliente_cedula],
    ["Teléfono", s.cliente_telefono],
    ["Referencia del cliente", s.cliente_referencia],
    ["Medio", s.canal_nombre === "SIN_BANCO" ? null : s.canal_nombre.replace(/_/g, " ")],
    ["Operación", (s.descripcion ?? "").split(" · ")[0] || null],
    ["Referencia de la transferencia", referenciaDe(s) || null],
    ["Cuenta a la que se pagó", s.cuenta_destino],
    ["Envió", s.cantidad_base ? formatearMonto(s.cantidad_base.replace(/^-/, "")) : null],
    [comision ? (s.comision_incluida ? "Comisión (ya sumada en lo enviado)" : "Comisión") : "Tasa", comision ? (/[1-9]/.test(comision) ? `${formatearMonto(comision)}%` : "Sin comisión (familiar o amigo)") : s.tasa ? formatearMonto(s.tasa) : null],
    ["Recibe", dinero(s.monto, s.moneda_codigo)],
    ["Retiró", s.retira_nombre || s.retira_cedula || s.retira_telefono ? [s.retira_nombre, s.retira_cedula && `C.I. ${s.retira_cedula}`, s.retira_telefono && `Telf. ${s.retira_telefono}`].filter(Boolean).join(" · ") : s.pagado_en && s.pagado_medio === "EFECTIVO" ? "El mismo cliente" : null],
    ["Registrada", `${fechaHora(s.fecha)} por ${s.registrado_por_nombre}`],
    ["Estado", porConfirmar(s) ? "Falta confirmar la transferencia" : s.pagado_en ? `Pagada${s.pagado_caja_nombre ? ` en ${s.pagado_caja_nombre}` : ""} ${textoMedio(s.pagado_medio)} ${fechaHora(s.pagado_en)}${s.pagado_por_nombre ? ` por ${s.pagado_por_nombre}` : ""}` : "Confirmada, por pagar"],
  ];

  return (
    <Modal titulo={`Solicitud de ${s.cliente_nombre}`} ancho="ancho" onCerrar={onCerrar}>
      <div className="tq-detalle">
        <dl>
          {datos
            .filter(([, valor]) => valor)
            .map(([etiqueta, valor]) => (
              <div key={etiqueta}>
                <dt>{etiqueta}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
        </dl>
        <div className="tq-detalle-imagen">
          {!s.tiene_comprobante && <p className="cc-lista-aviso">Esta solicitud no tiene imagen del comprobante guardada.</p>}
          {s.tiene_comprobante && !imagen && !errorImagen && <p className="cc-lista-aviso">Cargando la imagen…</p>}
          {errorImagen && <p className="cc-form-error">No se pudo cargar la imagen: {errorImagen}</p>}
          {imagen && (
            <a href={imagen} target="_blank" rel="noreferrer" title="Abrir la imagen en grande">
              <img src={imagen} alt="Comprobante de la transferencia" />
            </a>
          )}
        </div>
      </div>
      {accion && <div className="tq-detalle-accion">{accion}</div>}
    </Modal>
  );
}

/** Abrir la caja (con cuánto arranca) o cerrarla (cuánto se contó), en pesos, dólares y euros. */
function SesionModal({
  modo,
  saldos,
  cajaFuerte,
  onHecho,
  onCerrar,
}: {
  modo: "abrir" | "cerrar";
  saldos: SaldoTaquilla[];
  cajaFuerte: Taquilla["cajaFuerte"]["saldos"];
  onHecho: (t: Taquilla) => void;
  onCerrar: () => void;
}) {
  const [montos, setMontos] = useState<Record<string, string>>({});
  // Al abrir: el efectivo sale de la Caja Fuerte (marcado de entrada si la Caja Fuerte tiene algo)
  const [desdeFuerte, setDesdeFuerte] = useState(() => cajaFuerte.some((s) => /[1-9]/.test(s.monto) && !s.monto.startsWith("-")));
  const enFuerte = (codigo: string) => cajaFuerte.find((s) => s.codigo === codigo)?.monto ?? "0";
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // vacío cuenta como cero
  const leido = (codigo: string) => (montos[codigo]?.trim() ? leerNumero(montos[codigo]!)?.replace(/^-/, "") ?? null : "0");

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const valores: MontosPorMoneda = {};
    for (const s of saldos) {
      const n = leido(s.codigo);
      if (n === null) return setError(`El monto en ${NOMBRE_MONEDA[s.codigo]?.toLowerCase()} no es un número válido.`);
      valores[s.codigo as CodigoTaquilla] = n;
    }
    setEnviando(true);
    try {
      onHecho(modo === "abrir" ? await abrirCajaTaquilla(valores, desdeFuerte) : await cerrarCajaTaquilla(valores));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo guardar.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal titulo={modo === "abrir" ? "Abrir la caja de taquilla" : "Cerrar la caja y cuadrar"} onCerrar={onCerrar}>
      <form className="cc-modal" onSubmit={guardar}>
        <p className="cc-modal-nota">
          {modo === "abrir"
            ? "Escribí con cuánto efectivo arranca la caja en cada moneda. Desde ahí se va sumando y descontando todo."
            : "Contá el efectivo de cada moneda y escribilo. Se compara con lo que debía haber, queda guardado el cuadre y lo contado pasa a la Caja Fuerte: la taquilla queda en cero."}
        </p>
        {modo === "abrir" && (
          <label className="tq-check">
            <input type="checkbox" checked={desdeFuerte} onChange={(e) => setDesdeFuerte(e.target.checked)} />
            Ese efectivo sale de la Caja Fuerte
          </label>
        )}
        {saldos.map((s, i) => {
          const n = leido(s.codigo);
          const diferencia = modo === "cerrar" && n !== null ? sumarDecimales(n, s.monto.startsWith("-") ? s.monto.slice(1) : `-${s.monto}`) : null;
          return (
            <label key={s.codigo}>
              {NOMBRE_MONEDA[s.codigo] ?? s.codigo}
              {modo === "cerrar" ? ` · debía haber ${dinero(s.monto, s.codigo)}` : desdeFuerte ? ` · en Caja Fuerte hay ${dinero(enFuerte(s.codigo), s.codigo)}` : ""}
              <input
                value={montos[s.codigo] ?? ""}
                onChange={(e) => setMontos((m) => ({ ...m, [s.codigo]: e.target.value }))}
                inputMode="decimal"
                placeholder={modo === "abrir" ? "0" : "lo que contaste"}
                autoFocus={i === 0}
              />
              {diferencia !== null && montos[s.codigo]?.trim() && (
                <small className={/[1-9]/.test(diferencia) ? (diferencia.startsWith("-") ? "tq-falta" : "tq-sobra") : "tq-cuadra"}>
                  {/[1-9]/.test(diferencia) ? `${diferencia.startsWith("-") ? "Falta" : "Sobra"} ${dinero(diferencia.replace(/^-/, ""), s.codigo)}` : "Cuadra"}
                </small>
              )}
            </label>
          );
        })}
        {error && <p className="cc-form-error">{error}</p>}
        <div className="cc-form-acciones">
          <button type="button" className="cc-btn-secundario" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className="cc-guardar" disabled={enviando}>
            {enviando ? "Guardando…" : modo === "abrir" ? "Abrir caja" : "Cerrar y cuadrar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Sumar o descontar efectivo de la caja de taquilla en una moneda, con la caja abierta (reponer, retirar). */
const MODOS_MOVER = [
  { id: "TRAER", etiqueta: "Traer de Caja Fuerte", boton: "Traer", descuenta: false },
  { id: "ENVIAR", etiqueta: "Enviar a Caja Fuerte", boton: "Enviar", descuenta: true },
  { id: "SUMAR", etiqueta: "Sumar (ajuste)", boton: "Sumar", descuenta: false },
  { id: "DESCONTAR", etiqueta: "Descontar (ajuste)", boton: "Descontar", descuenta: true },
] as const;

function MoverCajaModal({ saldo, enCajaFuerte, onHecho, onCerrar }: { saldo: SaldoTaquilla; enCajaFuerte: string; onHecho: (t: Taquilla) => void; onCerrar: () => void }) {
  const [modo, setModo] = useState<(typeof MODOS_MOVER)[number]["id"]>("TRAER");
  const elegido = MODOS_MOVER.find((m) => m.id === modo)!;
  const descuenta = elegido.descuenta;
  const conFuerte = modo === "TRAER" || modo === "ENVIAR";
  const [monto, setMonto] = useState("");
  // la referencia es obligatoria: no se mueve dinero sin decir de dónde viene o a dónde va
  const [referencia, setReferencia] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nMonto = monto.trim() ? leerNumero(monto)?.replace(/^-/, "") ?? null : null;
  const faltaReferencia = referencia.trim().length < 3;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!nMonto || !/[1-9]/.test(nMonto)) return setError("Escribí el monto.");
    if (faltaReferencia) return setError("Escribí la referencia: de dónde viene o a dónde va el dinero.");
    setEnviando(true);
    try {
      onHecho(
        conFuerte
          ? await moverConCajaFuerte(saldo.codigo as CodigoTaquilla, nMonto, modo, referencia.trim())
          : await moverCajaTaquilla(saldo.codigo as CodigoTaquilla, `${descuenta ? "-" : ""}${nMonto}`, referencia.trim())
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo mover la caja.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal titulo={`Caja de taquilla · ${NOMBRE_MONEDA[saldo.codigo] ?? saldo.codigo}`} onCerrar={onCerrar}>
      <form className="cc-modal" onSubmit={guardar}>
        <p className="cc-modal-nota">
          Hay <strong>{dinero(saldo.monto, saldo.codigo)}</strong> en la taquilla y <strong>{dinero(enCajaFuerte, saldo.codigo)}</strong> en la Caja Fuerte.
        </p>
        <div className="cc-segmento tq-mover-modos" role="group" aria-label="Qué movimiento es">
          {MODOS_MOVER.map((m) => (
            <button key={m.id} type="button" className={modo === m.id ? "activo" : ""} onClick={() => setModo(m.id)} aria-pressed={modo === m.id}>
              {m.etiqueta}
            </button>
          ))}
        </div>
        <label>
          Monto en {NOMBRE_MONEDA[saldo.codigo]?.toLowerCase() ?? saldo.codigo}
          <input value={monto} onChange={(e) => setMonto(e.target.value)} inputMode="decimal" placeholder="ej. 2.000.000" autoFocus />
          <small>
            {nMonto
              ? `${descuenta ? "Se descuentan" : "Se suman"} ${dinero(nMonto, saldo.codigo)} ${descuenta ? "de" : "a"} la taquilla${conFuerte ? (descuenta ? " y entran a la Caja Fuerte" : " y salen de la Caja Fuerte") : ""}`
              : conFuerte
                ? "Queda como transferencia entre la Caja Fuerte y la taquilla."
                : "Ajuste sin contrapartida: queda anotado en la caja y entra en el cuadre del cierre."}
          </small>
        </label>
        <label>
          Referencia (obligatoria)
          <input
            value={referencia}
            onChange={(e) => setReferencia(e.target.value)}
            maxLength={300}
            required
            placeholder={descuenta ? "A dónde va: ej. cierre parcial, pago a proveedor…" : "De dónde viene: ej. reponer para pagos, capital…"}
            aria-label="Referencia del movimiento"
          />
        </label>
        {error && <p className="cc-form-error">{error}</p>}
        <div className="cc-form-acciones">
          <button type="button" className="cc-btn-secundario" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className="cc-guardar" disabled={enviando || faltaReferencia} title={faltaReferencia ? "Escribí la referencia para poder mover el dinero" : undefined}>
            {enviando ? "Guardando…" : elegido.boton}
          </button>
        </div>
      </form>
    </Modal>
  );
}
