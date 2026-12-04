import jsQR from 'jsqr'

/** Busca un QR en una imagen reducida a `ladoMax` píxeles. */
export function qrEnImagen(
  lienzo: HTMLCanvasElement,
  fuente: CanvasImageSource,
  ancho: number,
  alto: number,
  ladoMax: number,
): string | null {
  const escala = Math.min(1, ladoMax / Math.max(ancho, alto))
  lienzo.width = Math.max(1, Math.round(ancho * escala))
  lienzo.height = Math.max(1, Math.round(alto * escala))
  const ctx = lienzo.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(fuente, 0, 0, lienzo.width, lienzo.height)
  const { data } = ctx.getImageData(0, 0, lienzo.width, lienzo.height)
  // Nuestros QR son siempre oscuros sobre claro: probar también el negativo duplica el tiempo.
  return jsQR(data, lienzo.width, lienzo.height, { inversionAttempts: 'dontInvert' })?.data.trim() || null
}

/**
 * El QR de una foto. Se prueba en varios tamaños: una foto de teléfono a tamaño
 * completo trae ruido que a veces impide encontrarlo, y muy reducida pierde los
 * módulos de un QR que salió chico.
 */
export async function qrDeFoto(archivo: File): Promise<string | null> {
  const url = URL.createObjectURL(archivo)
  try {
    const imagen = new Image()
    imagen.src = url
    await imagen.decode()
    const lienzo = document.createElement('canvas')
    for (const lado of [1000, 1600, 640, 2400]) {
      const texto = qrEnImagen(lienzo, imagen, imagen.naturalWidth, imagen.naturalHeight, lado)
      if (texto) return texto
      // Deja respirar a la pantalla entre intentos.
      await new Promise((r) => setTimeout(r))
    }
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** El video en vivo solo existe en contextos seguros (HTTPS o localhost). */
export const hayCamaraEnVivo = () => window.isSecureContext && !!navigator.mediaDevices?.getUserMedia
