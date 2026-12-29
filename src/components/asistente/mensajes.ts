// Lo que dice la asistente sin IA: la presentación, el saludo del día y lo que responde al tocarla.
// Ninguna frase habla de cifras del negocio.

const ZONA = "America/Bogota";

export type Momento = "manana" | "tarde" | "noche";

export const fechaBogota = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: ZONA });
export const momentoDe = (d: Date): Momento => {
  const hora = Number(new Intl.DateTimeFormat("en-US", { timeZone: ZONA, hour: "2-digit", hourCycle: "h23" }).format(d));
  return hora >= 5 && hora < 12 ? "manana" : hora >= 12 && hora < 19 ? "tarde" : "noche";
};

export const presentacion = (nombre: string, trato: string) =>
  `Hola ${trato}, un gusto conocerte. Soy ${nombre}, tu nueva IA personal. Voy a ayudarte cuando estés estresado y quieras descansar: cualquier tarea que me pongas, la realizaré con gusto.`;

const SALUDOS: Record<Momento, ((trato: string) => string)[]> = {
  manana: [
    (t) => `Hola ${t}, que tengas un día productivo.`,
    (t) => `Buenos días, ${t}. Hoy va a ser un buen día.`,
    (t) => `Buenos días, ${t}. Que las cuentas te cuadren a la primera.`,
    (t) => `Hola ${t}, arranquemos con calma y con toda.`,
  ],
  tarde: [
    (t) => `Hola ${t}, que tengas una tarde productiva.`,
    (t) => `Buenas tardes, ${t}. No te saltes el almuerzo.`,
    (t) => `Buenas tardes, ${t}. Vas muy bien, sigue así.`,
  ],
  noche: [
    (t) => `Buenas noches, ${t}. Buen trabajo por hoy.`,
    (t) => `Buenas noches, ${t}. No trasnoches mucho, que el descanso también cuenta.`,
  ],
};

/** El saludo va rotando con los días, para no repetir siempre el mismo. */
export function saludo(trato: string, momento: Momento, fecha: string): string {
  const lista = SALUDOS[momento];
  return lista[Math.floor(Date.parse(fecha) / 86_400_000) % lista.length]!(trato);
}

const AL_TOCAR: ((trato: string) => string)[] = [
  (t) => `Aquí estoy, ${t}.`,
  (t) => `Respira un momento, ${t}. Ya casi lo tienes.`,
  () => "Si llevas rato sin parar, estírate un poco y toma agua.",
  () => "Vas muy bien. Un paso a la vez.",
  () => "Si necesitas descansar, tómate cinco minutos. Yo te espero.",
  (t) => `Me encanta acompañarte, ${t}.`,
  () => "Muy pronto voy a poder ayudarte con las cuentas y las tasas.",
];

export const alTocar = (trato: string, vez: number) => AL_TOCAR[vez % AL_TOCAR.length]!(trato);

// Lo que contesta en el chat mientras todavía no puede conversar (sin avisos técnicos, y sin prometer lo que no hizo)
const SIN_IA: ((trato: string) => string)[] = [
  (t) => `Todavía estoy aprendiendo el negocio, ${t}. Muy pronto vas a poder pedirme eso.`,
  (t) => `Aún no puedo encargarme de eso, ${t}, pero muy pronto sí. Mientras tanto, aquí te acompaño.`,
  () => "Pronto. Cuando esté lista, me escribes eso mismo y me encargo.",
  (t) => `Todavía no puedo hacer tareas, ${t}. Falta poco. Respira y toma un poco de agua.`,
];
export const sinIa = (trato: string, vez: number) => SIN_IA[vez % SIN_IA.length]!(trato);
export const listaParaAyudar = (trato: string) => `Aquí estoy, ${trato}. ¿Qué necesitas?`;

// ── Qué saludo toca ──────────────────────────────────────────
type Memoria = Pick<Storage, "getItem" | "setItem">;

export interface Pendiente {
  tipo: "presentacion" | "saludo";
  momento: Momento;
  fecha: string;
}

const clave = (usuarioId: number, que: string) => `sofia:${usuarioId}:${que}`;

/** La primera vez se presenta; después saluda una vez por mañana, tarde y noche. null = ya saludó. */
export function saludoPendiente(memoria: Memoria, usuarioId: number, ahora: Date): Pendiente | null {
  const momento = momentoDe(ahora);
  const fecha = fechaBogota(ahora);
  if (memoria.getItem(clave(usuarioId, "presentada")) !== "1") return { tipo: "presentacion", momento, fecha };
  if (memoria.getItem(clave(usuarioId, "saludo")) === `${fecha}:${momento}`) return null;
  return { tipo: "saludo", momento, fecha };
}

export function marcarSaludo(memoria: Memoria, usuarioId: number, p: Pendiente) {
  if (p.tipo === "presentacion") memoria.setItem(clave(usuarioId, "presentada"), "1");
  memoria.setItem(clave(usuarioId, "saludo"), `${p.fecha}:${p.momento}`);
}
