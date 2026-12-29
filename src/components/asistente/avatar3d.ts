// El personaje 3D de la asistente, modelado por código (sin archivos externos): cabeza, pelo, cara,
// diadema y busto. Se anima solo: respira, parpadea, sigue el puntero y mueve la boca al hablar.
import {
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
} from "three";

export type EstadoAvatar = "idle" | "hablando" | "escuchando" | "pensando";

export interface Avatar {
  ponerEstado: (estado: EstadoAvatar) => void;
  destruir: () => void;
}

type Punto = [number, number, number];

// ── La cabeza: un elipsoide con la barbilla más angosta ──────
const RX = 0.9;
const RY = 1.0;
const RZ = 0.9;
const estrechar = (y: number) => (y < 0 ? 1 - 0.22 * (y / RY) ** 2 : 1);
/** Qué tan adelante está la piel en (x, y): para apoyar ahí ojos, cejas y boca. */
const zCara = (x: number, y: number) => {
  const k = estrechar(y);
  return RZ * k * Math.sqrt(Math.max(0, 1 - (x / (RX * k)) ** 2 - (y / RY) ** 2));
};

const material = (color: number, roughness = 0.6, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });

/** Un tubo que engorda y adelgaza a lo largo: mechones, cejas, labios. */
function trazo(puntos: Punto[], radio: number, mat: Material, grosor: (t: number) => number = (t) => Math.sin(Math.PI * (0.04 + 0.92 * t)) ** 0.5, fondo = 1) {
  const curva = new CatmullRomCurve3(puntos.map((p) => new Vector3(...p)));
  const largo = 48;
  const vuelta = 16;
  const g = new TubeGeometry(curva, largo, radio, vuelta, false);
  const pos = g.getAttribute("position");
  const centro = new Vector3();
  const v = new Vector3();
  for (let i = 0; i <= largo; i++) {
    curva.getPointAt(i / largo, centro);
    const k = grosor(i / largo);
    for (let j = 0; j <= vuelta; j++) {
      const n = i * (vuelta + 1) + j;
      v.fromBufferAttribute(pos, n).sub(centro).multiplyScalar(k);
      v.z *= fondo;
      v.add(centro);
      pos.setXYZ(n, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return new Mesh(g, mat);
}

function bola(radio: number, mat: Material, posicion: Punto, escala: Punto = [1, 1, 1]) {
  const m = new Mesh(new SphereGeometry(radio, 40, 28), mat);
  m.position.set(...posicion);
  m.scale.set(...escala);
  return m;
}

/** Una superficie hecha punto por punto (u, v van de 0 a 1). */
function rejilla(columnas: number, filas: number, punto: (u: number, v: number) => Punto, mat: Material) {
  const vertices: number[] = [];
  const caras: number[] = [];
  for (let j = 0; j <= filas; j++) for (let i = 0; i <= columnas; i++) vertices.push(...punto(i / columnas, j / filas));
  for (let j = 0; j < filas; j++) {
    for (let i = 0; i < columnas; i++) {
      const a = j * (columnas + 1) + i;
      const b = a + columnas + 1;
      caras.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  g.setIndex(caras);
  g.computeVertexNormals();
  return new Mesh(g, mat);
}

/** Interpola en una lista de [x, y] ordenada por x. */
const entre = (tabla: [number, number][], x: number) => {
  const i = tabla.findIndex(([tx]) => tx >= x);
  if (i <= 0) return tabla[i === 0 ? 0 : tabla.length - 1]![1];
  const [x0, y0] = tabla[i - 1]!;
  const [x1, y1] = tabla[i]!;
  const k = (1 - Math.cos((Math.PI * (x - x0)) / (x1 - x0))) / 2;
  return y0 + (y1 - y0) * k;
};

// Hasta dónde baja el pelo según el lado (0 = al frente, ±π = atrás): raya a un lado y capul que cae al otro
const NACIMIENTO: [number, number][] = [
  [-Math.PI, -0.6], [-2.0, -0.4], [-1.4, -0.08], [-0.95, 0.26], [-0.6, 0.5], [-0.36, 0.7],
  [0, 0.67], [0.4, 0.55], [0.75, 0.4], [1.05, 0.18], [1.4, -0.1], [2.0, -0.4], [Math.PI, -0.6],
];

// El contorno del saco (radio según la altura) y qué tan adelante está su frente
const SACO: [number, number][] = [[1.52, -2.9], [1.46, -2.05], [1.27, -1.62], [0.86, -1.38], [0.44, -1.27], [0.29, -1.18]];
const radioSaco = (y: number) => {
  const i = SACO.findIndex(([, ty]) => ty >= y);
  if (i <= 0) return SACO[i === 0 ? 0 : SACO.length - 1]![0];
  const [r0, y0] = SACO[i - 1]!;
  const [r1, y1] = SACO[i]!;
  return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
};
const zSaco = (x: number, y: number) => 0.6 * Math.sqrt(Math.max(0, radioSaco(y) ** 2 - x ** 2));

function rubor() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const d = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  d.addColorStop(0, "rgba(232, 92, 100, 0.42)");
  d.addColorStop(1, "rgba(232, 92, 100, 0)");
  g.fillStyle = d;
  g.fillRect(0, 0, 64, 64);
  const textura = new CanvasTexture(c);
  textura.colorSpace = SRGBColorSpace;
  return new MeshBasicMaterial({ map: textura, transparent: true, depthWrite: false });
}

function modelar() {
  const piel = material(0xf0b592, 0.62);
  const pelo = material(0x3a2118, 0.42, 0.05);
  const pestana = material(0x1c0f0b, 0.5);
  const blanco = material(0xfdfbf8, 0.25);
  const iris = material(0x6b3a1c, 0.3);
  const pupila = material(0x0f0906, 0.2);
  const brillo = new MeshBasicMaterial({ color: 0xffffff });
  const labio = material(0xc45566, 0.45);
  const oscuro = material(0x4a1420, 0.8);
  const colorete = rubor();
  const saco = material(0x17477d, 0.55, 0.05);
  const camisa = material(0xf6f7fb, 0.6);
  camisa.side = DoubleSide;
  const solapa = material(0x2463a3, 0.5, 0.08);
  solapa.side = DoubleSide;
  const oro = material(0xf4d751, 0.3, 0.55);
  const marino = material(0x10151f, 0.35, 0.3);

  const busto = new Group();
  const cabeza = new Group();
  // gira desde la base del cuello, como una cabeza de verdad
  cabeza.position.y = -0.7;
  const dentro = new Group();
  dentro.position.y = 0.7;
  cabeza.add(dentro);

  // Cara
  const craneo = new SphereGeometry(1, 72, 56);
  craneo.rotateY(-Math.PI / 2); // la costura queda atrás, tapada por el pelo
  const pos = craneo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) * RY;
    const k = estrechar(y);
    pos.setXYZ(i, pos.getX(i) * RX * k, y, pos.getZ(i) * RZ * k);
  }
  craneo.computeVertexNormals();
  dentro.add(new Mesh(craneo, piel));

  const ojos: Group[] = [];
  const miradas: Group[] = [];
  for (const lado of [-1, 1]) {
    const ojo = new Group();
    ojo.position.set(lado * 0.33, 0.02, zCara(0.33, 0.02) - 0.052);
    ojo.rotation.y = lado * 0.27;
    const mirada = new Group();
    mirada.add(
      bola(0.098, iris, [0, -0.004, 0.064], [1, 1.05, 0.42]),
      bola(0.054, pupila, [0, -0.004, 0.094], [1, 1.05, 0.4]),
      bola(0.027, brillo, [0.034, 0.038, 0.114]),
      bola(0.012, brillo, [-0.03, -0.036, 0.113])
    );
    const linea = new Mesh(new TorusGeometry(0.163, 0.023, 10, 40, Math.PI * 0.84), pestana);
    linea.position.set(0, 0.012, 0.056);
    linea.rotation.z = Math.PI * 0.08;
    linea.scale.y = 1.1;
    const punta = trazo(
      [
        [lado * 0.135, 0.075, 0.056],
        [lado * 0.19, 0.11, 0.035],
        [lado * 0.225, 0.155, 0.01],
      ],
      0.022,
      pestana,
      (t) => 1 - 0.85 * t
    );
    ojo.add(bola(0.158, blanco, [0, 0, 0], [1, 1.13, 0.52]), mirada, linea, punta);
    dentro.add(ojo);
    ojos.push(ojo);
    miradas.push(mirada);

    const ceja = (x: number, y: number): Punto => [lado * x, y, zCara(x, y) + 0.008];
    dentro.add(trazo([ceja(0.15, 0.3), ceja(0.34, 0.365), ceja(0.52, 0.31)], 0.028, pelo));

    const x = lado * 0.5;
    const y = -0.25;
    const mejilla = new Mesh(new CircleGeometry(0.19, 32), colorete);
    mejilla.position.set(x, y, zCara(x, y) + 0.012);
    mejilla.lookAt(mejilla.position.clone().add(new Vector3(x / RX ** 2, y / RY ** 2, mejilla.position.z / RZ ** 2).normalize()));
    dentro.add(mejilla);
    dentro.add(bola(0.17, piel, [lado * 0.88, -0.05, -0.04], [0.55, 1, 0.55]));
    dentro.add(bola(0.052, oro, [lado * 0.9, -0.27, 0.05]));
  }

  dentro.add(bola(0.066, piel, [0, -0.19, zCara(0, -0.19) - 0.012], [1, 0.86, 0.85]));

  const labios = (x: number, y: number): Punto => [x, y, zCara(x, y) + 0.006];
  const sonrisa = trazo([labios(-0.2, -0.43), labios(-0.1, -0.488), labios(0, -0.503), labios(0.1, -0.488), labios(0.2, -0.43)], 0.033, labio);
  const boca = new Group();
  boca.position.set(0, -0.47, zCara(0, -0.47) - 0.004);
  boca.rotation.x = 0.3;
  const borde = new Mesh(new TorusGeometry(0.108, 0.028, 12, 40), labio);
  borde.scale.set(1.12, 0.78, 1);
  borde.position.z = 0.02;
  boca.add(bola(0.11, oscuro, [0, 0, 0], [1.12, 0.78, 0.25]), bola(0.07, blanco, [0, 0.044, 0.012], [1.3, 0.34, 0.3]), borde);
  boca.visible = false;
  dentro.add(sonrisa, boca);

  // Pelo: melena atrás, casquete con su línea de nacimiento y dos caídas sobre los hombros
  dentro.add(bola(1, pelo, [0, -0.14, -0.4], [1.12, 1.27, 0.74]), bola(0.75, pelo, [0, -0.9, -0.36], [1.42, 1, 0.62]));
  const peloDoble = pelo.clone();
  peloDoble.side = DoubleSide;
  dentro.add(
    rejilla(
      220,
      48,
      (u, v) => {
        const lado = -Math.PI + u * 2 * Math.PI;
        const bajo = Math.acos(entre(NACIMIENTO, lado));
        const angulo = v * bajo;
        // con volumen arriba y pegado a la piel justo en el borde
        const r = 1.12 - 0.085 * v ** 5;
        return [RX * r * Math.sin(angulo) * Math.sin(lado), RY * r * Math.cos(angulo) + 0.015, RZ * r * Math.sin(angulo) * Math.cos(lado)];
      },
      peloDoble
    )
  );
  // el mechón del capul: nace en la raya y cae de lado, pegado a la frente
  dentro.add(trazo([[-0.4, 0.93, 0.5], [0.0, 0.83, 0.68], [0.42, 0.64, 0.7], [0.71, 0.4, 0.58], [0.89, 0.06, 0.38]], 0.135, pelo, undefined, 0.45));
  const caida = (t: number) => Math.min(1, 0.45 + t * 3) * (1 - 0.8 * t ** 2.6);
  for (const lado of [-1, 1]) {
    dentro.add(
      trazo([[lado * 0.74, 0.62, 0.14], [lado * 0.95, 0.06, 0.1], [lado * 0.94, -0.62, 0.14], [lado * 1.05, -1.14, 0.26], [lado * 0.84, -1.55, 0.5]], 0.28, pelo, caida, 0.8),
      trazo([[lado * 0.8, 0.3, -0.2], [lado * 1.02, -0.4, -0.12], [lado * 1.14, -1.0, 0.02], [lado * 1.02, -1.42, 0.3]], 0.22, pelo, caida)
    );
  }

  // Diadema con micrófono: es la asistente
  const arco = new Mesh(new TorusGeometry(1.14, 0.03, 10, 80, Math.PI), marino);
  arco.scale.y = 1.07;
  arco.position.set(0, -0.03, 0.08);
  dentro.add(arco);
  for (const lado of [-1, 1]) {
    dentro.add(bola(0.19, marino, [lado * 1.12, -0.05, 0.28], [0.55, 1.05, 1]));
    const aro = new Mesh(new TorusGeometry(0.125, 0.024, 8, 32), oro);
    aro.position.set(lado * 1.225, -0.05, 0.28);
    aro.rotation.y = Math.PI / 2;
    dentro.add(aro);
  }
  dentro.add(
    trazo([[1.15, -0.16, 0.38], [1.02, -0.47, 0.76], [0.72, -0.62, 0.95], [0.42, -0.62, 0.99]], 0.022, oro, () => 1),
    bola(0.068, marino, [0.4, -0.62, 0.99], [1.25, 1, 1])
  );

  // Cuello y busto
  const cuello = new Mesh(new CylinderGeometry(0.26, 0.31, 0.62, 40), piel);
  cuello.position.set(0, -1.03, -0.06);
  const torso = new Mesh(new LatheGeometry([new Vector2(0, -2.9), ...SACO.map(([r, y]) => new Vector2(r, y))], 72), saco);
  torso.scale.z = 0.6;
  busto.add(cuello, torso, cabeza);

  const arriba = -1.2;
  const punta = -2.02;
  const ancho = (v: number) => 0.31 * (1 - v) + 0.005;
  busto.add(
    rejilla(
      16,
      24,
      (u, v) => {
        const y = arriba + (punta - arriba) * v;
        const x = (u * 2 - 1) * ancho(v);
        return [x, y, zSaco(x, y) + 0.02];
      },
      camisa
    )
  );
  for (const lado of [-1, 1]) {
    busto.add(
      rejilla(
        6,
        24,
        (u, v) => {
          const y = arriba + (punta - arriba) * v;
          const x = lado * (ancho(v) - 0.015 + u * 0.17 * Math.sin(Math.PI * (0.12 + 0.82 * v)));
          return [x, y, zSaco(x, y) + 0.045 - u * 0.02];
        },
        solapa
      )
    );
  }
  busto.add(bola(0.062, oro, [0.42, -1.68, zSaco(0.42, -1.68) + 0.05]));

  return { busto, cabeza, ojos, miradas, boca, sonrisa };
}

/** Lanza un error si el equipo no tiene WebGL: quien la llama pone el dibujo de respaldo. */
export function crearAvatar(contenedor: HTMLElement): Avatar {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
  const lienzo = renderer.domElement;
  lienzo.style.width = lienzo.style.height = "100%";
  lienzo.style.display = "block";
  lienzo.setAttribute("aria-hidden", "true");
  contenedor.appendChild(lienzo);

  const escena = new Scene();
  const camara = new PerspectiveCamera(27, 1, 0.1, 50);
  camara.position.set(0, 0, 6.75);
  camara.lookAt(0, -0.14, 0);

  const principal = new DirectionalLight(0xfff6ec, 1.7);
  principal.position.set(1.6, 2.2, 3.6);
  const relleno = new DirectionalLight(0xbcd4ff, 0.55);
  relleno.position.set(-2.6, 0.2, 2.2);
  const contra = new DirectionalLight(0xf4d751, 1.7);
  contra.position.set(-2.2, 1.6, -2.2);
  escena.add(new HemisphereLight(0xfff0e6, 0x2b3a5c, 1.35), principal, relleno, contra);

  const { busto, cabeza, ojos, miradas, boca, sonrisa } = modelar();
  escena.add(busto);

  const ajustar = () => {
    const lado = contenedor.clientWidth || 116;
    renderer.setSize(lado, lado, false);
    renderer.render(escena, camara);
  };
  const tamano = new ResizeObserver(ajustar);
  tamano.observe(contenedor);
  ajustar();

  // Sigue el puntero con la cara y los ojos
  const puntero = { x: 0, y: 0 };
  const alMover = (e: PointerEvent) => {
    const r = lienzo.getBoundingClientRect();
    const limitar = (n: number) => Math.max(-1, Math.min(1, n));
    puntero.x = limitar((e.clientX - (r.left + r.width / 2)) / (window.innerWidth * 0.55));
    puntero.y = limitar((e.clientY - (r.top + r.height / 2)) / (window.innerHeight * 0.55));
  };
  window.addEventListener("pointermove", alMover, { passive: true });

  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0.15 : 1;
  let estado: EstadoAvatar = "idle";
  let cuadro = 0;
  let ultimo = 0;
  let parpadeo = -1;
  let proximo = 1.2;
  let abertura = 0;

  const animar = (ms: number) => {
    cuadro = requestAnimationFrame(animar);
    if (ms - ultimo < 30) return; // unos 30 cuadros por segundo: se ve igual y gasta la mitad
    ultimo = ms;
    const t = ms / 1000;

    let ry = puntero.x * 0.4 + Math.sin(t * 0.53) * 0.07 * quieto;
    let rx = puntero.y * 0.16 + Math.sin(t * 0.71) * 0.025 * quieto;
    let rz = Math.sin(t * 0.41) * 0.03 * quieto;
    if (estado === "hablando") rx += Math.sin(t * 5.2) * 0.028 * quieto;
    if (estado === "escuchando") [rx, rz] = [0.06, -0.11];
    if (estado === "pensando") [ry, rx, rz] = [-0.24, -0.14, 0.09];
    cabeza.rotation.x += (rx - cabeza.rotation.x) * 0.12;
    cabeza.rotation.y += (ry - cabeza.rotation.y) * 0.12;
    cabeza.rotation.z += (rz - cabeza.rotation.z) * 0.1;
    busto.position.y = Math.sin(t * 1.7) * 0.016 * quieto;

    if (t > proximo) {
      parpadeo = t;
      proximo = t + 2.2 + Math.random() * 3.2;
    }
    const f = (t - parpadeo) / 0.17;
    const cierre = parpadeo >= 0 && f < 1 ? Math.sin(f * Math.PI) : 0;
    for (const ojo of ojos) ojo.scale.y = 1 - cierre * 0.9;
    for (const m of miradas) {
      m.position.x += (puntero.x * 0.03 - m.position.x) * 0.2;
      m.position.y += ((estado === "pensando" ? 0.035 : -puntero.y * 0.022) - m.position.y) * 0.2;
    }

    // La boca se mueve con un ritmo parecido a las sílabas
    const meta = estado === "hablando" ? Math.min(1, 0.2 + Math.abs(Math.sin(t * 9.3) * Math.sin(t * 5.9 + 1.3)) + 0.2 * Math.abs(Math.sin(t * 14.1))) : 0;
    abertura += (meta - abertura) * 0.6;
    boca.visible = abertura > 0.1;
    sonrisa.visible = !boca.visible;
    boca.scale.y = 0.3 + abertura * 0.95;

    renderer.render(escena, camara);
  };
  cuadro = requestAnimationFrame(animar);

  return {
    ponerEstado: (e) => {
      estado = e;
    },
    destruir: () => {
      cancelAnimationFrame(cuadro);
      tamano.disconnect();
      window.removeEventListener("pointermove", alMover);
      escena.traverse((o) => {
        if (o instanceof Mesh) {
          o.geometry.dispose();
          (o.material as Material).dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      lienzo.remove();
    },
  };
}
