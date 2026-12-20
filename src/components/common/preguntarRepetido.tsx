import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Modal } from "./Modal";
import "./preguntarRepetido.css";

/**
 * ¿Es el mismo movimiento o es otro cliente? Ventana con dos botones (sin escribir nada): en taquilla llegan varias
 * personas seguidas a cambiar un billete de 100 y la cola no puede esperar. Responde true si se registra igual.
 */
export function preguntarRepetido(mensaje: string): Promise<boolean> {
  return new Promise((resolver) => {
    const contenedor = document.createElement("div");
    document.body.appendChild(contenedor);
    const raiz = createRoot(contenedor);
    const terminar = (registrar: boolean) => {
      raiz.unmount();
      contenedor.remove();
      resolver(registrar);
    };
    raiz.render(<VentanaRepetido mensaje={mensaje} onResponder={terminar} />);
  });
}

function VentanaRepetido({ mensaje, onResponder }: { mensaje: string; onResponder: (registrar: boolean) => void }) {
  const registrar = useRef<HTMLButtonElement>(null);
  // Enter registra (lo más común en la cola: es otro cliente); Esc no registra
  useEffect(() => registrar.current?.focus(), []);
  return (
    <Modal titulo="¿Es otro cliente?" onCerrar={() => onResponder(false)}>
      <div className="repetido">
        <p className="repetido-mensaje">{mensaje.replace(/\s*Miralo en la lista de movimientos\.?$/, "")}</p>
        <p className="repetido-ayuda">
          Si es <b>otra persona</b> con el mismo monto, registralo. Si es el <b>mismo</b> que ya se registró (la pantalla tardó en responder), no lo registres otra vez.
        </p>
        <div className="repetido-botones">
          <button type="button" className="repetido-no" onClick={() => onResponder(false)}>
            Es el mismo, no registrar
          </button>
          <button type="button" className="repetido-si" ref={registrar} onClick={() => onResponder(true)}>
            Es otro cliente, registrar
          </button>
        </div>
      </div>
    </Modal>
  );
}
