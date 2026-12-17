import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
// Se quitó el borrador de Confirmaciones: se limpia lo que hubiera quedado guardado en el navegador
try {
  indexedDB.deleteDatabase("veloz-borradores");
  for (const k of Object.keys(sessionStorage)) if (k.startsWith("cc-vista-")) sessionStorage.removeItem(k);
} catch {
  // sin almacenamiento: nada que limpiar
}
