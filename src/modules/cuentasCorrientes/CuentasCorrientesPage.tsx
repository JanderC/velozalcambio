import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { History, Plus, Search } from "lucide-react";
import { HistorialConfirmaciones } from "./HistorialConfirmaciones";
import { Header } from "../../components/common/Header";
import { MiDiaHoy } from "../rendimiento/MiDiaHoy";
import { useAuth } from "../../auth/useAuth";
import { useSearchParams } from "react-router-dom";
import { TOPE_BUSQUEDA_CAJAS, crearCuentaCorriente, getCanales, getCuentasCorrientes, type Canal, type CuentaCorrienteResumen } from "../../api/cuentasCorrientes.api";
import { formatearMonto, multiplicarDecimales, sumarDecimales } from "../../utils/montos";
import { actualizarTercero, type TipoTercero } from "../../api/terceros.api";
import { ApiError } from "../../api/client";
import { HojaCuenta } from "./HojaCuenta";
import { ImportarSaldosForm } from "./ImportarSaldosForm";
import { NuevaCuentaModal } from "./NuevaCuentaModal";
import { ResumenCliente, cuentaPrincipal } from "./ResumenCliente";
import { ListaEnOtrosModulos, cuentaParaTraer, useEnOtrosModulos } from "./EnOtrosModulos";
import { PersonalizarCanalesModal } from "./PersonalizarCanalesModal";
import { usePedido } from "../../hooks/usePedido";
import "./cuentasCorrientes.css";

const TIPOS: { valor: string; etiqueta: string }[] = [
  { valor: "", etiqueta: "Todos" },
  { valor: "PROVEEDOR", etiqueta: "Proveedores" },
  { valor: "CLIENTE", etiqueta: "Clientes" },
  { valor: "AMIGO", etiqueta: "Amigos / Familia" },
  { valor: "EVENTUAL", etiqueta: "Eventuales" },
];

// En Confirmaciones los filtros son los bancos o medios por donde llega la plata, en este orden
const BANCOS_CONFIRMACIONES = ["BOLIVARES", "BANCOLOMBIA", "NEQUI", "USDT", "WESTERN_UNION", "ZELLE"];
const ETIQUETA_BANCO: Record<string, string> = {
  BOLIVARES: "Bolívares",
  BANCOLOMBIA: "Bancolombia",
  NEQUI: "Nequi",
  USDT: "USDT",
  WESTERN_UNION: "Western Union",
  ZELLE: "Zelle",
};

// En Cuentas por Cobrar se filtra por quién le debe a quién
const SENTIDOS: { valor: string; etiqueta: string }[] = [
  { valor: "", etiqueta: "Todos" },
  { valor: "me-deben", etiqueta: "Me deben" },
  { valor: "yo-debo", etiqueta: "Yo debo" },
];

const conSaldo = (c: CuentaCorrienteResumen) => /[1-9]/.test(c.saldo_actual);
// En Confirmaciones el saldo se lee al revés: lo que le compramos al cliente (positivo) es lo que le debemos
const yoDebo = (c: CuentaCorrienteResumen) => conSaldo(c) && c.saldo_actual.startsWith("-") !== (c.modulo === "CAJA");

/** Suma por moneda lo de las cuentas de un cliente (saldo, lo de hoy). */
function sumaPorMoneda(cuentas: CuentaCorrienteResumen[], campo: "saldo_actual" | "vendido_hoy" | "abonado_hoy") {
  const suma = new Map<string, string>();
  for (const c of cuentas) suma.set(c.moneda_codigo, sumarDecimales(suma.get(c.moneda_codigo) ?? "0", c[campo]));
  return [...suma.entries()].filter(([, v]) => /[1-9]/.test(v));
}

const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function montoTexto(valor: string, moneda: string) {
  const negativo = valor.startsWith("-");
  const numero = formatearMonto(negativo ? valor.slice(1) : valor, moneda);
  const conMoneda = moneda === "COP" ? `$${numero}` : `${numero} ${moneda}`;
  return negativo ? `- ${conMoneda}` : conMoneda;
}

/**
 * La misma pantalla sirve a dos módulos:
 * - corrientes: las cuentas de movimiento diario.
 * - cobrar: Cuentas por Cobrar / Pagar. Se alimenta de las mismas cuentas: toda la que tenga saldo
 *   (me deben o yo debo) más las que se pasaron para allá por ser de poco movimiento.
 * - cajas: Confirmaciones. Los clientes que llegan se crean ahí mismo y se llevan con la misma hoja.
 */
// incrustado: va dentro de otra pantalla (Taquilla abre Confirmaciones en una ventana), sin el encabezado general
export function CuentasCorrientesPage({ modo = "corrientes", incrustado = false }: { modo?: "corrientes" | "cobrar" | "cajas"; incrustado?: boolean }) {
  const { usuario } = useAuth();
  const puedeCrear = usuario?.rol === "ADMIN" || usuario?.rol === "ASESOR";
  const enCobrar = modo === "cobrar";
  const [canales, setCanales] = useState<Canal[]>([]);
  const [canalId, setCanalId] = useState<number | "">("");
  const [tipo, setTipo] = useState("");
  const [sentido, setSentido] = useState("");
  // ?buscar=: se llega ya buscando (desde Atención de Solicitudes, para registrar el comprobante de ese cliente)
  const [buscar, setBuscar] = useState(() => new URLSearchParams(window.location.search).get("buscar") ?? "");
  const [cuentas, setCuentas] = useState<CuentaCorrienteResumen[]>([]);
  // ?cuenta=: se entra directo a esa cuenta (desde Capital de giros)
  const [parametros] = useSearchParams();
  const [viendoHistorial, setViendoHistorial] = useState(false);
  const [seleccionadaId, setSeleccionadaId] = useState<number | null>(() => Number(parametros.get("cuenta")) || null);
  // el movimiento encontrado con el buscador: la hoja abre ese día y lo resalta
  // recién creado desde Confirmaciones para cargarle varias transferencias o un pago repartido
  const [abrirCon, setAbrirCon] = useState<{ cuentaId: number; modo: "varias" | "repartido" } | null>(null);
  const [irA, setIrA] = useState<{ cuentaId: number; id: number; fecha: string; clave: number } | null>(null);
  const abrir = (c: CuentaCorrienteResumen) => {
    setSeleccionadaId(c.id);
    setIrA(c.movimiento_coincide ? { cuentaId: c.id, id: c.movimiento_coincide.id, fecha: c.movimiento_coincide.fecha, clave: Date.now() } : null);
  };
  // Buscador pequeño de transferencias (referencia, MTCN, quién envió): el de la lista es solo por cliente
  const [buscaTransf, setBuscaTransf] = useState("");
  const [hallazgos, setHallazgos] = useState<CuentaCorrienteResumen[] | null>(null);
  const [encontrada, setEncontrada] = useState<CuentaCorrienteResumen | null>(null);
  useEffect(() => {
    const t = buscaTransf.trim();
    if (t.length < 3) return setHallazgos(null);
    let vigente = true;
    const id = setTimeout(() => {
      getCuentasCorrientes({ buscar: t, soloTransferencia: true, vista: modo })
        .then((r) => vigente && setHallazgos(r.filter((c) => c.movimiento_coincide)))
        .catch(() => vigente && setHallazgos([]));
    }, 400);
    return () => {
      vigente = false;
      clearTimeout(id);
    };
  }, [buscaTransf, modo]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [personalizando, setPersonalizando] = useState(false);
  // Sofía: «cuenta de Marcos» o «ir a confirmaciones» (estando ya aquí se vuelve a la lista). No la de dentro de Taquilla
  usePedido(({ buscar: nombre }) => {
    setSeleccionadaId(null);
    setViendoHistorial(false);
    if (nombre) {
      setTipo("");
      setSentido("");
      setBuscar(nombre);
    }
  }, !incrustado);

  // Qué es el cliente (proveedor, cliente, eventual…): se cambia ahí mismo en la lista
  async function cambiarTipo(c: CuentaCorrienteResumen, nuevo: TipoTercero) {
    try {
      await actualizarTercero(c.tercero_id, { tipo: nuevo });
      setCuentas((lista) => lista.map((x) => (x.tercero_id === c.tercero_id ? { ...x, tercero_tipo: nuevo } : x)));
      // con un filtro puesto (ej. Proveedores), el que cambió puede dejar de ir en la lista
      if (tipo) void cargar();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "No se pudo cambiar qué es el cliente.");
    }
  }

  useEffect(() => {
    getCanales().then(setCanales).catch(() => setCanales([]));
  }, []);

  // Confirmaciones tiene miles de clientes: no se trae la lista entera. Sin nada escrito solo se pide la cuenta que
  // está abierta (si hay una); buscando, hacen falta al menos 2 letras o números y el servidor devuelve un tope.
  const textoBuscado = buscar.trim();
  const sinBusqueda = modo === "cajas" && textoBuscado.length < 2;
  const cuentaSuelta = sinBusqueda ? seleccionadaId : null;
  // cada pedido lleva su número: si mientras tanto se escribió otra cosa, la respuesta vieja se descarta
  // (antes una búsqueda lenta podía llegar tarde y pisar la lista de la búsqueda nueva)
  const pedido = useRef(0);
  const [buscando, setBuscando] = useState(false);
  const cargar = useCallback(async () => {
    const mio = ++pedido.current;
    try {
      // En Confirmaciones el medio elegido arriba NO filtra la lista: el cliente es uno solo aunque cambie de medio.
      // Ese botón solo dice con qué medio entra el próximo movimiento.
      const lista = sinBusqueda
        ? cuentaSuelta
          ? await getCuentasCorrientes({ cuentaId: cuentaSuelta, vista: "cajas" })
          : []
        : await getCuentasCorrientes({ canalId: modo === "cajas" ? undefined : canalId || undefined, tipoTercero: tipo || undefined, buscar: textoBuscado, vista: modo });
      if (mio !== pedido.current) return;
      setCuentas(lista);
      setError(null);
    } catch (e) {
      if (mio === pedido.current) setError((e as Error).message);
    } finally {
      if (mio === pedido.current) {
        setCargando(false);
        setBuscando(false);
      }
    }
  }, [canalId, tipo, textoBuscado, modo, sinBusqueda, cuentaSuelta]);

  useEffect(() => {
    if (textoBuscado && !sinBusqueda) setBuscando(true);
    // se espera a que se deje de escribir (un poco más en Confirmaciones, donde la búsqueda es la más pesada)
    const t = setTimeout(cargar, textoBuscado && !sinBusqueda ? (modo === "cajas" ? 400 : 300) : 0);
    return () => clearTimeout(t);
  }, [cargar, textoBuscado, sinBusqueda, modo]);

  // Una sola lista de clientes: lo buscado que está en otro módulo sale aquí y se trae sin crearlo de nuevo
  const moduloAqui = modo === "cajas" ? "CAJA" : "CORRIENTE";
  const enOtros = useEnOtrosModulos(buscar, moduloAqui, modo !== "cobrar");
  const enOtrosModulos = enOtros.lista;
  async function abrirCuentaAqui(c: CuentaCorrienteResumen, monedaId = c.moneda_id) {
    try {
      const nueva = await crearCuentaCorriente(
        modo === "cajas"
          ? { terceroId: c.tercero_id, modulo: "CAJA", monedaId, canalId: canalId || c.canal_id, usarExistente: true }
          : { terceroId: c.tercero_id, modulo: "CORRIENTE", monedaId }
      );
      enOtros.limpiar();
      await cargar();
      setSeleccionadaId(nueva.id);
      return nueva.id;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }
  // El formulario reconoció a un cliente que ya existe. No se crea de nuevo: se abre su hoja y lo que ya se había
  // pegado sigue ahí. Si no tenía cuenta aquí (o se le eliminó), se le abre.
  const [capturasPara, setCapturasPara] = useState<{ cuentaId: number; archivos: File[] } | null>(null);
  async function abrirClienteExistente(terceroId: number, capturas: File[]) {
    const todas = await getCuentasCorrientes({ terceroId, soloCliente: true }).catch(() => []);
    if (!todas.length) return false;
    const aqui = todas.filter((c) => c.modulo === moduloAqui && c.activo);
    const elegida = aqui.length ? cuentaPrincipal(aqui) : cuentaParaTraer(todas, moduloAqui);
    const cuentaId = aqui.length ? elegida.id : await abrirCuentaAqui(elegida);
    if (!cuentaId) return false;
    if (capturas.length) setCapturasPara({ cuentaId, archivos: capturas });
    setCuentasCliente(aqui);
    setIrA(null);
    setSeleccionadaId(cuentaId);
    setBuscar(elegida.tercero_nombre);
    return true;
  }

  // Totales por moneda: lo que me deben y lo que debo
  const resumen = useMemo(() => {
    const porMoneda = new Map<string, { meDeben: string; debo: string }>();
    for (const c of cuentas) {
      if (!conSaldo(c)) continue;
      const t = porMoneda.get(c.moneda_codigo) ?? { meDeben: "0", debo: "0" };
      const valor = c.saldo_actual.replace(/^-/, "");
      if (yoDebo(c)) t.debo = sumarDecimales(t.debo, valor);
      else t.meDeben = sumarDecimales(t.meDeben, valor);
      porMoneda.set(c.moneda_codigo, t);
    }
    return [...porMoneda.entries()];
  }, [cuentas]);

  // En Cuentas por Cobrar: primero las deudas más grandes
  const visibles = useMemo(() => {
    // En Confirmaciones no se listan todos al entrar: solo lo que se busca
    if (modo === "cajas" && buscar.trim().length < 2) return [];
    if (!enCobrar) return cuentas;
    const filtradas = cuentas.filter((c) => (sentido === "me-deben" ? conSaldo(c) && !yoDebo(c) : sentido === "yo-debo" ? yoDebo(c) : true));
    return [...filtradas].sort((a, b) => Math.abs(Number(b.saldo_actual)) - Math.abs(Number(a.saldo_actual)));
  }, [cuentas, enCobrar, sentido, modo, buscar, canalId]);

  // Confirmaciones: una fila por cliente, no por medio ni por moneda. Adentro se ven todas sus cuentas.
  const filas = useMemo(() => {
    if (modo !== "cajas") return visibles.map((c) => ({ c, todas: [c] }));
    const porCliente = new Map<number, CuentaCorrienteResumen[]>();
    for (const c of visibles) porCliente.set(c.tercero_id, [...(porCliente.get(c.tercero_id) ?? []), c]);
    const lista = [...porCliente.values()].map((todas) => ({ c: cuentaPrincipal(todas), todas }));
    // primero los que se llaman así; después los que solo lo tienen en un movimiento
    const texto = sinTildes(buscar.trim());
    const porNombre = (c: CuentaCorrienteResumen) => (sinTildes(c.tercero_nombre).includes(texto) ? 0 : 1);
    return lista.sort((a, b) => porNombre(a.c) - porNombre(b.c));
  }, [visibles, modo, buscar]);

  // todas las cuentas del cliente abierto: buscando por referencia la lista trae solo la que coincide
  const [cuentasCliente, setCuentasCliente] = useState<CuentaCorrienteResumen[]>([]);
  const [versionCliente, setVersionCliente] = useState(0);
  const seleccionada = cuentas.find((c) => c.id === seleccionadaId) ?? cuentasCliente.find((c) => c.id === seleccionadaId) ?? (encontrada?.id === seleccionadaId ? encontrada : null);
  const clienteAbierto = modo === "cajas" ? seleccionada?.tercero_id : undefined;
  useEffect(() => {
    if (!clienteAbierto) return setCuentasCliente([]);
    let vigente = true;
    getCuentasCorrientes({ terceroId: clienteAbierto, vista: "cajas" })
      .then((l) => vigente && setCuentasCliente(l))
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [clienteAbierto, versionCliente]);
  const chips = enCobrar ? SENTIDOS : TIPOS;
  const chipActivo = enCobrar ? sentido : tipo;
  const elegirChip = enCobrar ? setSentido : setTipo;
  // En Confirmaciones se filtra por dónde llega la plata, no por tipo de persona
  const enConfirmaciones = modo === "cajas";
  const bancosConfirmaciones = BANCOS_CONFIRMACIONES.flatMap((nombre) => canales.filter((c) => c.nombre === nombre));

  return (
    <div className={`cc-page ${incrustado ? "cc-incrustado" : ""}`}>
      {!incrustado && <Header />}
      {viendoHistorial && (
        <HistorialConfirmaciones
          onCerrar={() => setViendoHistorial(false)}
          onAbrirCuenta={(id) => {
            setViendoHistorial(false);
            setSeleccionadaId(id);
          }}
        />
      )}
      {/* lo que lleva hoy: las confirmaciones que registró */}
      {enConfirmaciones && <MiDiaHoy tipo="confirmaciones" />}
      {enConfirmaciones && (
        <div className="cc-buscador-top">
          <Search size={20} />
          <input
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
            placeholder="Buscar por nombre, teléfono, cédula o referencia de la transferencia"
            aria-label="Buscar por nombre, teléfono, cédula o referencia de la transferencia"
            autoFocus
          />
        </div>
      )}
      {/* Confirmaciones: los medios van arriba, bajo el buscador. Definen con qué medio entra el movimiento; no filtran clientes. */}
      {enConfirmaciones && (
        <div className="cc-chips cc-medios-top" role="tablist" aria-label="Medio del movimiento">
          <button role="tab" aria-selected={canalId === ""} className={canalId === "" ? "activo" : ""} onClick={() => setCanalId("")} title="El movimiento entra con el medio con que se registró el cliente">
            Medio del cliente
          </button>
          {bancosConfirmaciones.map((c) => (
            <button key={c.id} role="tab" aria-selected={canalId === c.id} className={canalId === c.id ? "activo" : ""} onClick={() => setCanalId(c.id)}>
              {ETIQUETA_BANCO[c.nombre] ?? c.nombre.replace(/_/g, " ")}
            </button>
          ))}
        </div>
      )}
      <div className="cc-header">
        <div>
          <h1>{enCobrar ? "Cuentas por Cobrar / Pagar" : modo === "cajas" ? "Confirmaciones" : "Cuentas Corrientes"}</h1>
          <p>
            {enCobrar
              ? "Quién me debe y a quién le debo, con las mismas cuentas de Cuentas Corrientes."
              : modo === "cajas"
                ? "Los clientes que llegan: se crean acá, se les lleva la cuenta y se les confirma lo recibido."
                : "La hoja de cada proveedor o cliente: cantidad × tasa = monto, y el total corrido."}
          </p>
        </div>
        <div className="cc-header-acciones">
          {modo === "corrientes" && usuario?.rol === "ADMIN" && <ImportarSaldosForm onImportado={cargar} />}
          {enConfirmaciones && (
            <button className="cc-historial-btn" onClick={() => setViendoHistorial(true)} title="Todas las confirmaciones del día, fila por fila">
              <History size={16} /> Historial
            </button>
          )}
          {/* En Confirmaciones no hay botón: el cliente se crea debajo de la búsqueda */}
          {puedeCrear && modo !== "cajas" && (
            <button className="cc-nueva-cuenta" onClick={() => setCreando(true)}>
              <Plus size={16} /> Nueva cuenta
            </button>
          )}
        </div>
      </div>

      {/* En Confirmaciones no van las tarjetas de Me deben / Yo debo */}
      {!enConfirmaciones && resumen.length > 0 && (
        <div className="cc-resumen">
          {resumen.flatMap(([moneda, t]) => [
            <div key={`${moneda}-me-deben`}>
              <span>Me deben · {moneda}</span>
              <strong>{montoTexto(t.meDeben, moneda)}</strong>
            </div>,
            <div key={`${moneda}-debo`} className="debo">
              <span>Yo debo · {moneda}</span>
              <strong>{montoTexto(t.debo, moneda)}</strong>
            </div>,
          ])}
        </div>
      )}

      <div className={`cc-layout ${seleccionada ? "con-hoja" : ""} ${enConfirmaciones ? "con-crear" : ""}`}>
        <aside className="cc-lista" aria-label="Cuentas">
          {!enConfirmaciones && (
            <div className="cc-buscar">
              <Search size={15} />
              <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar por nombre" aria-label="Buscar cuenta" />
            </div>
          )}
          {!enConfirmaciones && (
            <div className="cc-busca-transf">
              <div className="cc-buscar chico">
                <Search size={13} />
                <input value={buscaTransf} onChange={(e) => setBuscaTransf(e.target.value)} placeholder="Buscar transferencia: referencia, MTCN, quién envió" aria-label="Buscar transferencia" />
              </div>
              {hallazgos && (
                <ul className="cc-busca-transf-lista">
                  {hallazgos.length === 0 && <li className="vacio">No aparece en ningún movimiento</li>}
                  {hallazgos.slice(0, 30).map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setEncontrada(c);
                          abrir(c);
                          setBuscaTransf("");
                        }}
                      >
                        <b>{c.tercero_nombre}</b>
                        <span>
                          {c.movimiento_coincide!.descripcion} · {new Date(c.movimiento_coincide!.fecha).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", year: "2-digit" })} ·{" "}
                          {montoTexto(c.movimiento_coincide!.monto.replace(/^-/, ""), c.moneda_codigo)}
                          {c.movimiento_coincide!.cuantos > 1 ? ` · y ${c.movimiento_coincide!.cuantos - 1} más` : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {enConfirmaciones ? null : (
            <div className="cc-filtros">
              <div className="cc-chips" role="tablist">
                {chips.map((t) => (
                  <button key={t.valor} role="tab" aria-selected={chipActivo === t.valor} className={chipActivo === t.valor ? "activo" : ""} onClick={() => elegirChip(t.valor)}>
                    {t.etiqueta}
                  </button>
                ))}
              </div>
              <select value={canalId} onChange={(e) => (e.target.value === "personalizar" ? setPersonalizando(true) : setCanalId(e.target.value ? Number(e.target.value) : ""))} aria-label="Canal">
                <option value="">Todos los canales</option>
                {canales.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre.replace(/_/g, " ")}
                  </option>
                ))}
                {puedeCrear && <option value="personalizar">Personalizar…</option>}
              </select>
            </div>
          )}

          {error && <p className="cc-form-error cc-pad">{error}</p>}
          {cargando && <p className="cc-lista-aviso">Cargando…</p>}
          {!cargando && buscando && <p className="cc-lista-aviso cc-buscando">Buscando…</p>}
          {!cargando && !buscando && modo === "cajas" && buscar.trim().length === 1 && <p className="cc-lista-aviso">Escribí al menos 2 letras o números para buscar.</p>}
          {!buscando && modo === "cajas" && cuentas.length >= TOPE_BUSQUEDA_CAJAS && buscar.trim().length >= 2 && (
            <p className="cc-lista-aviso">Hay muchos resultados: se muestran los primeros. Escribí algo más (apellido, teléfono o referencia) para afinar.</p>
          )}
          {!cargando && !buscando && visibles.length === 0 && enOtrosModulos.length === 0 && !error && !(modo === "cajas" && buscar.trim().length === 1) && (
            <p className="cc-lista-aviso">
              {buscar || tipo || sentido || (canalId && modo !== "cajas")
                ? modo === "cajas"
                  ? "No hay ningún cliente con ese dato."
                  : "Ninguna cuenta coincide en Cuentas Corrientes."
                : enCobrar
                  ? "Nadie debe ni se le debe por ahora. Las cuentas con saldo aparecen acá solas."
                  : modo === "cajas"
                    ? "Buscá arriba por nombre, teléfono, cédula o referencia de la transferencia."
                    : "Todavía no hay cuentas. Creá la primera con «Nueva cuenta»."}
            </p>
          )}
          <ListaEnOtrosModulos lista={enOtrosModulos} etiqueta={modo === "cajas" ? "Llevar a Confirmaciones" : "Llevar aquí"} puedeTraer={puedeCrear || modo === "cajas"} onTraer={(c, monedaId) => void abrirCuentaAqui(c, monedaId)} />
          <ul className="cc-cuentas">
            {filas.map(({ c, todas }) => (
              <li key={c.id}>
                {/* la fila es un div (no un botón) para que el selector de qué es el cliente funcione adentro */}
                <div
                  role="button"
                  tabIndex={0}
                  className={`cc-fila-cuenta ${todas.some((x) => x.id === seleccionadaId) ? "activa" : ""}`}
                  onClick={() => abrir(c)}
                  onKeyDown={(e) => {
                    if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      abrir(c);
                    }
                  }}
                >
                  <span className="cc-cuenta-nombre">
                    {c.tercero_nombre}
                    {c.estado !== "DISPONIBLE" && <span className={`cc-estado-badge cc-estado-${c.estado.toLowerCase()}`}>{c.estado.toLowerCase()}</span>}
                    {enCobrar && c.modulo === "POR_COBRAR" && <span className="cc-estado-badge cc-estado-cobrar">solo por cobrar</span>}
                  </span>
                  <span className={`cc-cuenta-saldo ${todas.some(yoDebo) ? "cc-neg" : ""}`}>
                    {c.modulo === "CAJA"
                      ? sumaPorMoneda(todas, "saldo_actual")
                          .map(([moneda, v]) => montoTexto(v.replace(/^-/, ""), moneda))
                          .join(" · ") || montoTexto("0", c.moneda_codigo)
                      : montoTexto(c.saldo_actual, c.moneda_codigo)}
                  </span>
                  <span className="cc-cuenta-detalle">
                    {puedeCrear && !enConfirmaciones ? (
                      <select
                        className="cc-tipo-rapido"
                        value={c.tercero_tipo}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                        onChange={(e) => void cambiarTipo(c, e.target.value as TipoTercero)}
                        aria-label={`Qué es ${c.tercero_nombre}`}
                        title="Cambiar qué es: proveedor, cliente, eventual…"
                      >
                        <option value="PROVEEDOR">Proveedor</option>
                        <option value="CLIENTE">Cliente</option>
                        <option value="EVENTUAL">Eventual</option>
                        <option value="AMIGO">Amigo</option>
                        <option value="MIXTO">Mixto</option>
                      </select>
                    ) : c.tercero_tipo === "PROVEEDOR" ? (
                      "Proveedor"
                    ) : c.tercero_tipo === "CLIENTE" ? (
                      "Cliente"
                    ) : c.tercero_tipo === "AMIGO" ? (
                      "Amigo"
                    ) : c.tercero_tipo === "EVENTUAL" ? (
                      "Eventual"
                    ) : (
                      "Mixto"
                    )}
                    {c.canal_nombre === "SIN_BANCO" || enConfirmaciones ? "" : ` · ${c.canal_nombre.replace(/_/g, " ")}`}
                    {enConfirmaciones && c.tercero_telefono ? ` · ${c.tercero_telefono}` : ""}
                    {enConfirmaciones && c.tercero_identificacion ? ` · CC ${c.tercero_identificacion}` : ""}
                    {c.referencia ? ` · ${c.referencia}` : ""}
                    {todas.some(yoDebo) ? " · yo le debo" : todas.some(conSaldo) ? " · me debe" : ""}
                  </span>
                  <span className="cc-cuenta-detalle derecha">
                    {todas.some((x) => x.ultimo_movimiento)
                      ? new Date(Math.max(...todas.map((x) => (x.ultimo_movimiento ? new Date(x.ultimo_movimiento).getTime() : 0)))).toLocaleDateString("es-CO", { day: "numeric", month: "short" })
                      : "sin movimientos"}
                  </span>
                  {c.movimiento_coincide && (
                    <span className="cc-cuenta-coincide">
                      {c.movimiento_coincide.cuantos > 1 ? `Está en ${c.movimiento_coincide.cuantos} movimientos, el último: ` : "Está en: "}<b>{c.movimiento_coincide.descripcion}</b> ·{" "}
                      {new Date(c.movimiento_coincide.fecha).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "2-digit", year: "2-digit" })} ·{" "}
                      {montoTexto(c.movimiento_coincide.monto.replace(/^-/, ""), c.moneda_codigo)} · <u>ver el movimiento</u>
                    </span>
                  )}
                  {c.valor_moneda && c.modulo !== "CAJA" && (
                    <span className="cc-cuenta-hoy">
                      1 {c.moneda_codigo} = ${formatearMonto(c.valor_moneda)}
                      {conSaldo(c) && (
                        <>
                          {" "}
                          · en pesos <b>{montoTexto(multiplicarDecimales(c.saldo_actual, c.valor_moneda, 0), "COP")}</b>
                        </>
                      )}
                    </span>
                  )}
                  {todas.some((x) => /[1-9]/.test(x.vendido_hoy) || /[1-9]/.test(x.abonado_hoy)) && (
                    <span className="cc-cuenta-hoy">
                      Hoy: {c.modulo === "CAJA" ? "le compramos" : "le vendí"} <b>{sumaPorMoneda(todas, "vendido_hoy").map(([moneda, v]) => montoTexto(v, moneda)).join(" + ") || montoTexto("0", c.moneda_codigo)}</b> · {c.modulo === "CAJA" ? "le vendimos" : "me vendió o abonó"}{" "}
                      <b>{sumaPorMoneda(todas, "abonado_hoy").map(([moneda, v]) => montoTexto(v.replace(/^-/, ""), moneda)).join(" + ") || montoTexto("0", c.moneda_codigo)}</b>
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </aside>

        {seleccionada ? (
          <HojaCuenta
            key={`${seleccionada.id}-${seleccionada.moneda_id}`}
            cuenta={seleccionada}
            irA={irA && irA.cuentaId === seleccionada.id ? irA : null}
            abrirCon={abrirCon && abrirCon.cuentaId === seleccionada.id ? abrirCon.modo : null}
            capturas={capturasPara?.cuentaId === seleccionada.id ? capturasPara.archivos : null}
            onActualizar={() => {
              setVersionCliente((v) => v + 1);
              void cargar();
            }}
            resumenCliente={
              enConfirmaciones && cuentasCliente.length > 0 ? (
                <ResumenCliente
                  cuentas={cuentasCliente}
                  cuentaId={seleccionada.id}
                  terceroId={seleccionada.tercero_id}
                  version={versionCliente}
                  onElegirCuenta={(id) => {
                    setIrA(null);
                    setSeleccionadaId(id);
                  }}
                  onVerMovimiento={(m) => {
                    setIrA({ cuentaId: m.cuenta_id, id: m.id, fecha: m.fecha, clave: Date.now() });
                    setSeleccionadaId(m.cuenta_id);
                  }}
                />
              ) : null
            }
            onVolver={() => setSeleccionadaId(null)}
            medio={enConfirmaciones ? (canales.find((c) => c.id === canalId) ?? null) : null}
            medios={enConfirmaciones ? bancosConfirmaciones : []}
            onElegirMedio={setCanalId}
            // el movimiento se entregó en otra moneda: se abre la cuenta del mismo cliente en esa moneda (buscándolo por nombre)
            onAbrirCuenta={(id) => {
              setBuscar(seleccionada.tercero_nombre);
              setSeleccionadaId(id);
              setVersionCliente((v) => v + 1);
              void cargar();
            }}
          />
        ) : enConfirmaciones && puedeCrear ? (
          // Confirmaciones: sin cliente abierto, el formulario para registrar uno nuevo está siempre a la vista
          <div className="cc-hoja cc-crear-panel">
            <NuevaCuentaModal
              enLinea
              canales={canales}
              modulo="CAJA"
              medio={canales.find((c) => c.id === canalId) ?? null}
              onElegirMedio={setCanalId}
              onPersonalizar={() => setPersonalizando(true)}
              onCerrar={() => {}}
              onClienteExistente={abrirClienteExistente}
              onCreada={async (c, seguirCon) => {
                await cargar();
                setAbrirCon(seguirCon ? { cuentaId: c.id, modo: seguirCon } : null);
                setSeleccionadaId(c.id);
              }}
            />
          </div>
        ) : (
          <div className="cc-hoja cc-hoja-vacia">
            <p>Elegí una cuenta para ver su hoja y cargar movimientos.</p>
          </div>
        )}
      </div>

      {creando && (
        <NuevaCuentaModal
          canales={canales}
          modulo={enCobrar ? "POR_COBRAR" : modo === "cajas" ? "CAJA" : "CORRIENTE"}
          onPersonalizar={() => setPersonalizando(true)}
          onCerrar={() => setCreando(false)}
          onClienteExistente={async (terceroId, capturas) => {
            const abierto = !enCobrar && (await abrirClienteExistente(terceroId, capturas));
            if (abierto) setCreando(false);
            return abierto;
          }}
          onCreada={async (c) => {
            setCreando(false);
            setBuscar("");
            setTipo("");
            setSentido("");
            setCanalId("");
            await cargar();
            setSeleccionadaId(c.id);
          }}
        />
      )}
      {personalizando && (
        <PersonalizarCanalesModal
          canales={canales}
          onCambio={(lista) => {
            setCanales(lista);
            if (canalId !== "" && !lista.some((c) => c.id === canalId)) setCanalId("");
          }}
          onCerrar={() => setPersonalizando(false)}
        />
      )}
    </div>
  );
}
