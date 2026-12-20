import { useEffect, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Modal } from "./Modal";
import "./preguntarRepetido.css";

type Textos = { titulo: string; ayuda: ReactNode; si: string; no: string; enfocarSi: boolean };

const TAQUILLA: Textos = {
  titulo: "¿Es otro cliente?",
  ayuda: (
    <>
      Si es <b>otra persona</b> con el mismo monto, registralo. Si es el <b>mismo</b> que ya se registró (la pantalla tardó en responder), no lo registres otra vez.
    </>
  ),
  si: "Es otro cliente, registrar",
  no: "Es el mismo, no registrar",
  enfocarSi: true,
};

export const TEXTOS_CONFIRMACION: Textos = {
  titulo: "¿Es otra transferencia?",
  ayuda: (
    <>
      Revisá el comprobante. Si es <b>otra transferencia</b> del mismo monto, registrala. Si es la <b>misma</b> que ya se cargó, no la registres otra vez.
    </>
  ),
  si: "Es otra transferencia, registrar",
  no: "Es la misma, no registrar",
  enfocarSi: false,
};

/**
 * ¿Es el mismo movimiento o es otro? Ventana con dos botones (sin escribir nada): en taquilla llegan varias
 * personas seguidas a cambiar un billete de 100 y la cola no puede esperar. Responde true si se registra igual.
 */
export function preguntarRepetido(mensaje: string, textos: Textos = TAQUILLA): Promise<boolean> {
  return new Promise((resolver) => {
    const contenedor = document.createElement("div");
    document.body.appendChild(contenedor);
    const raiz = createRoot(contenedor);
    const terminar = (registrar: boolean) => {
      raiz.unmount();
      contenedor.remove();
      resolver(registrar);
    };
    raiz.render(<VentanaRepetido mensaje={mensaje} textos={textos} onResponder={terminar} />);
  });
}

function VentanaRepetido({ mensaje, textos, onResponder }: { mensaje: string; textos: Textos; onResponder: (registrar: boolean) => void }) {
  const si = useRef<HTMLButtonElement>(null);
  const no = useRef<HTMLButtonElement>(null);
  // Enter responde el botón enfocado; Esc no registra
  useEffect(() => (textos.enfocarSi ? si : no).current?.focus(), [textos]);
  return (
    <Modal titulo={textos.titulo} onCerrar={() => onResponder(false)}>
      <div className="repetido">
        <p className="repetido-mensaje">{mensaje.replace(/\s*Miralo en la lista de movimientos\.?$/, "")}</p>
        <p className="repetido-ayuda">{textos.ayuda}</p>
        <div className="repetido-botones">
          <button type="button" className="repetido-no" ref={no} onClick={() => onResponder(false)}>
            {textos.no}
          </button>
          <button type="button" className="repetido-si" ref={si} onClick={() => onResponder(true)}>
            {textos.si}
          </button>
        </div>
      </div>
    </Modal>
  );
}
