// Corre dentro de WhatsApp Web. Las imágenes de WhatsApp son "blob:" que solo puede leer la pestaña de WhatsApp:
// al arrastrarlas a otra página llega un enlace que esa página no puede abrir. Esto las lee acá (cuando el mouse pasa
// por encima) y al arrastrar agrega la imagen de verdad: como archivo y como imagen incrustada.
(() => {
  const listas = new Map(); // src blob: → { blob, dataUrl } (o null mientras se lee)
  const MAXIMO = 60; // las últimas que se vieron; las más viejas se sueltan

  function imagenDe(el) {
    if (!el || !el.closest) return null;
    const img = el.closest("img") || el.querySelector?.("img");
    const src = img && (img.currentSrc || img.src);
    return src && src.startsWith("blob:") ? { img, src } : null;
  }

  async function preparar(src) {
    if (listas.has(src)) return;
    listas.set(src, null);
    try {
      const blob = await (await fetch(src)).blob();
      if (!blob.type.startsWith("image/")) return listas.delete(src);
      const dataUrl = await new Promise((ok, mal) => {
        const r = new FileReader();
        r.onload = () => ok(r.result);
        r.onerror = mal;
        r.readAsDataURL(blob);
      });
      listas.set(src, { blob, dataUrl });
      while (listas.size > MAXIMO) listas.delete(listas.keys().next().value);
    } catch {
      listas.delete(src);
    }
  }

  // se prepara al pasar el mouse (dragstart no puede esperar a leerla)
  document.addEventListener("mouseover", (e) => {
    const i = imagenDe(e.target);
    if (i) preparar(i.src);
  }, true);
  document.addEventListener("mousedown", (e) => {
    const i = imagenDe(e.target);
    if (i) preparar(i.src);
  }, true);

  document.addEventListener("dragstart", (e) => {
    const i = imagenDe(e.target);
    const lista = i && listas.get(i.src);
    if (!lista || !e.dataTransfer) return;
    const ext = (lista.blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
    try {
      e.dataTransfer.items.add(new File([lista.blob], `whatsapp.${ext}`, { type: lista.blob.type }));
    } catch {
      // algunos navegadores no dejan agregar archivos: queda la imagen incrustada
    }
    e.dataTransfer.setData("text/html", `<img src="${lista.dataUrl}">`);
    e.dataTransfer.effectAllowed = "copy";
  }, true);
})();
