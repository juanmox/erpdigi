import { useState } from 'react'
import { useMarcaEmpresa } from '@/app/marca-empresa'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ApiError } from '@/lib/api'
import { avisarError, avisarExito } from '@/lib/avisos'
import { normalizarCodigoCosteo } from '@/lib/codigos-costeo'
import { mesApi } from '../api'
import { dia as diaCorto } from '../utiles'
import { imprimirHojasDeRuta } from '../imprimir'

/** Imprimir varias hojas de ruta: por lista de órdenes o por día de carga. */
export function DialogoHojas({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const marca = useMarcaEmpresa()
  const [dia, setDia] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' }))
  const [codigos, setCodigos] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function imprimir(params: { codigos?: string; cargadasEl?: string }) {
    setOcupado(true)
    try {
      const r = await mesApi.hojas(params)
      if (r.noEncontradas.length > 0) avisarError(`No encontré: ${r.noEncontradas.join(', ')}`)
      if (r.truncado) avisarError(`Son más de ${r.maximo}: se imprimen las primeras ${r.maximo}. Pedí el resto por código.`)
      if (r.ordenes.length === 0) {
        if (r.noEncontradas.length === 0) avisarError(`No hay órdenes cargadas el ${diaCorto(params.cargadasEl ?? null)} en ${marca.nombre}`)
        return
      }
      await imprimirHojasDeRuta(r.ordenes, marca, r.colorSemana)
      avisarExito(`${r.ordenes.length} hoja(s) de ruta enviadas a imprimir`)
    } catch (e) {
      avisarError(e instanceof ApiError ? e.message : 'No se pudieron generar las hojas')
    } finally {
      setOcupado(false)
    }
  }

  const lista = codigos
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map((c) => normalizarCodigoCosteo(c, 'OP'))

  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && !ocupado && onCerrar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Hojas de ruta</DialogTitle>
          <DialogDescription>Una hoja carta por orden, con el QR que se lee en cada estación.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label htmlFor="hojas-dia" className="text-xs">
            Las órdenes cargadas el día
          </Label>
          <div className="flex flex-wrap gap-2">
            <Input id="hojas-dia" type="date" value={dia} onChange={(e) => setDia(e.target.value)} className="w-44" />
            <Button disabled={!dia || ocupado} onClick={() => imprimir({ cargadasEl: dia })}>
              Imprimir las del día
            </Button>
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="hojas-codigos" className="text-xs">
            O estas órdenes (código o correlativo, separadas por espacio o renglón)
          </Label>
          <Textarea id="hojas-codigos" rows={4} value={codigos} onChange={(e) => setCodigos(e.target.value)} placeholder="26OP036844 36845" />
          <Button variant="outline" disabled={lista.length === 0 || lista.length > 200 || ocupado} onClick={() => imprimir({ codigos: lista.join(',') })}>
            Imprimir {lista.length || ''}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
