import { api } from "./client";

export interface EstadoAsistente {
  /** Cómo se llama la asistente (la constante vive en el servidor). */
  nombre: string;
  /** Cómo le habla a quien está conectado: su primer nombre. */
  trato: string;
  /** Si el servidor ya tiene la clave de la IA. */
  configured: boolean;
}

export const asistenteApi = {
  // 403 para todo el que no sea uno de los dueños: el panel no muestra nada
  estado: () => api.get<EstadoAsistente>("/assistant/status"),
};
