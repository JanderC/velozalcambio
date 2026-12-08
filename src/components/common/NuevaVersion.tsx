import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

// El sistema queda abierto todo el día en taquilla y confirmaciones: una pestaña abierta sigue con el código viejo
// aunque ya se haya subido una versión nueva. Cada pocos minutos se mira si el index.html publicado apunta a otro
// archivo de la aplicación; si cambió, se avisa para recargar.
const CADA = 3 * 60 * 1000;

/** El nombre del script principal del index.html (index-XXXX.js): cambia en cada versión publicada. */
function scriptDe(html: string) {
  return /\/assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? null;
}

export function NuevaVersion() {
  const [hayNueva, setHayNueva] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV) return; // en desarrollo no hay versiones publicadas
    const actual = scriptDe(document.documentElement.innerHTML);
    if (!actual) return;
    const revisar = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const html = await (await fetch(`/?v=${Date.now()}`, { cache: "no-store" })).text();
        const publicado = scriptDe(html);
        if (publicado && publicado !== actual) setHayNueva(true);
      } catch {
        // sin conexión: se vuelve a intentar en la próxima vuelta
      }
    };
    const reloj = setInterval(revisar, CADA);
    document.addEventListener("visibilitychange", revisar);
    return () => {
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", revisar);
    };
  }, []);

  if (!hayNueva) return null;
  return (
    <div className="nueva-version" role="status">
      <span>Hay una versión nueva del sistema con mejoras.</span>
      <button type="button" onClick={() => window.location.reload()}>
        <RefreshCw size={15} /> Actualizar
      </button>
    </div>
  );
}
