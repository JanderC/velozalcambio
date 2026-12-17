import type { SolicitudTaquilla } from "../../api/taquilla.api";

const hora = (f: string) => new Date(f).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit" });

/** Dónde quedó confirmada una transferencia: "Confirmado en Taquilla 2 · por Gisbel · 10:42". */
export function textoConfirmada(s: SolicitudTaquilla) {
  return [`Confirmado ${s.confirmado_caja_nombre ? `en ${s.confirmado_caja_nombre}` : "en Confirmaciones"}`, s.confirmado_por_nombre ? `por ${s.confirmado_por_nombre}` : null, s.confirmado_en ? hora(s.confirmado_en) : null]
    .filter(Boolean)
    .join(" · ");
}
