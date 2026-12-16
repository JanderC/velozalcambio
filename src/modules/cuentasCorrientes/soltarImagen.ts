// Arrastrar una imagen al sistema (por ejemplo desde WhatsApp en pantalla dividida).
// Según de dónde venga, lo que se suelta es un archivo, una imagen incrustada (data:) o solo un enlace.
// Los archivos y las imágenes incrustadas se leen siempre. Un enlace se intenta descargar; los de WhatsApp no se
// pueden (son blob: de la pestaña de WhatsApp o archivos cifrados .enc), y ahí se explica cómo pasarla.

export const AVISO_ENLACE_WHATSAPP =
  "Desde WhatsApp Web llega solo un enlace, no la imagen. Hacé clic derecho en la imagen → Copiar imagen y acá Ctrl+V. " +
  `Para poder arrastrarla, instalá la extensión del sistema (una vez por computador): ${typeof location !== "undefined" ? location.origin : ""}/extension-whatsapp.zip`;

/** ¿Lo que se está arrastrando puede ser una imagen? (para mostrar la zona de soltar y evitar que el navegador abra el enlace) */
export function puedeSerImagen(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  const tipos = [...dt.types];
  return tipos.includes("Files") || tipos.includes("text/uri-list") || tipos.includes("text/html");
}

function enlacesDe(dt: DataTransfer): string[] {
  const enlaces: string[] = [];
  const html = dt.getData("text/html");
  if (html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    for (const img of doc.querySelectorAll("img")) if (img.src) enlaces.push(img.getAttribute("src") ?? img.src);
    for (const a of doc.querySelectorAll("a")) if (a.href) enlaces.push(a.getAttribute("href") ?? a.href);
  }
  for (const linea of (dt.getData("text/uri-list") || dt.getData("text/plain") || "").split(/\r?\n/)) {
    const u = linea.trim();
    if (u && !u.startsWith("#") && /^(https?:|data:|blob:)/i.test(u)) enlaces.push(u);
  }
  return [...new Set(enlaces)];
}

async function descargar(url: string): Promise<File | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) return null;
    const ext = blob.type.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
    return new File([blob], `arrastrada.${ext}`, { type: blob.type });
  } catch {
    return null; // otro sitio que no deja descargarla (CORS), un blob: de otra pestaña…
  }
}

/** Las imágenes que trae lo que se soltó; si no trae ninguna legible, un aviso para la persona. */
export async function imagenesDelArrastre(dt: DataTransfer): Promise<{ imagenes: File[]; aviso: string | null }> {
  const archivos = [...dt.files].filter((f) => f.type.startsWith("image/"));
  if (archivos.length) return { imagenes: archivos, aviso: null };
  const deItems = [...dt.items]
    .filter((i) => i.kind === "file" && i.type.startsWith("image/"))
    .map((i) => i.getAsFile())
    .filter((f): f is File => !!f);
  if (deItems.length) return { imagenes: deItems, aviso: null };

  // (los datos del arrastre solo se pueden leer durante el evento: primero se sacan los enlaces, después se descargan)
  const enlaces = enlacesDe(dt);
  if (!enlaces.length) return { imagenes: [], aviso: null };
  for (const url of enlaces) {
    const f = await descargar(url);
    if (f) return { imagenes: [f], aviso: null };
  }
  const deWhatsApp = enlaces.some((u) => /whatsapp|^blob:/i.test(u));
  return {
    imagenes: [],
    aviso: deWhatsApp ? AVISO_ENLACE_WHATSAPP : "Lo que se soltó es un enlace y la imagen no se pudo descargar. Copiá la imagen (clic derecho → Copiar imagen) y pegala acá con Ctrl+V.",
  };
}
