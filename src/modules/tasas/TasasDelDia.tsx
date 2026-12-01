import { useState } from "react";
import { Link2, Sparkles } from "lucide-react";
import { leerNumero } from "../../utils/montos";
import { guardarUnaTasa, preferenciaTasa, recordarPreferenciaTasa, type PreferenciaTasa, type Sugerencia } from "./tablero";
import "./tableroTasas.css";

/** ¿La tasa escrita es la del tablero? (la que coincide, entre las que aplican) */
export function tasaDelTablero(escrita: string, sugerencias: Sugerencia[]): Sugerencia | null {
  const n = leerNumero(escrita)?.replace(/^-/, "");
  if (!n || !/[1-9]/.test(n)) return null;
  return sugerencias.find((s) => leerNumero(s.valor)?.replace(/^-/, "") === n) ?? null;
}

/** La etiqueta debajo de un campo de tasa que tiene la del tablero: "Tablero · Dólar compra 100-50". */
export function MarcaTablero({ sugerencia }: { sugerencia: Sugerencia | null }) {
  if (!sugerencia) return null;
  return (
    <span className="td-marca" title="Esta tasa viene del tablero de tasas (la del día). Si se cambia a mano, deja de estar vinculada.">
      <Link2 size={11} /> Tablero · {sugerencia.etiqueta}
    </span>
  );
}

/**
 * Las tasas del día que aplican a este movimiento, para tocarlas y ponerlas. La principal va primero. Si se quiere usar
 * otra, se escribe a mano: no obliga.
 */
export function ChipsTasaDelDia({ sugerencias, actual, onElegir }: { sugerencias: Sugerencia[]; actual: string; onElegir: (s: Sugerencia) => void }) {
  if (!sugerencias.length) return null;
  return (
    <div className="td-chips" role="group" aria-label="Tasa del día">
      <span>
        <Sparkles size={13} /> Tasa del día
      </span>
      {sugerencias.slice(0, 5).map((s, i) => (
        <button
          key={s.clave}
          type="button"
          className={`${i === 0 ? "principal" : ""} ${actual.trim() === s.valor ? "activo" : ""}`}
          onClick={() => onElegir(s)}
          title={`${s.etiqueta}: ${s.valor}${s.porcentaje ? " %" : ""}`}
        >
          <small>{s.etiqueta}</small> {s.valor}
          {s.porcentaje ? "%" : ""}
        </button>
      ))}
    </div>
  );
}

export interface PropuestaTasa {
  clave: string;
  etiqueta: string;
  nueva: string; // como número ("3250")
  actual: string; // como se ve ("3.280")
}

/**
 * Se usó otra tasa que la del día: ¿se guarda como la nueva tasa del día? Nunca se guarda sola: se pregunta, y solo
 * cambia si la persona dice que sí. "Seguir con la del día" sí queda recordado (y deja de preguntar).
 * Una tasa muy lejos de la del día (más de 15 % arriba o abajo) es la de un cliente o un error: ni se pregunta.
 */
export function decidirTasaUsada(usuarioId: number, p: PropuestaTasa, preguntar: (p: PropuestaTasa) => void, _avisar?: (texto: string) => void) {
  if (preferenciaTasa(usuarioId) === "no-guardar") return;
  const delDia = Number(p.actual.replace(/\./g, "").replace(",", "."));
  const nueva = Number(p.nueva);
  if (!(delDia > 0) || !(nueva > 0) || Math.abs(nueva - delDia) / delDia > 0.15) return;
  preguntar(p);
}

export function AvisoGuardarTasa({ usuarioId, propuesta, onListo }: { usuarioId: number; propuesta: PropuestaTasa; onListo: (texto?: string) => void }) {
  const [enviando, setEnviando] = useState(false);
  const nueva = propuesta.nueva.replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  async function responder(p: PreferenciaTasa | "guardar") {
    // "sí" vale solo para esta vez; "no, seguir con la del día" queda recordado
    if (p === "no-guardar") recordarPreferenciaTasa(usuarioId, p);
    if (p !== "guardar") return onListo();
    setEnviando(true);
    try {
      await guardarUnaTasa(propuesta.clave, propuesta.nueva);
      onListo(`Listo: la tasa del día de ${propuesta.etiqueta} ahora es ${nueva}.`);
    } catch {
      onListo("No se pudo guardar la tasa del día.");
    }
  }
  return (
    <div className="td-propuesta" role="alertdialog" aria-label="Guardar la tasa usada">
      <p>
        Usaste <b>{nueva}</b>, y la tasa del día de <b>{propuesta.etiqueta}</b> es <b>{propuesta.actual}</b>. ¿La guardo como la nueva tasa del día?
      </p>
      <div>
        <button type="button" className="si" onClick={() => void responder("guardar")} disabled={enviando}>
          Sí, guardar {nueva}
        </button>
        <button type="button" onClick={() => void responder("no-guardar")} disabled={enviando}>
          No, seguir con {propuesta.actual}
        </button>
      </div>
      <small>Si dices que no, no vuelve a preguntar (se cambia en Tasas). El tablero solo cambia si dices que sí.</small>
    </div>
  );
}

/** En Tasas: qué hacer cuando en una cuenta se usa otra tasa (lo que se respondió la primera vez). */
export function PreferenciaTasaUsada({ usuarioId }: { usuarioId: number }) {
  const [pref, setPref] = useState<PreferenciaTasa>(() => preferenciaTasa(usuarioId));
  const elegir = (p: PreferenciaTasa) => {
    recordarPreferenciaTasa(usuarioId, p);
    setPref(p);
  };
  return (
    <div className="td-pref">
      <span>Cuando uses otra tasa en un movimiento:</span>
      {(
        [
          ["preguntar", "Preguntarme si la guardo"],
          ["no-guardar", "Seguir con la del día"],
        ] as [PreferenciaTasa, string][]
      ).map(([p, t]) => (
        <button key={p} type="button" className={pref === p ? "activo" : ""} onClick={() => elegir(p)} aria-pressed={pref === p}>
          {t}
        </button>
      ))}
    </div>
  );
}
