// «Llévame a…»: las órdenes de ir a una ventana. Se entienden aquí, en el navegador, sin pasar por la IA (al instante
// y sin gastar consultas). Solo cuenta si TODO lo dicho es una de estas órdenes: cualquier otra frase sigue a la IA.

/** Lo que además hay que abrir al llegar: una pestaña o ventana, o algo ya escrito en el buscador. */
export interface Pedido {
  ver?: string;
  pestana?: string;
  buscar?: string;
}

export type Orden = { tipo: "ir"; ruta: string; nombre: string; pedido: Pedido } | { tipo: "volver" | "cerrar" | "ayuda" };

export interface Contexto {
  /** En qué página está ahora: en una taquilla, «historial» o «cierres» son los de esa taquilla. */
  ruta: string;
  taquillas: { numero: number; nombre: string }[];
}

export interface Destino {
  /** Como lo dice ella al llegar. */
  nombre: string;
  ruta: string;
  /** Las maneras de pedirlo, sin tildes y sin «el, la, los, las». */
  como: string[];
  ver?: string;
  /** Tiene buscador: admite «… de Marcos». */
  busca?: boolean;
}

export const DESTINOS: Destino[] = [
  { nombre: "el panel de módulos", ruta: "/", como: ["inicio", "panel", "panel de modulos", "modulos", "menu", "menu principal", "pantalla principal", "pagina principal", "principal", "home"] },
  { nombre: "Confirmaciones", ruta: "/cajas-confirmaciones", como: ["confirmaciones", "confirmacion", "cajas de confirmaciones", "cajas confirmaciones"], busca: true },
  { nombre: "Cuentas Corrientes", ruta: "/cuentas-corrientes", como: ["cuentas corrientes", "cuenta corriente", "cuentas corriente", "corrientes"], busca: true },
  { nombre: "Cuentas por Cobrar y Pagar", ruta: "/cuentas-por-cobrar-pagar", como: ["cuentas por cobrar y pagar", "cuentas por cobrar y por pagar", "cuentas por cobrar", "cuentas por pagar", "cuentas por cobrar pagar", "por cobrar", "cobrar y pagar", "deudas", "deudores"], busca: true },
  { nombre: "Clientes", ruta: "/clientes", como: ["clientes", "lista de clientes", "catalogo de clientes", "fichas"], busca: true },
  { nombre: "Atención de Solicitudes", ruta: "/caja", como: ["atencion de solicitudes", "atencion", "atencion al cliente", "atender solicitudes", "atender"] },
  { nombre: "Solicitudes por Confirmar", ruta: "/solicitudes", como: ["solicitudes", "solicitudes por confirmar", "solicitudes pendientes", "bandeja de solicitudes", "bandeja"] },
  { nombre: "Transacciones", ruta: "/transacciones", como: ["transacciones", "historial de transacciones"] },
  { nombre: "Cierre de Caja", ruta: "/cierre-caja", como: ["cierre de caja", "cierre caja", "cierres de caja", "cierre", "cierres"] },
  { nombre: "Cajas y Fondeo", ruta: "/cajas", como: ["cajas y fondeo", "cajas", "caja", "fondeo"] },
  { nombre: "Caja Fuerte", ruta: "/caja-fuerte", como: ["caja fuerte", "cajafuerte", "fuerte"] },
  { nombre: "el Tablero de Tasas", ruta: "/tasas", como: ["tasas", "tasa", "tablero de tasas", "tablero", "tasa del dia", "tasas del dia", "registro de tasas"] },
  { nombre: "la TRM", ruta: "/tasas", ver: "trm", como: ["trm", "trm colombia", "dolar oficial"] },
  { nombre: "el mercado venezolano", ruta: "/tasas", ver: "mercado", como: ["mercado", "mercado venezolano", "mercado venezuela", "mercado de venezuela"] },
  { nombre: "las fuentes externas", ruta: "/tasas", ver: "externas", como: ["fuentes externas", "otras fuentes"] },
  { nombre: "las tasas internas", ruta: "/tasas", ver: "internas", como: ["tasas internas"] },
  { nombre: "Capital de giros", ruta: "/capital", como: ["capital", "capital de giros", "capital de giro", "giros", "bancos"] },
  { nombre: "Gastos administrativos", ruta: "/gastos", como: ["gastos", "gastos administrativos", "nomina", "sueldos"] },
  { nombre: "Reportes", ruta: "/reportes", como: ["reportes", "reporte", "informes"] },
  { nombre: "Clientes frecuentes", ruta: "/reportes", ver: "frecuentes", como: ["clientes frecuentes", "reporte de clientes frecuentes"] },
  { nombre: "Capital Consolidado", ruta: "/reportes", ver: "capital", como: ["capital consolidado", "reporte de capital"] },
  { nombre: "el reporte de movimientos de caja", ruta: "/reportes", ver: "caja", como: ["movimientos de caja", "reporte de movimientos de caja", "reporte de caja"] },
  { nombre: "el reporte de cuentas corrientes", ruta: "/reportes", ver: "cuenta-corriente", como: ["reporte de cuentas corrientes", "movimientos de cuentas corrientes"] },
  { nombre: "Estado de Cuenta", ruta: "/reportes", ver: "estado-cuenta", como: ["estado de cuenta", "estados de cuenta", "reporte de estado de cuenta"] },
  { nombre: "Cuadres de Caja", ruta: "/reportes", ver: "cuadres", como: ["cuadres de caja", "cuadres", "reporte de cuadres"] },
  { nombre: "Contratos", ruta: "/contratos", como: ["contratos", "contrato"], busca: true },
  { nombre: "las firmas de clientes", ruta: "/contratos", ver: "clientes", como: ["firmas de clientes", "firmas"] },
  { nombre: "las firmas de titulares", ruta: "/contratos", ver: "titulares", como: ["firmas de titulares"] },
  { nombre: "los titulares de nuestras cuentas", ruta: "/contratos", ver: "cuentas", como: ["titulares de nuestras cuentas", "titulares de cuentas", "titulares"] },
  { nombre: "los links para firmar", ruta: "/contratos", ver: "links", como: ["links para firmar", "links de firma", "enlaces para firmar"] },
  { nombre: "Cuentas y Métodos de Pago", ruta: "/cuentas-empresa", como: ["cuentas y metodos de pago", "metodos de pago", "cuentas de empresa", "cuentas empresa", "nuestras cuentas"] },
  { nombre: "la configuración de taquillas", ruta: "/configuracion/taquillas", como: ["taquillas", "configuracion de taquillas", "configurar taquillas"] },
  { nombre: "Usuarios y Roles", ruta: "/usuarios", como: ["usuarios", "usuarios y roles", "roles", "empleados"] },
  { nombre: "Rendimiento", ruta: "/rendimiento", como: ["rendimiento", "rendimiento de equipo", "mi dia"] },
  { nombre: "WhatsApp", ruta: "/whatsapp", como: ["whatsapp", "wasap", "guasap", "wsp", "chats", "chats de whatsapp", "mensajes", "mensajes de whatsapp"] },
  { nombre: "los envíos de WhatsApp", ruta: "/whatsapp/envios", como: ["envios", "envios de whatsapp"] },
  { nombre: "las líneas de WhatsApp", ruta: "/whatsapp/conexion", como: ["lineas", "lineas de whatsapp", "conexion de whatsapp", "conectar whatsapp"] },
  { nombre: "el bot de WhatsApp", ruta: "/whatsapp/ia", como: ["bot", "bot e ia", "bot de whatsapp", "configuracion de bot"] },
  { nombre: "las respuestas rápidas", ruta: "/whatsapp/rapidas", como: ["respuestas rapidas", "respuestas"] },
];

// Las ventanas de una taquilla. cuando: "siempre"; "aqui" = estando en una taquilla o nombrándola («historial de la
// taquilla»); "nombrada" = solo nombrándola (sin nombrarla es el módulo grande)
const VENTANAS: { nombre: string; ver: string; pestana?: string; como: string[]; cuando: "siempre" | "aqui" | "nombrada" }[] = [
  { nombre: "el historial", ver: "historial", pestana: "movimientos", como: ["historial", "movimientos", "movimientos de caja"], cuando: "aqui" },
  { nombre: "los cierres", ver: "historial", pestana: "cierres", como: ["cierres"], cuando: "aqui" },
  { nombre: "los cierres anteriores", ver: "historial", pestana: "cierres", como: ["cierres anteriores"], cuando: "siempre" },
  { nombre: "lo entregado", ver: "historial", pestana: "entregas", como: ["entregadas", "entregas", "entregado"], cuando: "siempre" },
  { nombre: "las transferencias confirmadas", ver: "historial", pestana: "confirmadas", como: ["transferencias confirmadas", "confirmadas"], cuando: "siempre" },
  { nombre: "los ingresos y egresos", ver: "historial", pestana: "operaciones", como: ["ingresos y egresos"], cuando: "siempre" },
  { nombre: "los pagos de Bancolombia", ver: "bancolombia", como: ["pagos bancolombia", "pagos de bancolombia", "pagos por bancolombia", "pagos con bancolombia"], cuando: "siempre" },
  { nombre: "los pagos de Bancolombia", ver: "bancolombia", como: ["bancolombia"], cuando: "aqui" },
  { nombre: "los pagos por otros métodos", ver: "otros", como: ["otros metodos", "pagos otros metodos", "pagos de otros metodos", "pagos por otros metodos", "pagos con otros metodos"], cuando: "siempre" },
  { nombre: "Deudas y préstamos", ver: "deudas", como: ["deudas y prestamos", "prestamos"], cuando: "siempre" },
  { nombre: "Deudas y préstamos", ver: "deudas", como: ["deudas"], cuando: "aqui" },
  { nombre: "las confirmaciones", ver: "confirmaciones", como: ["confirmaciones"], cuando: "nombrada" },
];

export const AYUDA =
  "Puedo llevarte al instante a Confirmaciones, Cuentas Corrientes, Cuentas por Cobrar, Clientes, las taquillas (historial, pagos Bancolombia, otros métodos y deudas), Caja Fuerte, Cajas, Cierre de Caja, Tasas, Capital, Gastos, Reportes, Contratos, Atención, Solicitudes, Transacciones, WhatsApp y la configuración. Di por ejemplo «ir a confirmaciones», «cuenta de Marcos» o «volver».";

export const normalizar = (t: string) =>
  t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const lista = (s: string) => new Set(s.split(" "));
// lo que se dice antes y después sin cambiar la orden
const AL_EMPEZAR = lista("oye hey hola bueno ok okey vale listo ya entonces ahora sofia sofi porfa porfis porfavor porfi");
const AL_TERMINAR = lista("porfa porfis porfavor porfi sofia sofi ya ahora rapido gracias");
// lo que puede ir delante del sitio: «quiero que me lleves a la pantalla de…»
const VERBOS = lista(
  "ir ve vea vete vaya anda andate vamos vamonos llevame llevanos llevarme llevar lleva pasame pasanos pasar pasa pasemos pasate cambia cambiame cambiate cambiar abre abreme abrir abrirme muestra muestrame mostrar mostrarme ensename ensenar ensenarme ver veamos vemos mirar mira miremos entra entrar entremos metete meteme dirigete dirigirme regresa regresar regresemos vuelve volver volvamos ponme pon poner consultar consulta revisar revisa revisemos navega busca buscar buscame encuentra encontrar ira haber quiero quisiera necesito puedes podrias ayudame queremos hazme lleves llevas abras abres muestres muestras pases pasas vayamos pongas pones ensenas ensenes"
);
const DE_BUSCAR = lista("busca buscar buscame encuentra encontrar");
const DE_ABRIR = lista("abre abreme abrir abrirme");
const ENTRADA = new Set([...VERBOS, ...lista("me nos se a al el la los las lo hacia en para de del mi mis un una modulo pantalla pagina ventana seccion pestana apartado parte vista sofia ahora ya entonces")]);
const ARTICULOS = lista("el la los las lo un una unos unas");
const VOLVER = new Set(["volver", "atras", "vuelve", "regresa", "regresar", "volver atras", "vuelve atras", "regresa atras", "ir atras", "ve atras", "para atras", "devuelvete", "devolverse", "volvamos", "anterior", "pagina anterior", "pantalla anterior", "volver a la anterior"]);
const CERRAR = new Set(["cierrate", "cierra el chat", "cerrar el chat", "cerrar chat", "cierra chat", "cierra tu chat", "ocultate", "escondete"]);
const PREGUNTA_DONDE = new Set(["a donde puedes llevarme", "a donde me puedes llevar", "a donde puedo ir", "donde puedo ir", "a donde me llevas", "que ventanas hay", "que ventanas puedes abrir", "que ventanas abres", "que puedes abrir", "que modulos hay"]);
const NO_ES_NOMBRE = lista("hoy ayer manana semana mes ano dia todo todos todas cliente clientes nuevo nueva que quien quienes cuanto cuantos cuanta cuantas como cual cuales donde cuando taquilla taquillas mas menos");
const ANTES_DEL_NOMBRE = lista("a el la los las cliente clienta senor senora don dona sr sra al de del");
const NUMEROS: Record<string, string> = { uno: "1", una: "1", dos: "2", tres: "3", cuatro: "4", cinco: "5", seis: "6", siete: "7", ocho: "8", nueve: "9", diez: "10" };
const ORDINALES: Record<string, string> = { primera: "1", segunda: "2", tercera: "3", cuarta: "4", quinta: "5" };
// «… de hoy», «… de este mes» no cambian a dónde se va
const DE_CUANDO = /( (?:de |del )?(?:(?:este|esta|el|la) )?(?:hoy|ayer|dia|semana|mes))+$/;

interface Palabra {
  o: string; // como se dijo (para el buscador, con sus tildes)
  n: string; // para comparar
}

const sinArticulos = (frase: string) => frase.split(" ").filter((p) => !ARTICULOS.has(p)).join(" ");
const frase = (palabras: Palabra[]) => sinArticulos(palabras.map((p) => p.n).join(" "));
const rutaTaquilla = (numero: number) => (numero === 1 ? "/taquilla" : `/taquilla-${numero}`);
const taquillaDeLaRuta = (ruta: string) => (ruta === "/taquilla" ? 1 : Number(/^\/taquilla-(\d+)/.exec(ruta)?.[1]) || null);

/** Todo lo que se puede pedir, con una entrada por cada taquilla habilitada. */
export function destinos(taquillas: Contexto["taquillas"]): Destino[] {
  return [
    ...taquillas.map((t, i) => ({
      nombre: t.nombre,
      ruta: rutaTaquilla(t.numero),
      como: [`taquilla ${t.numero}`, sinArticulos(normalizar(t.nombre)), ...(i === 0 ? ["taquilla"] : [])],
      ver: "inicio",
      busca: true,
    })),
    ...DESTINOS,
  ];
}

/** «taquilla dos», «la segunda taquilla» y «taquilla número 2» son «taquilla 2». */
function numerarTaquillas(palabras: Palabra[]): Palabra[] {
  const salida: Palabra[] = [];
  for (let i = 0; i < palabras.length; i++) {
    const p = palabras[i]!;
    if (p.n !== "taquilla") {
      salida.push(p);
      continue;
    }
    const ordinal = ORDINALES[salida[salida.length - 1]?.n ?? ""];
    if (ordinal) salida.pop();
    if (palabras[i + 1]?.n === "numero") i++;
    const siguiente = NUMEROS[palabras[i + 1]?.n ?? ""];
    if (siguiente) i++;
    const numero = ordinal ?? siguiente;
    salida.push(p);
    if (numero) salida.push({ o: numero, n: numero });
  }
  return salida;
}

const irA = (d: Destino, buscar?: string): Orden => ({
  tipo: "ir",
  ruta: d.ruta,
  nombre: d.nombre,
  pedido: { ...(d.ver ? { ver: d.ver } : {}), ...(buscar ? { buscar } : {}) },
});

/** Una ventana de la taquilla: «historial de la taquilla 2», o «cierres» estando ya en una. */
function ventana(dicho: string, ctx: Contexto): Orden | null {
  let base = dicho;
  let nombrada = false;
  let numero: number | null = null;
  const colas = ctx.taquillas.flatMap((t) => [`taquilla ${t.numero}`, sinArticulos(normalizar(t.nombre))].map((como) => ({ como, numero: t.numero as number | null })));
  for (const { como, numero: n } of [...colas, { como: "taquilla", numero: null }]) {
    const cola = new RegExp(`^(.+) (?:de|en|del) ${como}$`).exec(dicho);
    if (cola) {
      base = cola[1]!;
      nombrada = true;
      numero = n;
      break;
    }
  }
  const aqui = taquillaDeLaRuta(ctx.ruta);
  const v = VENTANAS.find((x) => x.como.includes(base) && (x.cuando === "siempre" || nombrada || (x.cuando === "aqui" && !!aqui)));
  if (!v) return null;
  const cual = numero ?? aqui ?? ctx.taquillas[0]?.numero ?? 1;
  return { tipo: "ir", ruta: rutaTaquilla(cual), nombre: v.nombre, pedido: { ver: v.ver, ...(v.pestana ? { pestana: v.pestana } : {}) } };
}

/** El nombre que se va a buscar, o null si eso no es el nombre de alguien. */
function nombreDe(palabras: Palabra[]): string | null {
  let i = 0;
  while (i < palabras.length && ANTES_DEL_NOMBRE.has(palabras[i]!.n)) i++;
  const resto = palabras.slice(i);
  if (!resto.length || resto.length > 6 || resto.some((p) => NO_ES_NOMBRE.has(p.n))) return null;
  return resto.map((p) => p.o).join(" ");
}

/** ¿Lo que queda es un sitio? `antes` es lo que se dijo delante («abre», «busca»…). */
function reconocer(resto: Palabra[], antes: string[], ctx: Contexto, todos: Destino[]): Orden | null {
  const dicho = frase(resto);
  if (!dicho) return null;
  const exacto = (s: string) => {
    // «abre la caja» es abrir la caja (una acción), no ir a Cajas
    if (s === "caja" && antes.some((p) => DE_ABRIR.has(p))) return null;
    return todos.find((d) => d.como.includes(s)) ?? null;
  };
  const v = ventana(dicho, ctx);
  if (v) return v;
  const d = exacto(dicho);
  if (d) return irA(d);

  // se cuenta sobre las palabras tal como venían (con artículos), para saber cuántas sobran al final
  const completo = resto.map((p) => p.n).join(" ");
  const sinCuando = completo.replace(DE_CUANDO, "");
  if (sinCuando !== completo) {
    const sobran = completo.split(" ").length - sinCuando.split(" ").length;
    return reconocer(resto.slice(0, -sobran), antes, ctx, todos);
  }

  // «cuentas corrientes de Marcos», «confirmaciones del señor Pérez»
  for (let i = resto.length - 2; i > 0; i--) {
    if (!["de", "del", "para", "a", "con"].includes(resto[i]!.n)) continue;
    const sitio = exacto(frase(resto.slice(0, i)));
    if (!sitio?.busca) continue;
    const nombre = nombreDe(resto.slice(i + 1));
    return nombre ? irA(sitio, nombre) : null;
  }

  // «la cuenta de Marcos», «la ficha de Ana», «busca al cliente Luis»
  const [primera, segunda] = resto;
  const porRuta = (ruta: string) => todos.find((x) => x.ruta === ruta && !x.ver)!;
  const atajo =
    (primera!.n === "cuenta" || primera!.n === "cuentas") && (segunda?.n === "de" || segunda?.n === "del")
      ? { sitio: porRuta("/cuentas-corrientes"), desde: 2 }
      : primera!.n === "ficha" && (segunda?.n === "de" || segunda?.n === "del")
        ? { sitio: porRuta("/clientes"), desde: 2 }
        : primera!.n === "cliente" && antes.some((p) => VERBOS.has(p))
          ? { sitio: porRuta("/clientes"), desde: 1 }
          : null;
  if (atajo) {
    const nombre = nombreDe(resto.slice(atajo.desde));
    return nombre ? irA(atajo.sitio, nombre) : null;
  }

  // «busca a Marcos en confirmaciones»
  if (antes.some((p) => DE_BUSCAR.has(p))) {
    for (let i = resto.length - 2; i > 0; i--) {
      if (resto[i]!.n !== "en") continue;
      const sitio = exacto(frase(resto.slice(i + 1)));
      if (!sitio?.busca) continue;
      const nombre = nombreDe(resto.slice(0, i));
      return nombre ? irA(sitio, nombre) : null;
    }
  }
  return null;
}

/** La orden que hay en lo que se dijo o escribió, o null si es otra cosa (y entonces va a la IA). */
export function interpretarOrden(texto: string, ctx: Contexto): Orden | null {
  let palabras: Palabra[] = (texto.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).map((o) => ({ o, n: normalizar(o) }));
  if (!palabras.length || palabras.length > 16) return null;
  palabras = palabras.filter((p, i) => !((p.n === "por" && palabras[i + 1]?.n === "favor") || (p.n === "favor" && palabras[i - 1]?.n === "por")));
  while (palabras.length && AL_EMPEZAR.has(palabras[0]!.n)) palabras.shift();
  while (palabras.length && AL_TERMINAR.has(palabras[palabras.length - 1]!.n)) palabras.pop();
  if (!palabras.length) return null;

  const tal = palabras.map((p) => p.n).join(" ");
  if (VOLVER.has(tal)) return { tipo: "volver" };
  if (CERRAR.has(tal)) return { tipo: "cerrar" };
  if (PREGUNTA_DONDE.has(tal)) return { tipo: "ayuda" };

  palabras = numerarTaquillas(palabras);
  const todos = destinos(ctx.taquillas);
  // se prueba con la frase entera y se le va quitando lo de delante («ir a la pantalla de…») mientras sea de entrada
  for (let i = 0; i < palabras.length; i++) {
    const orden = reconocer(palabras.slice(i), palabras.slice(0, i).map((p) => p.n), ctx, todos);
    if (orden) return orden;
    // «que» solo es de entrada en «quiero que me lleves…»: «qué gastos…» es una pregunta
    const delante = palabras[i]!.n;
    if (!ENTRADA.has(delante) && !(delante === "que" && ["me", "nos"].includes(palabras[i + 1]?.n ?? ""))) break;
  }
  return null;
}
