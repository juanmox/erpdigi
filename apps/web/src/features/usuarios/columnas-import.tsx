import type { ColumnaPreview } from '@/components/shared/import-preview-dialog'
import { Badge } from '@/components/ui/badge'
import type { FilaImportUsuario } from './types'

const ESTADOS: Record<FilaImportUsuario['estado'], string> = {
  NUEVO: 'Nuevo',
  AGREGA_ROLES: 'Agrega roles',
  SIN_CAMBIOS: 'Sin cambios',
  ERROR: 'Error',
}

// La contraseña no se muestra a propósito.
export const COLUMNAS_IMPORT_USUARIOS: ColumnaPreview<FilaImportUsuario>[] = [
  { key: 'fila', header: 'Fila', render: (f) => f.fila },
  {
    key: 'usuario',
    header: 'Usuario',
    render: (f) => (
      <>
        <div className="font-medium">{f.username || '—'}</div>
        <div className="text-muted-foreground text-xs">{f.nombreCompleto}</div>
        {f.email && <div className="text-muted-foreground text-xs">{f.email}</div>}
      </>
    ),
  },
  { key: 'empresa', header: 'Empresa', render: (f) => f.empresaNombre },
  {
    key: 'roles',
    header: 'Roles',
    className: 'max-w-xs whitespace-normal break-words',
    render: (f) => (
      <div className="flex flex-wrap gap-1">
        {f.roles.map((codigo, i) => (
          <Badge
            key={`${codigo}-${i}`}
            variant={f.rolesNuevos.some((r) => r.codigo === codigo) ? 'default' : 'secondary'}
          >
            {codigo}
          </Badge>
        ))}
      </div>
    ),
  },
  {
    key: 'resultado',
    header: 'Resultado',
    className: 'min-w-56 whitespace-normal',
    render: (f) => (
      <>
        <div className="font-medium">{ESTADOS[f.estado]}</div>
        {f.error && <div className="text-destructive text-xs">{f.error}</div>}
        {f.avisos.map((a) => (
          <div key={a} className="text-muted-foreground text-xs">
            {a}
          </div>
        ))}
      </>
    ),
  },
]
