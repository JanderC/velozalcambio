// Lee los eventos que manda el servidor mientras la asistente responde (Server-Sent Events).

export interface EventoSse {
  evento: string;
  datos: unknown;
}

/** Devuelve los eventos completos y lo que quedó a medias para juntarlo con el siguiente trozo. */
export function leerEventos(buffer: string): { eventos: EventoSse[]; resto: string } {
  const partes = buffer.split(/\r?\n\r?\n/);
  const resto = partes.pop() ?? "";
  const eventos: EventoSse[] = [];
  for (const parte of partes) {
    let evento = "message";
    const datos: string[] = [];
    for (const linea of parte.split(/\r?\n/)) {
      if (linea.startsWith("event:")) evento = linea.slice(6).trim();
      else if (linea.startsWith("data:")) datos.push(linea.slice(5).trimStart());
    }
    if (!datos.length) continue; // los latidos son solo comentarios
    try {
      eventos.push({ evento, datos: JSON.parse(datos.join("\n")) });
    } catch {
      // un evento dañado no tumba la conversación
    }
  }
  return { eventos, resto };
}
