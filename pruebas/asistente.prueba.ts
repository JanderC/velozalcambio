// Pruebas de la voz y los mensajes de la asistente (sin navegador).   →  npm run test:asistente
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { destinos, interpretarOrden } from "../src/components/asistente/navegacion.ts";
import { cortarFrases, elegirVoz, hablable, pronunciar, separarFrases } from "../src/components/asistente/voz.ts";
import { leerEventos } from "../src/components/asistente/sse.ts";
import { alTocar, animo, RECADO_CRISTY, fechaBogota, marcarSaludo, momentoDe, presentacion, saludo, saludoPendiente, sinIa } from "../src/components/asistente/mensajes.ts";

const dicho = (t: string) => pronunciar(hablable(t));

describe("la voz", () => {
  test("cada moneda se dice con su nombre", () => {
    assert.equal(dicho("$50.000"), "50000 pesos");
    assert.equal(dicho("Son 1.250.000 COP."), "Son 1250000 pesos.");
    assert.equal(dicho("US$ 50"), "50 dólares");
    assert.equal(dicho("Llegaron $20 USD, y ya."), "Llegaron 20 dólares, y ya.");
    assert.equal(dicho("€ 20 y 30 EUR"), "20 euros y 30 euros");
    assert.equal(dicho("Bs 1.200 y 55.899,50 Bs"), "1200 bolívares y 55899 coma 50 bolívares");
    assert.equal(dicho("100 USDT"), "100 U S D T");
    assert.equal(dicho("$1"), "un peso");
    assert.equal(dicho("$21"), "21 pesos");
  });

  test("las tasas se dicen con coma", () => {
    assert.equal(dicho("La tasa es 3,3"), "La tasa es 3 coma 3");
    assert.equal(dicho("tasa 3.3 hoy"), "tasa 3 coma 3 hoy");
    assert.equal(dicho("0,05"), "0 coma cero 5");
    assert.equal(dicho("4.150,00"), "4150");
  });

  test("quita formato, tablas y emojis", () => {
    assert.equal(hablable("## Hola\n- **Ana** 🍀\n- `Luis`"), "Hola\nAna\nLuis");
    assert.equal(hablable("| Caja | Total |\n|---|---|\n| COP | 5 |"), "Caja, Total.\nCOP, 5.");
    assert.equal(hablable("[ver](https://x.com) https://y.com"), "ver el enlace");
  });

  test("corta por frases sin partir los montos", () => {
    assert.deepEqual(cortarFrases("Hay 50.000 pesos en caja. Todo bien"), ["Hay 50.000 pesos en caja.", "Todo bien"]);
    assert.ok(cortarFrases("palabra ".repeat(80)).every((f) => f.length <= 181));
  });

  test("prefiere una voz de mujer en español", () => {
    const voces = [
      { name: "Microsoft Gonzalo Online (Natural) - Spanish (Colombia)", lang: "es-CO" },
      { name: "Google US English", lang: "en-US" },
      { name: "Microsoft Sabina - Spanish (Mexico)", lang: "es-MX" },
      { name: "Microsoft Salome Online (Natural) - Spanish (Colombia)", lang: "es-CO" },
    ];
    assert.match(elegirVoz(voces)!.name, /Salome/);
    assert.match(elegirVoz(voces.slice(0, 3))!.name, /Sabina/);
    assert.equal(elegirVoz([voces[1]!]), null);
  });
});

describe("los saludos", () => {
  const memoria = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  // Hora de Bogotá = UTC − 5
  const aLas = (dia: number, hora: number) => new Date(Date.UTC(2026, 11, dia, hora + 5));

  test("el día y el momento son los de Colombia", () => {
    assert.equal(fechaBogota(new Date("2026-12-30T03:00:00Z")), "2026-12-29");
    assert.deepEqual([momentoDe(aLas(29, 8)), momentoDe(aLas(29, 15)), momentoDe(aLas(29, 21)), momentoDe(aLas(29, 2))], ["manana", "tarde", "noche", "noche"]);
  });

  test("primero se presenta; después saluda una vez por mañana, tarde y noche", () => {
    const m = memoria();
    const primera = saludoPendiente(m, 7, aLas(29, 8))!;
    assert.equal(primera.tipo, "presentacion");
    assert.equal(saludoPendiente(m, 7, aLas(29, 8))!.tipo, "presentacion", "si no se entregó, sigue pendiente");
    marcarSaludo(m, 7, primera);
    assert.equal(saludoPendiente(m, 7, aLas(29, 11)), null);
    const tarde = saludoPendiente(m, 7, aLas(29, 14))!;
    assert.deepEqual([tarde.tipo, tarde.momento], ["saludo", "tarde"]);
    marcarSaludo(m, 7, tarde);
    assert.equal(saludoPendiente(m, 7, aLas(29, 18)), null);
    assert.equal(saludoPendiente(m, 7, aLas(30, 8))!.momento, "manana");
    assert.equal(saludoPendiente(m, 5, aLas(29, 14))!.tipo, "presentacion", "cada usuario lleva lo suyo");
  });

  test("los textos llevan el nombre y ninguna cifra del negocio", () => {
    assert.match(presentacion("Sofía", "David"), /^Hola David, un gusto conocerte\. Soy Sofía, tu nueva IA personal/);
    const manana = new Set(Array.from({ length: 8 }, (_, i) => saludo("David", "manana", `2026-12-${20 + i}`)));
    assert.ok(manana.has("Hola David, que tengas un día productivo."));
    assert.ok(manana.size > 1);
    for (let i = 0; i < 10; i++) assert.doesNotMatch(alTocar("David", i), /\d|\$/);
  });
});

describe("el chat", () => {
  test("mientras la respuesta llega solo dice frases completas, sin partir montos ni listas", () => {
    assert.deepEqual(separarFrases("Hay 50.000 pesos. Y en dól"), { listas: "Hay 50.000 pesos.", resto: " Y en dól" });
    assert.deepEqual(separarFrases("Hay 50."), { listas: "", resto: "Hay 50." });
    assert.deepEqual(separarFrases("Deben:\n1. Ana"), { listas: "Deben:\n", resto: "1. Ana" });
    assert.deepEqual(separarFrases("¿Cuál? La de"), { listas: "¿Cuál?", resto: " La de" });
  });

  test("lee los eventos aunque lleguen partidos y pasa por alto los latidos", () => {
    const a = leerEventos(': sigo aquí\n\nevent: text\ndata: {"delta":"Ho');
    assert.deepEqual(a.eventos, []);
    const b = leerEventos(a.resto + 'la"}\n\nevent: done\ndata: {}\n\n');
    assert.deepEqual(b, { eventos: [{ evento: "text", datos: { delta: "Hola" } }, { evento: "done", datos: {} }], resto: "" });
    assert.deepEqual(leerEventos("event: text\ndata: {roto\n\n").eventos, []);
  });

  test("sin IA todavía no promete haber hecho nada ni muestra avisos técnicos", () => {
    for (let i = 0; i < 4; i++) {
      assert.doesNotMatch(sinIa("David", i), /api|clave|key|configur|servidor|anotado|hecho|listo,/i);
    }
  });
});

describe("el botoncito del corazón", () => {
  test("va rotando los ánimos sin repetirlos seguidos", () => {
    const dichos = Array.from({ length: 14 }, (_, vez) => animo("David", vez, 0.5));
    assert.equal(new Set(dichos).size, 14);
    assert.equal(animo("David", 14, 0.5), dichos[0]);
    for (const d of dichos) assert.ok(!/\d/.test(d) && !d.includes("Cristy"), d);
  });

  test("el recado de Cristy sale muy de vez en cuando", () => {
    assert.equal(animo("David", 0, 0), RECADO_CRISTY);
    assert.equal(animo("David", 3, 0.019), RECADO_CRISTY);
    assert.notEqual(animo("David", 3, 0.02), RECADO_CRISTY);
    assert.notEqual(animo("David", 3, 0.99), RECADO_CRISTY);
  });
});

describe("ir a una ventana sin IA", () => {
  const taquillas = [
    { numero: 1, nombre: "Taquilla 1" },
    { numero: 2, nombre: "Taquilla 2" },
  ];
  // "ruta ver pestaña búsqueda", o el tipo de orden, o null si no es una orden (y entonces va a la IA)
  const aDonde = (frase: string, desde = "/") => {
    const o = interpretarOrden(frase, { ruta: desde, taquillas });
    if (!o) return null;
    return o.tipo !== "ir" ? o.tipo : [o.ruta, o.pedido.ver, o.pedido.pestana, o.pedido.buscar].filter(Boolean).join(" ");
  };
  const revisar = (casos: [string, string | null, string?][]) => {
    for (const [frase, esperado, desde] of casos) assert.equal(aDonde(frase, desde), esperado, `${frase} (desde ${desde ?? "/"})`);
  };

  test("las distintas maneras de pedirlo", () => {
    revisar([
      ["ir a cuentas corrientes", "/cuentas-corrientes"],
      ["Sofía, llévame a confirmaciones por favor", "/cajas-confirmaciones"],
      ["ve a la pantalla de confirmaciones", "/cajas-confirmaciones"],
      ["Confirmaciones.", "/cajas-confirmaciones"],
      ["oye Sofía quiero que me lleves a confirmaciones", "/cajas-confirmaciones"],
      ["me muestras los gastos", "/gastos"],
      ["puedes abrir las cuentas por cobrar", "/cuentas-por-cobrar-pagar"],
      ["quiero ver las tasas de hoy", "/tasas"],
      ["muéstrame la tasa del día", "/tasas"],
      ["vamos a la caja fuerte ya", "/caja-fuerte"],
      ["pásame a la fuerte", "/caja-fuerte"],
      ["ir a cajas", "/cajas"],
      ["ir a atención de solicitudes", "/caja"],
      ["abre solicitudes", "/solicitudes"],
      ["ver el cierre de caja", "/cierre-caja"],
      ["llévame al inicio", "/"],
      ["volver al menú principal", "/"],
      ["ver los gastos de este mes", "/gastos"],
      ["mi día", "/rendimiento"],
      ["a ver el capital", "/capital"],
      ["métodos de pago", "/cuentas-empresa"],
      ["cuentas de la empresa", "/cuentas-empresa"],
      ["configuración de taquillas", "/configuracion/taquillas"],
      ["ir a la TRM", "/tasas trm"],
      ["muéstrame el mercado venezolano", "/tasas mercado"],
      ["ver clientes frecuentes", "/reportes frecuentes"],
      ["estado de cuenta", "/reportes estado-cuenta"],
      ["cuadres de caja", "/reportes cuadres"],
      ["las firmas de los clientes", "/contratos clientes"],
      ["links para firmar", "/contratos links"],
      ["abre los chats", "/whatsapp"],
      ["ve a las líneas de WhatsApp", "/whatsapp/conexion"],
      ["respuestas rápidas", "/whatsapp/rapidas"],
    ]);
  });

  test("las taquillas y sus ventanas", () => {
    revisar([
      ["ir a taquilla", "/taquilla inicio"],
      ["ve a la taquilla dos", "/taquilla-2 inicio"],
      ["abre la segunda taquilla", "/taquilla-2 inicio"],
      ["taquilla número 2", "/taquilla-2 inicio"],
      ["historial de la taquilla", "/taquilla historial movimientos"],
      ["ver el historial de la taquilla 2", "/taquilla-2 historial movimientos"],
      ["ver el historial", "/taquilla-2 historial movimientos", "/taquilla-2"],
      ["cierres", "/taquilla-2 historial cierres", "/taquilla-2"],
      ["cierres", "/cierre-caja"],
      ["movimientos de caja", "/taquilla historial movimientos", "/taquilla"],
      ["movimientos de caja", "/reportes caja"],
      ["deudas", "/cuentas-por-cobrar-pagar"],
      ["deudas", "/taquilla deudas", "/taquilla"],
      ["deudas y préstamos", "/taquilla deudas"],
      ["pagos Bancolombia", "/taquilla bancolombia"],
      ["ver Bancolombia", "/taquilla bancolombia", "/taquilla"],
      ["ver Bancolombia", null],
      ["otros métodos", "/taquilla otros"],
      ["ingresos y egresos", "/taquilla historial operaciones"],
      ["transferencias confirmadas", "/taquilla historial confirmadas"],
      ["confirmaciones de taquilla", "/taquilla confirmaciones"],
      ["confirmaciones", "/cajas-confirmaciones", "/taquilla"],
    ]);
  });

  test("llegar buscando a alguien", () => {
    revisar([
      ["cuenta de Marcos", "/cuentas-corrientes Marcos"],
      ["abre la cuenta corriente de José Peña", "/cuentas-corrientes José Peña"],
      ["confirmaciones de la señora Maglir Becerra", "/cajas-confirmaciones Maglir Becerra"],
      ["confirmaciones de Maglir de hoy", "/cajas-confirmaciones Maglir"],
      ["ir a las cuentas por cobrar de Pedro", "/cuentas-por-cobrar-pagar Pedro"],
      ["ficha de Ana", "/clientes Ana"],
      ["busca al cliente Luis", "/clientes Luis"],
      ["busca a Marcos en confirmaciones", "/cajas-confirmaciones Marcos"],
      ["taquilla de Marcos", "/taquilla inicio Marcos"],
      ["busca a Marcos en la taquilla 2", "/taquilla-2 inicio Marcos"],
    ]);
  });

  test("volver, cerrar y preguntar a dónde", () => {
    revisar([
      ["volver", "volver"],
      ["devuélvete", "volver"],
      ["atrás por favor", "volver"],
      ["ciérrate Sofía", "cerrar"],
      ["¿A dónde puedes llevarme?", "ayuda"],
    ]);
  });

  test("lo que no es ir a una ventana sigue a la IA", () => {
    for (const frase of [
      "¿Cuánto hay en caja?",
      "¿Cómo va el día?",
      "¿Quién nos debe?",
      "¿Qué tasa hay hoy?",
      "abre la caja",
      "cierra la caja",
      "registra un gasto de 50 mil",
      "anota un préstamo a Pedro de 100 mil",
      "cambia la tasa del Zelle a 3,4",
      "ir a tasas y cambia la del Zelle",
      "cuánto debe Marcos en cuentas corrientes",
      "no vayas a gastos",
      "¿qué gastos?",
      "historial",
      "busca a Marcos",
      "sí",
      "confirma",
      "Sofía",
      "",
    ])
      assert.equal(aDonde(frase), null, frase);
  });

  test("cada nombre de la lista lleva a lo suyo", () => {
    for (const d of destinos(taquillas))
      for (const como of d.como) assert.equal(aDonde(`ir a ${como}`), [d.ruta, d.ver].filter(Boolean).join(" "), como);
  });

  test("cada módulo del panel se puede pedir", () => {
    const config = readFileSync(new URL("../src/modules/launcher/modulos.config.ts", import.meta.url), "utf8");
    const rutas = config
      .split(/\r?\n\s*\{\r?\n/)
      .slice(1)
      .filter((bloque) => !/oculto:\s*true/.test(bloque))
      .map((bloque) => /ruta:\s*"([^"]+)"/.exec(bloque)?.[1] ?? "");
    assert.ok(rutas.length > 15, `solo ${rutas.length} módulos leídos`);
    const cubiertas = new Set(destinos(taquillas).map((d) => d.ruta));
    assert.deepEqual(rutas.filter((r) => !cubiertas.has(r)), []);
  });
});
