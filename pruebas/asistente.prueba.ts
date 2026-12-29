// Pruebas de la voz y los mensajes de la asistente (sin navegador).   →  npm run test:asistente
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { cortarFrases, elegirVoz, hablable, pronunciar, separarFrases } from "../src/components/asistente/voz.ts";
import { leerEventos } from "../src/components/asistente/sse.ts";
import { alTocar, fechaBogota, marcarSaludo, momentoDe, presentacion, saludo, saludoPendiente, sinIa } from "../src/components/asistente/mensajes.ts";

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
