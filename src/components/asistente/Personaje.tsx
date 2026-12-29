import { useEffect, useRef, useState } from "react";
import { crearAvatar, type Avatar, type EstadoAvatar } from "./avatar3d";

/** El personaje 3D dentro de su círculo. Sin WebGL queda la inicial. */
export default function Personaje({ estado, inicial }: { estado: EstadoAvatar; inicial: string }) {
  const caja = useRef<HTMLSpanElement>(null);
  const avatar = useRef<Avatar | null>(null);
  const [sinWebgl, setSinWebgl] = useState(false);

  useEffect(() => {
    try {
      avatar.current = crearAvatar(caja.current!);
    } catch {
      setSinWebgl(true);
    }
    return () => {
      avatar.current?.destruir();
      avatar.current = null;
    };
  }, []);
  useEffect(() => avatar.current?.ponerEstado(estado), [estado]);

  return (
    <span ref={caja} className="sofia-lienzo">
      {sinWebgl && <span className="sofia-letra">{inicial}</span>}
    </span>
  );
}
