// La voz de la asistente: speechSynthesis del navegador (gratis), frase por frase.

const w = typeof window !== "undefined" ? window : undefined;

export const puedeHablar = () => !!(w && "speechSynthesis" in w && "SpeechSynthesisUtterance" in w);

// ── De texto escrito a texto hablado ─────────────────────────
const N = "(\\d(?:[\\d.,]*\\d)?)";
// El orden importa: USDT antes que USD, y "US$" antes que el "$" solo, que aquí son pesos
const MONEDAS: [RegExp, string][] = [
  [new RegExp(`\\bUSDT\\s*\\$?\\s*${N}`, "gi"), "$1 U S D T"],
  [new RegExp(`${N}\\s*USDT\\b`, "gi"), "$1 U S D T"],
  [new RegExp(`(?:US\\$|\\bUSD\\b\\s*\\$?)\\s*${N}`, "gi"), "$1 dólares"],
  [new RegExp(`\\$?\\s*${N}\\s*(?:USD\\b|US\\$)`, "gi"), " $1 dólares"],
  [new RegExp(`(?:€|\\bEUR\\b)\\s*${N}`, "gi"), "$1 euros"],
  [new RegExp(`${N}\\s*(?:€|EUR\\b)`, "gi"), "$1 euros"],
  [new RegExp(`\\b(?:Bs\\b\\.?|VES\\b)\\s*${N}`, "gi"), "$1 bolívares"],
  [new RegExp(`${N}\\s*(?:Bs\\b\\.?|VES\\b)`, "gi"), "$1 bolívares"],
  [new RegExp(`(?:\\bCOP\\b\\s*\\$?|\\$)\\s*${N}(?:\\s*COP\\b)?`, "gi"), "$1 pesos"],
  [new RegExp(`${N}\\s*COP\\b`, "gi"), "$1 pesos"],
  [/#\s*(\d+)/g, "número $1"],
  [/(\d),00(?!\d)/g, "$1"],
];
const SINGULAR: Record<string, string> = { dólares: "dólar", pesos: "peso", euros: "euro", bolívares: "bolívar" };

/** Quita el formato (markdown, emojis, enlaces) y escribe las monedas con palabras. */
export function hablable(texto: string): string {
  let t = texto
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "el enlace");
  t = t
    .split("\n")
    .map((l) => {
      if (/^\s*\|?[\s:|-]*-{2,}[\s:|-]*$/.test(l)) return ""; // separador de tabla o línea
      if (/^\s*\|/.test(l)) return `${l.split("|").map((c) => c.trim()).filter(Boolean).join(", ")}.`;
      return l.replace(/^\s{0,3}#{1,6}\s+/, "").replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, "").replace(/^\s*>\s?/, "");
    })
    .join("\n");
  t = t.replace(/\*\*|__|`|~~/g, "").replace(/(^|\s)[*_](\S[^*_]*)[*_](?=\W|$)/g, "$1$2");
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, "");
  for (const [re, por] of MONEDAS) t = t.replace(re, por);
  t = t.replace(/(^|[^\d.,])1 (dólares|pesos|euros|bolívares)\b/g, (_, antes: string, m: string) => `${antes}un ${SINGULAR[m]}`);
  return t.replace(/[ \t]+/g, " ").replace(/\s+([.,;:!?])/g, "$1").replace(/ *\n\s*/g, "\n").trim();
}

/** Los números como se dicen: sin puntos de miles y con la coma de las tasas en palabra ("3,3" = "3 coma 3"). */
export function pronunciar(texto: string): string {
  return texto
    .replace(/\d{1,3}(?:\.\d{3})+(?!\d)/g, (n) => n.replace(/\./g, ""))
    .replace(/(\d)(?:,(\d+)|\.(\d{1,2})(?!\d))/g, (_, entero: string, conComa?: string, conPunto?: string) => {
      const decimal = (conComa ?? conPunto ?? "").replace(/^0+/, (ceros) => "cero ".repeat(ceros.length)).trim();
      return `${entero} coma ${decimal}`;
    });
}

// Corta en frases completas. El punto de "50.000" no termina una frase.
export function cortarFrases(texto: string): string[] {
  const frases: string[] = [];
  let ini = 0;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (c === "\n" || (/[.!?…]/.test(c) && /\s/.test(texto[i + 1] ?? ""))) {
      frases.push(texto.slice(ini, i + 1));
      ini = i + 1;
    }
  }
  frases.push(texto.slice(ini));
  // Chrome corta las frases muy largas: se parten en comas o espacios
  return frases
    .flatMap((f) => f.match(/.{1,180}(?:[,;:\s]|$)|.{1,180}/gs) ?? [])
    .map((f) => f.trim())
    .filter((f) => /[\p{L}\p{N}]/u.test(f));
}

// ── Voz de mujer en español, lo más natural que tenga el equipo ──
const FEMENINAS = /salome|dalia|paulina|m[oó]nica|sabina|helena|paloma|elena|soledad|marisol|ang[eé]lica|luc[ií]a|lupe|pen[eé]lope|ximena|camila|yolanda|elvira|google espa|female|mujer/i;
const MASCULINAS = /jorge|juan|diego|carlos|gonzalo|pablo|ra[uú]l|enrique|miguel|andr[eé]s|[aá]lvaro|tom[aá]s|gerardo|\bmale\b|hombre/i;
const LUGARES = ["es-co", "es-us", "es-mx", "es-419", "es-es"];

export function elegirVoz<V extends { name: string; lang: string }>(voces: V[]): V | null {
  const puntos = (v: V) => {
    const lugar = LUGARES.indexOf(v.lang.toLowerCase().replace("_", "-"));
    return (
      (FEMENINAS.test(v.name) ? 100 : 0) -
      (MASCULINAS.test(v.name) ? 100 : 0) +
      (/natural|neural|premium|enhanced|mejorada|online|google/i.test(v.name) ? 30 : 0) +
      (lugar >= 0 ? 10 - lugar * 2 : 0)
    );
  };
  return voces.filter((v) => /^es/i.test(v.lang)).sort((a, b) => puntos(b) - puntos(a))[0] ?? null;
}

// Chrome carga las voces aparte: pedirlas ya deja la lista lista para el primer saludo
if (puedeHablar()) w!.speechSynthesis.getVoices();

interface AvisosDeVoz {
  alEmpezar?: () => void;
  alTerminar?: () => void;
  /** El navegador no deja hablar sin que la persona haya tocado la página. */
  alBloquear?: () => void;
}

// La que está sonando: se guarda para que Chrome no la descarte y nunca avise que terminó
let sonando: SpeechSynthesisUtterance | null = null;
let reloj: ReturnType<typeof setTimeout> | undefined;

export function callar() {
  sonando = null;
  clearTimeout(reloj);
  if (puedeHablar()) w!.speechSynthesis.cancel();
}

/** Dice un texto. Lo que estuviera sonando se corta. */
export function hablar(texto: string, { alEmpezar, alTerminar, alBloquear }: AvisosDeVoz = {}) {
  callar();
  const cola = cortarFrases(pronunciar(hablable(texto)));
  if (!puedeHablar() || !cola.length) {
    alTerminar?.();
    return;
  }
  const voz = elegirVoz(w!.speechSynthesis.getVoices());
  let empezo = false;
  const siguiente = (i: number) => {
    const frase = cola[i];
    if (frase === undefined) {
      sonando = null;
      alTerminar?.();
      return;
    }
    const u = new SpeechSynthesisUtterance(frase);
    if (voz) u.voice = voz;
    u.lang = voz?.lang ?? "es-CO";
    u.rate = 1.02;
    u.pitch = 1.05;
    const seguir = () => {
      if (sonando !== u) return;
      clearTimeout(reloj);
      siguiente(i + 1);
    };
    u.onstart = () => {
      if (sonando === u && !empezo) {
        empezo = true;
        alEmpezar?.();
      }
    };
    u.onend = seguir;
    u.onerror = (e) => {
      if (sonando !== u) return;
      if (e.error === "not-allowed") {
        callar();
        alBloquear?.();
      } else seguir();
    };
    sonando = u;
    // Si el navegador nunca avisa que terminó, no se queda pegada
    reloj = setTimeout(() => {
      if (sonando !== u) return;
      w!.speechSynthesis.cancel();
      seguir();
    }, 6000 + frase.length * 130);
    w!.speechSynthesis.resume();
    w!.speechSynthesis.speak(u);
  };
  siguiente(0);
}
