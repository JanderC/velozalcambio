// Lo que se está escribiendo en un formulario queda guardado en este navegador mientras no se registra: si la página se
// recarga ("Actualizar" por una versión nueva, F5, se cerró la pestaña), al volver está todo como estaba, fotos incluidas.
// Va en IndexedDB y no en localStorage porque las capturas (File) se guardan tal cual y localStorage no las admite.
const BASE = "veloz-borradores";
const ALMACEN = "borradores";
// un borrador viejo no se ofrece: lo de ayer ya no es lo que se estaba cargando
const VIGENCIA_MS = 12 * 60 * 60 * 1000;

function abrir(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const pedido = indexedDB.open(BASE, 1);
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN);
    pedido.onsuccess = () => resolve(pedido.result);
    pedido.onerror = () => reject(pedido.error);
  });
}

async function operar<T>(modo: IDBTransactionMode, hacer: (almacen: IDBObjectStore) => IDBRequest): Promise<T> {
  const bd = await abrir();
  try {
    return await new Promise<T>((resolve, reject) => {
      const pedido = hacer(bd.transaction(ALMACEN, modo).objectStore(ALMACEN));
      pedido.onsuccess = () => resolve(pedido.result as T);
      pedido.onerror = () => reject(pedido.error);
    });
  } finally {
    bd.close();
  }
}

export async function leerBorrador<T>(clave: string): Promise<T | null> {
  try {
    const guardado = await operar<{ en: number; datos: T } | undefined>("readonly", (a) => a.get(clave));
    if (!guardado) return null;
    if (Date.now() - guardado.en > VIGENCIA_MS) {
      void borrarBorrador(clave);
      return null;
    }
    return guardado.datos;
  } catch {
    return null; // sin IndexedDB (modo privado, bloqueado): no se recuerda, nada más
  }
}

export async function guardarBorrador<T>(clave: string, datos: T): Promise<void> {
  try {
    await operar("readwrite", (a) => a.put({ en: Date.now(), datos }, clave));
  } catch {
    // no es grave: solo no se recuerda
  }
}

export async function borrarBorrador(clave: string): Promise<void> {
  try {
    await operar("readwrite", (a) => a.delete(clave));
  } catch {
    // no es grave
  }
}
