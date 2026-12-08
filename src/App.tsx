import { NuevaVersion } from "./components/common/NuevaVersion";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { AppRoutes } from "./routes/AppRoutes";
import "./styles/global.css";

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
        <NuevaVersion />
      </AuthProvider>
    </BrowserRouter>
  );
}