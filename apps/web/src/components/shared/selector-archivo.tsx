import { useState } from 'react'
import type { Ref } from 'react'
import { FileSpreadsheet, Upload } from 'lucide-react'
import { cn } from '@/lib/utils'

interface SelectorArchivoProps {
  /** Se llama con el archivo elegido, ya sea por clic o arrastrado. */
  onArchivo: (archivo: File) => void
  /** Nombre del archivo ya elegido: la zona pasa a mostrarlo con "Cambiar archivo". */
  nombreArchivo?: string | null
  cargando?: boolean
  accept?: string
  /** Para que el padre pueda limpiar el input al reiniciar (y volver a elegir el mismo archivo). */
  inputRef?: Ref<HTMLInputElement>
  className?: string
}

/**
 * Zona grande para elegir el Excel de una plantilla: se hace clic en cualquier
 * parte o se arrastra el archivo encima. Reemplaza al `<input type="file">` pelado
 * del navegador ("Elegir archivo — No se ha seleccionado ningún archivo"), que
 * confundía: era un botón chico y gris y no quedaba claro qué hacer.
 */
export function SelectorArchivo({
  onArchivo,
  nombreArchivo,
  cargando = false,
  accept = '.xlsx',
  inputRef,
  className,
}: SelectorArchivoProps) {
  const [arrastrando, setArrastrando] = useState(false)
  const [rechazo, setRechazo] = useState<string | null>(null)

  const extension = accept.split(',')[0].trim().toLowerCase()

  function recibir(archivo: File | undefined) {
    if (!archivo) return
    if (extension.startsWith('.') && !archivo.name.toLowerCase().endsWith(extension)) {
      setRechazo(`El archivo tiene que ser un Excel (${extension}).`)
      return
    }
    setRechazo(null)
    onArchivo(archivo)
  }

  return (
    <div className={cn('min-w-0 flex-1', className)}>
      <label
        onDragOver={(e) => {
          e.preventDefault()
          setArrastrando(true)
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={(e) => {
          e.preventDefault()
          setArrastrando(false)
          recibir(e.dataTransfer.files?.[0])
        }}
        className={cn(
          'flex min-w-0 cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed px-4 py-4 transition-colors',
          'focus-within:ring-ring/50 focus-within:ring-2',
          arrastrando
            ? 'border-[var(--accent-brand)] bg-[var(--accent-brand)]/20'
            : nombreArchivo
              ? 'border-emerald-400 bg-emerald-100/80 hover:bg-emerald-100'
              : 'border-[var(--accent-brand)]/60 bg-[var(--accent-brand)]/10 hover:border-[var(--accent-brand)] hover:bg-[var(--accent-brand)]/15',
          cargando && 'pointer-events-none opacity-60',
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="sr-only"
          onChange={(e) => {
            recibir(e.target.files?.[0])
            // Sin esto, volver a elegir el MISMO archivo (por ejemplo tras corregirlo) no dispara onChange.
            e.target.value = ''
          }}
        />
        {nombreArchivo ? (
          <FileSpreadsheet className="size-7 shrink-0 text-emerald-600" aria-hidden />
        ) : (
          <Upload className="size-7 shrink-0 text-[var(--accent-brand)]" aria-hidden />
        )}
        <span className="min-w-0 text-sm">
          {nombreArchivo ? (
            <>
              <span className="block truncate font-medium" title={nombreArchivo}>
                {nombreArchivo}
              </span>
              <span className="text-muted-foreground text-xs">
                {cargando ? 'Leyendo…' : 'Clic o arrastrá otro archivo para cambiarlo'}
              </span>
            </>
          ) : (
            <>
              <span className="block font-semibold text-[var(--accent-brand)]">Elegir el archivo Excel</span>
              <span className="text-foreground/70 text-xs">
                Hacé clic aquí o arrastrá el archivo ({extension})
              </span>
            </>
          )}
        </span>
      </label>
      {rechazo && <p className="text-destructive mt-1 text-xs">{rechazo}</p>}
    </div>
  )
}
