import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { codigoRollo } from '@/features/costeo-rollos/codigo-rollo'
import type { InsumoTela } from '../types'
import type { ConsumoForm, PanelRollos } from './consumo-form'

export function CamposConsumo({
  idBase,
  valor,
  onCambiar,
  onElegirImpresora,
  panelRollos,
  telas,
  deshabilitado,
  invalidos,
}: {
  /** Prefijo de los `id`/`data-campo`; tiene que ser único por defecto. */
  idBase: string
  valor: ConsumoForm
  onCambiar: (parche: Partial<ConsumoForm>) => void
  onElegirImpresora: (idImpresora: string) => void
  panelRollos: PanelRollos | undefined
  telas: InsumoTela[] | undefined
  deshabilitado?: boolean
  /** Controles a marcar en rojo: `impresora`, `tela`, `papel`, `yardasTela`. */
  invalidos?: ReadonlySet<string>
}) {
  const id = (campo: string) => `${idBase}-${campo}`
  const malo = (campo: string) => !!invalidos?.has(campo)
  const montajeDe = (idImpresora: string) =>
    panelRollos?.find((p) => String(p.impresora.idImpresora) === idImpresora)?.montaje ?? null
  const sinRollo = !!valor.idImpresora && !!panelRollos && !montajeDe(valor.idImpresora)
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <div>
          <Label htmlFor={id('impresora')} className="mb-1 block text-xs">
            Impresora
          </Label>
          <Select value={valor.idImpresora} onValueChange={onElegirImpresora} disabled={deshabilitado}>
            <SelectTrigger
              id={id('impresora')}
              data-campo={id('impresora')}
              aria-invalid={malo('impresora')}
              className={cn('w-full', malo('impresora') && 'ring-2 ring-destructive')}
            >
              <SelectValue placeholder="Seleccionar…" />
            </SelectTrigger>
            <SelectContent>
              {(panelRollos ?? []).map((p) => (
                <SelectItem key={p.impresora.idImpresora} value={String(p.impresora.idImpresora)}>
                  {p.impresora.codigo}
                  {!p.montaje && ' · sin rollo'}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-0">
          <Label htmlFor={id('tela')} className="mb-1 block text-xs">
            Tela
          </Label>
          <Select
            value={valor.idInsumoTela}
            onValueChange={(v) => onCambiar({ idInsumoTela: v })}
            disabled={deshabilitado}
          >
            <SelectTrigger
              id={id('tela')}
              data-campo={id('tela')}
              aria-invalid={malo('tela')}
              className={cn('w-full min-w-0', malo('tela') && 'ring-2 ring-destructive')}
            >
              <SelectValue placeholder="Seleccionar…" />
            </SelectTrigger>
            <SelectContent>
              {telas?.map((t) => (
                <SelectItem key={t.idInsumo} value={String(t.idInsumo)}>
                  {t.codigo} - {t.descripcion}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label htmlFor={id('papel')} className="mb-1 block text-xs">
            Yardas papel
          </Label>
          <Input
            id={id('papel')}
            data-campo={id('papel')}
            aria-invalid={malo('papel')}
            type="number"
            inputMode="decimal"
            min={0}
            disabled={deshabilitado}
            value={valor.yardasPapel}
            onChange={(e) =>
              onCambiar({
                yardasPapel: e.target.value,
                yardasTela: valor.telaTocada ? valor.yardasTela : e.target.value,
              })
            }
          />
        </div>
        <div>
          <Label htmlFor={id('yardasTela')} className="mb-1 block text-xs">
            Yardas tela
          </Label>
          <Input
            id={id('yardasTela')}
            data-campo={id('yardasTela')}
            aria-invalid={malo('yardasTela')}
            type="number"
            inputMode="decimal"
            min={0}
            disabled={deshabilitado}
            value={valor.yardasTela}
            onChange={(e) => onCambiar({ yardasTela: e.target.value, telaTocada: true })}
          />
        </div>
      </div>
      {valor.idImpresora && panelRollos && (
        <p className={cn('text-xs', sinRollo ? 'text-amber-700 dark:text-amber-400' : 'text-ink-faint')}>
          {sinRollo
            ? 'Esa impresora no tiene rollo montado ahora.'
            : `Rollo montado: ${codigoRollo(montajeDe(valor.idImpresora)!.rolloPapel)}`}
        </p>
      )}
    </>
  )
}
