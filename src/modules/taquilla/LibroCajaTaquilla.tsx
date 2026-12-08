import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { ApiError } from "../../api/client";
import type { LibroDeCaja } from "../../api/cajaFuerte.api";
import { getMovimientosCajaTaquilla } from "../../api/taquilla.api";
import { TablaLibroCaja } from "../cajaFuerte/TablaLibroCaja";

const POR_PAGINA = 25;

/**
 * Todo lo que entró y salió de la caja de esta taquilla, fila por fila como en Excel, con buscador: por cliente,
 * referencia, descripción o quién lo hizo, en todo el historial (no solo en los días elegidos).
 */
export function LibroCajaTaquilla() {
  const [buscar, setBuscar] = useState("");
  const [buscado, setBuscado] = useState(""); // lo escrito, después de una pausa
  const [moneda, setMoneda] = useState("");
  const [tipo, setTipo] = useState("");
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<LibroDeCaja | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setBuscado(buscar);
      setPagina(1);
    }, 350);
    return () => clearTimeout(t);
  }, [buscar]);

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    getMovimientosCajaTaquilla({ pagina, porPagina: POR_PAGINA, moneda, tipo, buscar: buscado })
      .then((d) => {
        if (!vigente) return;
        setDatos(d);
        setError(null);
      })
      .catch((e) => vigente && setError(e instanceof ApiError ? e.message : "No se pudieron cargar los movimientos."))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [pagina, moneda, tipo, buscado]);

  const pag = datos?.paginacion;
  return (
    <div>
      <div className="lc-barra">
        <label className="lc-buscar">
          <Search size={15} />
          <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar cliente, referencia, descripción o quién lo hizo…" aria-label="Buscar movimientos" autoComplete="off" />
          {buscar && (
            <button type="button" onClick={() => setBuscar("")} aria-label="Borrar búsqueda">
              ×
            </button>
          )}
        </label>
        <select
          value={moneda}
          onChange={(e) => {
            setMoneda(e.target.value);
            setPagina(1);
          }}
          aria-label="Moneda"
        >
          <option value="">Todas las monedas</option>
          <option value="COP">Pesos</option>
          <option value="USD">Dólares</option>
          <option value="EUR">Euros</option>
        </select>
        <select
          value={tipo}
          onChange={(e) => {
            setTipo(e.target.value);
            setPagina(1);
          }}
          aria-label="Ingreso o egreso"
        >
          <option value="">Ingresos y egresos</option>
          <option value="INGRESO">Solo ingresos</option>
          <option value="EGRESO">Solo egresos</option>
        </select>
        {pag && <span className="lc-resumen">{pag.total} movimientos</span>}
      </div>
      {error && <p className="cc-form-error">{error}</p>}
      <TablaLibroCaja
        movimientos={datos?.movimientos ?? []}
        buscar={buscado}
        cargando={cargando}
        vacio={buscado || moneda || tipo ? "Ningún movimiento coincide con la búsqueda." : "Todavía no hay movimientos en esta caja."}
      />
      {pag && pag.paginas > 1 && (
        <nav className="lc-paginas" aria-label="Páginas">
          <span>
            Página {pag.pagina} de {pag.paginas}
          </span>
          <div>
            <button type="button" onClick={() => setPagina(1)} disabled={pag.pagina === 1}>
              Primera
            </button>
            <button type="button" onClick={() => setPagina(pag.pagina - 1)} disabled={pag.pagina === 1}>
              Anterior
            </button>
            <button type="button" onClick={() => setPagina(pag.pagina + 1)} disabled={pag.pagina === pag.paginas}>
              Siguiente
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
