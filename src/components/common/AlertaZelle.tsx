import { useEffect, useState } from "react";
import { api } from "../../api/client";
import "./AlertaZelle.css";

/** Lo avisa la lectura de comprobantes cuando la captura es de Zelle. */
export const EVENTO_ZELLE = "veloz:zelle";

interface Verificacion {
  aplica: boolean;
  nivel?: "VERDE" | "AMARILLO" | "NARANJA" | "ROJO";
  puntaje?: number;
  duplicado?: boolean;
  hallazgos?: { codigo: string; descripcion: string }[];
  datos?: { numero_confirmacion: string | null; monto: string | null };
  bloqueado?: boolean;
  puedeAutorizar?: boolean;
  puedeMarcarFalso?: boolean;
}

const QUE_HACER = {
  VERDE: "Sin indicios. Igual confirmen el saldo en la cuenta antes de entregar.",
  AMARILLO: "No entreguen hasta confirmar el abono en la cuenta.",
  NARANJA: "Detengan la operación: alguien tiene que revisarla.",
  ROJO: "Fraude: no entreguen, guarden la captura y avisen al dueño.",
};

interface Aviso {
  id: number;
  estado: "revisando" | "listo" | "error";
  v?: Verificacion;
}

/** El dictamen de cada comprobante Zelle que se carga, en cualquier pantalla. Avisa: no frena ni confirma nada. */
export function AlertaZelle() {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  useEffect(() => {
    let n = 0;
    const llego = (e: Event) => {
      const id = ++n;
      const formData = new FormData();
      formData.append("imagen", (e as CustomEvent<File>).detail);
      setAvisos((a) => [...a, { id, estado: "revisando" }]);
      api
        .postForm<Verificacion>("/cuentas-corrientes/verificar-zelle", formData)
        .then((v) => setAvisos((a) => (v.aplica ? a.map((x) => (x.id === id ? { id, estado: "listo" as const, v } : x)) : a.filter((x) => x.id !== id))))
        // que no se pudo revisar también se dice: el silencio parecería un visto bueno
        .catch(() => setAvisos((a) => a.map((x) => (x.id === id ? { id, estado: "error" as const } : x))));
    };
    window.addEventListener(EVENTO_ZELLE, llego);
    return () => window.removeEventListener(EVENTO_ZELLE, llego);
  }, []);

  if (!avisos.length) return null;
  const cerrar = (id: number) => setAvisos((a) => a.filter((x) => x.id !== id));
  function autorizar(id: number, numero: string) {
    if (!window.confirm(`¿Autorizar el Zelle ${numero} aunque esté bloqueado? Queda registrado a su nombre.`)) return;
    api
      .post("/cuentas-corrientes/verificar-zelle/autorizar", { numero })
      .then(() => setAvisos((a) => a.map((x) => (x.id === id && x.v ? { ...x, v: { ...x.v, bloqueado: false, puedeAutorizar: false } } : x))))
      .catch((e) => window.alert(e instanceof Error ? e.message : "No se pudo autorizar."));
  }
  function marcarFalso(id: number, numero: string) {
    if (!window.confirm(`¿Marcar el Zelle ${numero} como FALSO? No se podrá guardar, lo suba quien lo suba.`)) return;
    api
      .post("/cuentas-corrientes/verificar-zelle/falso", { numero })
      .then(() =>
        setAvisos((a) =>
          a.map((x) =>
            x.id === id && x.v
              ? {
                  ...x,
                  v: {
                    ...x.v,
                    nivel: "ROJO" as const,
                    puntaje: 100,
                    hallazgos: [{ codigo: "F1", descripcion: "Este comprobante está marcado como FALSO." }, ...(x.v.hallazgos ?? [])],
                    bloqueado: true,
                    puedeAutorizar: true,
                    puedeMarcarFalso: false,
                  },
                }
              : x
          )
        )
      )
      .catch((e) => window.alert(e instanceof Error ? e.message : "No se pudo marcar."));
  }
  return (
    <div className="az-lista" aria-live="assertive">
      {avisos.map(({ id, estado, v }) => (
        <section key={id} className={`az ${v?.nivel?.toLowerCase() ?? estado}`} role={v?.nivel === "ROJO" ? "alert" : "status"}>
          <button type="button" className="az-cerrar" onClick={() => cerrar(id)} aria-label="Cerrar aviso">
            ×
          </button>
          {estado === "revisando" && <b>Revisando el Zelle…</b>}
          {estado === "error" && (
            <>
              <b>No se pudo revisar este Zelle</b>
              <p>Revísenlo a mano y confirmen el saldo antes de entregar.</p>
            </>
          )}
          {v?.nivel && (
            <>
              <b>
                Zelle {v.nivel} · {v.puntaje}/100{v.duplicado ? " · repetido" : ""}
              </b>
              {v.datos?.numero_confirmacion && (
                <small>
                  {v.datos.numero_confirmacion}
                  {v.datos.monto ? ` · US$ ${v.datos.monto}` : ""}
                </small>
              )}
              {!!v.hallazgos?.length && (
                <ul>
                  {v.hallazgos.map((h) => (
                    <li key={h.codigo}>{h.descripcion}</li>
                  ))}
                </ul>
              )}
              <p>{QUE_HACER[v.nivel]}</p>
              {v.bloqueado && <p className="az-bloqueo">No se puede guardar hasta que David lo autorice.</p>}
              {v.puedeAutorizar && v.datos?.numero_confirmacion && (
                <button type="button" className="az-autorizar" onClick={() => autorizar(id, v.datos!.numero_confirmacion!)}>
                  Autorizar este Zelle
                </button>
              )}
              {v.puedeMarcarFalso && v.datos?.numero_confirmacion && (
                <button type="button" className="az-autorizar" onClick={() => marcarFalso(id, v.datos!.numero_confirmacion!)}>
                  Marcar como falso
                </button>
              )}
            </>
          )}
        </section>
      ))}
    </div>
  );
}
