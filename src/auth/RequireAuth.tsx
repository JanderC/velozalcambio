import { Component, lazy, Suspense, type ReactNode } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./useAuth";
import { BurbujaWhatsapp } from "../components/whatsapp/BurbujaWhatsapp";

// Sofía, la asistente de los dueños. Se descarga aparte y solo en sesiones ADMIN: el resto no baja nada
const AsistenteSofia = lazy(() => import("../components/asistente/AsistenteSofia"));

/** Si ella falla (o su archivo ya no existe porque se publicó una versión nueva), el sistema sigue sin ella. */
class SinRomper extends Component<{ children: ReactNode }, { roto: boolean }> {
  state = { roto: false };
  static getDerivedStateFromError() {
    return { roto: true };
  }
  render() {
    return this.state.roto ? null : this.props.children;
  }
}

export function RequireAuth() {
  const { usuario, cargando } = useAuth();

  if (cargando) return null; // evita un parpadeo a /login mientras se lee localStorage
  if (!usuario) return <Navigate to="/login" replace />;

  return (
    <>
      <Outlet />
      {/* La burbuja de WhatsApp acompaña en todos los módulos: avisa cuando un cliente escribe y deja responder ahí mismo */}
      <BurbujaWhatsapp />
      {/* la asistente: el servidor decide quién la ve (solo los dueños) */}
      {usuario.rol === "ADMIN" && (
        <SinRomper>
          <Suspense fallback={null}>
            <AsistenteSofia usuarioId={usuario.id} />
          </Suspense>
        </SinRomper>
      )}
    </>
  );
}
