import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { Pedido } from "../components/asistente/navegacion";

/**
 * Lo que Sofía pide abrir al llevar a una página (una pestaña, una ventana, algo en el buscador), aunque ya se esté en
 * ella. Llega con la navegación, se atiende una sola vez y se borra: así «atrás» o recargar no lo vuelven a abrir.
 */
export function usePedido(atender: (pedido: Pedido) => void, listo = true) {
  const { pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const pedido = (state as { pedido?: Pedido } | null)?.pedido;
  const atiende = useRef(atender);
  atiende.current = atender;
  useEffect(() => {
    if (!pedido || !listo) return;
    atiende.current(pedido);
    navigate({ pathname, search, hash }, { replace: true, state: null });
  }, [pedido, listo]);
}
