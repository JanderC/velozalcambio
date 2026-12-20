import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const POR_PAGINA = 10;

/** Página actual de una lista (vuelve a la 1 si la lista se achica). */
export function usePagina<T>(lista: T[], porPagina = POR_PAGINA) {
  const [pagina, setPagina] = useState(1);
  const total = Math.max(1, Math.ceil(lista.length / porPagina));
  useEffect(() => {
    if (pagina > total) setPagina(total);
  }, [pagina, total]);
  const actual = Math.min(pagina, total);
  return { pagina: actual, total, setPagina, visibles: lista.slice((actual - 1) * porPagina, actual * porPagina) };
}

export function Paginador({ pagina, total, setPagina }: { pagina: number; total: number; setPagina: (p: number) => void }) {
  if (total <= 1) return null;
  return (
    <div className="paginador" onClick={(e) => e.stopPropagation()}>
      <button type="button" onClick={() => setPagina(pagina - 1)} disabled={pagina <= 1} aria-label="Página anterior">
        <ChevronLeft size={16} />
      </button>
      <span>
        Página <b>{pagina}</b> de {total}
      </span>
      <button type="button" onClick={() => setPagina(pagina + 1)} disabled={pagina >= total} aria-label="Página siguiente">
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
