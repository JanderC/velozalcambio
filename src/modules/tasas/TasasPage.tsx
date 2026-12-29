import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Header } from "../../components/common/Header";
import { usePedido } from "../../hooks/usePedido";
import { useAuth } from "../../auth/useAuth";
import { getTasasPublicas, getTrmColombia, getHistoricoMercado, type TasaPublica } from "../../api/tasas.api";
import { TrmColombiaPanel } from "./TrmColombiaPanel";
import { TasaDelDiaPanel } from "./TasaDelDiaPanel";
import { MercadoDashboard } from "./MercadoDashboard";
import { TasasExternasPanel } from "./TasasExternasPanel";
import { TableroTasas } from "./TableroTasas";
import { ComisionesPorMedio } from "./ComisionesPorMedio";
import { ROLES_REGISTRO_TASAS } from "./tasas.roles";
import "./tasas.css";

const SECCIONES = [
  { id: "seccion-tasa-dia", label: "Tasa del Día" },
  { id: "seccion-trm", label: "TRM Colombia" },
  { id: "seccion-mercado", label: "Mercado Venezuela" },
  { id: "seccion-externas", label: "Fuentes Externas" },
  { id: "seccion-internas", label: "Tasas Internas" },
];

function irASeccion(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

interface ResumenEjecutivo {
  trmHoy: number | null;
  paraleloVenezuela: number | null;
}

// Tablero de consulta: el personal se guía acá durante el día. Solo lectura;
// la carga de tasas vive en /tasas/registro.
export function TasasPage() {
  const { usuario } = useAuth();
  const puedeRegistrar = usuario != null && ROLES_REGISTRO_TASAS.includes(usuario.rol);

  const [tasasHoy, setTasasHoy] = useState<TasaPublica[]>([]);
  const [resumen, setResumen] = useState<ResumenEjecutivo | null>(null);
  const [seccionActiva, setSeccionActiva] = useState("seccion-tasa-dia");
  // lo principal es la Tasa del día; la TRM, el mercado y las demás fuentes se abren con el botón
  const [verMas, setVerMas] = useState(false);
  // Sofía puede llevar a la TRM, al mercado o a las otras fuentes: se despliega y se baja hasta ahí
  usePedido(({ ver }) => {
    if (!ver) return;
    setVerMas(true);
    setTimeout(() => irASeccion(`seccion-${ver}`), 150); // que la sección ya esté pintada
  });

  useEffect(() => {
    getTasasPublicas().then(setTasasHoy).catch(() => setTasasHoy([]));
    Promise.all([getTrmColombia().catch(() => null), getHistoricoMercado(1).catch(() => null)]).then(([trm, mercado]) =>
      setResumen({
        trmHoy: trm?.actual?.valor ?? null,
        paraleloVenezuela: mercado?.metricas.paraleloActual ?? null,
      })
    );
  }, []);

  // Resalta en la barra de navegación la sección que está en pantalla
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setSeccionActiva(entry.target.id);
        });
      },
      { rootMargin: "-20% 0px -70% 0px" }
    );
    SECCIONES.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [verMas]);

  const tasaInternaPrincipal = tasasHoy[0] ?? null;

  return (
    <div className="tasas-page">
      <Header />

      <div className="tasas-header">
        <div>
          <h1>Tablero de Tasas</h1>
          <p>Consulta rápida para atender al cliente: precios del día, TRM oficial y mercado venezolano.</p>
        </div>

      </div>

      {/* ---------- Lo principal: la Tasa del día, como se publica (y se actualiza ahí mismo) ---------- */}
      <section className="tasas-seccion tasas-tablero">
        <TableroTasas puedeEditar={puedeRegistrar} />
        <ComisionesPorMedio puedeEditar={puedeRegistrar} />
      </section>

      <div className="tasas-ver-mas">
        <button type="button" onClick={() => setVerMas((v) => !v)} aria-expanded={verMas}>
          {verMas ? <ChevronUp size={16} /> : <ChevronDown size={16} />} {verMas ? "Ocultar TRM y mercado" : "Ver TRM, mercado y otras fuentes"}
        </button>
      </div>

      {verMas && (
      <>
      {/* ---------- Resumen ejecutivo ---------- */}
      <div className="tasas-resumen-strip">
        <div className="resumen-item">
          <span className="resumen-label">TRM Colombia hoy</span>
          <span className="resumen-valor">
            {resumen?.trmHoy != null ? `$${resumen.trmHoy.toLocaleString("es-CO", { maximumFractionDigits: 2 })}` : "—"}
          </span>
        </div>
        <div className="resumen-divisor" />
        <div className="resumen-item">
          <span className="resumen-label">Paralelo Venezuela (USD)</span>
          <span className="resumen-valor">
            {resumen?.paraleloVenezuela != null ? resumen.paraleloVenezuela.toLocaleString("es-VE") : "—"}
          </span>
        </div>
        <div className="resumen-divisor" />
        <div className="resumen-item">
          <span className="resumen-label">Tasa interna principal</span>
          <span className="resumen-valor">
            {tasaInternaPrincipal
              ? `${tasaInternaPrincipal.moneda_origen}/${tasaInternaPrincipal.moneda_destino} · ${Number(tasaInternaPrincipal.valor).toLocaleString("es-CO")}`
              : "—"}
          </span>
        </div>
      </div>

      {/* ---------- Navegación rápida ---------- */}
      <nav className="tasas-nav-pills">
        {SECCIONES.map((s) => (
          <button key={s.id} className={seccionActiva === s.id ? "activo" : ""} onClick={() => irASeccion(s.id)}>
            {s.label}
          </button>
        ))}
      </nav>

      <section id="seccion-tasa-dia" className="tasas-seccion">
        <TasaDelDiaPanel />
      </section>

      <section id="seccion-trm" className="tasas-seccion">
        <TrmColombiaPanel />
      </section>

      <section id="seccion-mercado" className="tasas-seccion">
        <MercadoDashboard />
      </section>

      <section id="seccion-externas" className="tasas-seccion">
        <TasasExternasPanel />
      </section>

      <section id="seccion-internas" className="tasas-seccion">
        <div className="tasas-internas">
          <h3>Tasas internas vigentes</h3>
          {tasasHoy.length === 0 ? (
            <p className="tasas-vacio-texto">Todavía no hay tasas registradas.</p>
          ) : (
            <div className="tasas-hoy">
              {tasasHoy.map((t) => (
                <div className="tasa-card" key={`${t.moneda_origen}-${t.moneda_destino}`}>
                  <div className="tasa-card-par">{t.moneda_origen} / {t.moneda_destino}</div>
                  <div className="tasa-card-valor">{Number(t.valor).toLocaleString("es-CO")}</div>
                  <div className="tasa-card-fecha">{new Date(t.vigente_desde).toLocaleString("es-CO")}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
      </>
      )}
    </div>
  );
}
