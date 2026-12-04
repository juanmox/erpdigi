import { Camera } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { hayCamaraEnVivo, qrDeFoto, qrEnImagen } from '../leer-qr'
import { prepararSonido } from '../utiles'

interface Props {
  onLeido: (texto: string) => void
  onFallo: (detalle: string) => void
}

/**
 * Leer un QR con la cámara del equipo, para quien no tiene lector. Con HTTPS
 * abre el video en vivo; sin él el navegador no lo permite y se toma una foto.
 */
export function BotonCamara({ onLeido, onFallo }: Props) {
  const archivo = useRef<HTMLInputElement>(null)
  const [enVivo, setEnVivo] = useState(false)
  const [leyendo, setLeyendo] = useState(false)

  async function leerFoto(foto: File) {
    setLeyendo(true)
    try {
      const texto = await qrDeFoto(foto)
      if (texto) onLeido(texto)
      else onFallo('No se encontró un QR en la foto. Que se vea completo, enfocado y sin reflejos.')
    } catch {
      onFallo('No se pudo abrir la foto. Tomala otra vez.')
    } finally {
      setLeyendo(false)
    }
  }

  return (
    <>
      <input
        ref={archivo}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        data-testid="foto-qr"
        onChange={(e) => {
          const foto = e.target.files?.[0]
          // Para que la misma foto vuelva a disparar el cambio.
          e.target.value = ''
          if (foto) void leerFoto(foto)
        }}
      />
      <Button
        type="button"
        className="h-12 gap-2 px-4"
        disabled={leyendo}
        onClick={() => {
          prepararSonido()
          if (hayCamaraEnVivo()) setEnVivo(true)
          else archivo.current?.click()
        }}
      >
        <Camera className="size-5" /> {leyendo ? 'Leyendo…' : 'Cámara'}
      </Button>
      {enVivo && (
        <VisorQr
          onCerrar={() => setEnVivo(false)}
          onLeido={(texto) => {
            setEnVivo(false)
            onLeido(texto)
          }}
          onFoto={() => {
            setEnVivo(false)
            archivo.current?.click()
          }}
        />
      )}
    </>
  )
}

function VisorQr({ onLeido, onCerrar, onFoto }: { onLeido: (texto: string) => void; onCerrar: () => void; onFoto: () => void }) {
  // Estado y no ref: el diálogo monta su contenido después que este componente.
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  const [error, setError] = useState<string | null>(null)
  const alLeer = useRef(onLeido)
  alLeer.current = onLeido

  useEffect(() => {
    if (!video) return
    let vivo = true
    let flujo: MediaStream | null = null
    let espera: ReturnType<typeof setTimeout>
    const lienzo = document.createElement('canvas')

    function mirar() {
      if (!vivo || !video) return
      if (video.videoWidth > 0) {
        const texto = qrEnImagen(lienzo, video, video.videoWidth, video.videoHeight, 800)
        if (texto) {
          vivo = false
          alLeer.current(texto)
          return
        }
      }
      espera = setTimeout(mirar, 150)
    }

    ;(async () => {
      try {
        flujo = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (!vivo) {
          flujo.getTracks().forEach((t) => t.stop())
          return
        }
        video.srcObject = flujo
        await video.play()
        mirar()
      } catch {
        if (vivo) setError('No se pudo usar la cámara. Revisá el permiso del navegador o tomá una foto.')
      }
    })()

    return () => {
      vivo = false
      clearTimeout(espera)
      flujo?.getTracks().forEach((t) => t.stop())
    }
  }, [video])

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Leer QR</DialogTitle>
          <DialogDescription>Apuntá la cámara al código: se lee solo.</DialogDescription>
        </DialogHeader>
        {error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : (
          <video ref={setVideo} muted playsInline className="aspect-square w-full rounded-lg bg-black object-cover" />
        )}
        <Button variant="outline" onClick={onFoto}>
          Tomar una foto
        </Button>
      </DialogContent>
    </Dialog>
  )
}
