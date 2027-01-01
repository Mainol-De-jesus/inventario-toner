export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Los errores de descargas llegan como Blob: se lee el mensaje JSON del backend. */
export async function blobErrMsg(e: any): Promise<string> {
  try {
    return JSON.parse(await (e.error as Blob).text()).message ?? 'No se pudo exportar';
  } catch {
    return e?.status === 0 ? 'No hay conexión con el servidor' : 'No se pudo exportar';
  }
}