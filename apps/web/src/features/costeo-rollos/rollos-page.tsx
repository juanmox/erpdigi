import { useSearchParams } from 'react-router-dom'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuth } from '@/features/auth/auth-context'
import { TabCorregirIngreso } from './components/tab-corregir-ingreso'
import { TabEstado } from './components/tab-estado'
import { TabHistorial } from './components/tab-historial'
import { TabIngreso } from './components/tab-ingreso'
import { TabInventario } from './components/tab-inventario'
import { TabMontaje } from './components/tab-montaje'
import { TabPanel } from './components/tab-panel'

export function RollosPage() {
  const { tienePermiso } = useAuth()
  const puedeIngresar = tienePermiso('costeo.rollo.ingresar')
  const puedeMontar = tienePermiso('costeo.rollo.montar') || tienePermiso('costeo.rollo.desmontar')
  // Permiso propio, no `costeo.rollo.ver`: el historial dice quién montó y
  // quién desmontó cada rollo, y por ahora es solo para administradores.
  const puedeVerHistorial = tienePermiso('costeo.rollo.historial')
  // El inventario va con `costeo.rollo.ver`, el mismo del Panel de estado:
  // quien hace el conteo físico es BODEGUERO, que no tiene el de tableros.
  // La valorización en dinero sí es aparte, resuelta en el servidor.
  const puedeVerInventario = tienePermiso('costeo.rollo.ver')
  const puedeCorregirEstado = tienePermiso('costeo.rollo.corregir_estado')

  // La pestaña viaja en la URL para poder enlazar directo a Montaje desde el
  // error de "sin rollo montado" de Impresión de OPs. Se valida contra los
  // permisos: un ?tab= a una pestaña que el rol no ve dejaría la página vacía.
  const [params, setParams] = useSearchParams()
  const pedida = params.get('tab')
  const disponibles = [
    'panel',
    ...(puedeMontar ? ['montaje'] : []),
    ...(puedeIngresar ? ['ingreso', 'corregir'] : []),
    ...(puedeVerInventario ? ['inventario'] : []),
    ...(puedeVerHistorial ? ['historial'] : []),
    ...(puedeCorregirEstado ? ['estado'] : []),
  ]
  const tab = pedida && disponibles.includes(pedida) ? pedida : 'panel'

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4">
      <h1 className="text-xl font-semibold text-ink">Gestión de Rollos</h1>

      <Tabs
        value={tab}
        onValueChange={(v) => setParams(v === 'panel' ? {} : { tab: v }, { replace: true })}
      >
        <TabsList>
          <TabsTrigger value="panel">Panel de estado</TabsTrigger>
          {puedeMontar && <TabsTrigger value="montaje">Montaje</TabsTrigger>}
          {puedeIngresar && <TabsTrigger value="ingreso">Ingreso a bodega</TabsTrigger>}
          {puedeIngresar && <TabsTrigger value="corregir">Corregir ingreso</TabsTrigger>}
          {puedeVerInventario && <TabsTrigger value="inventario">Inventario</TabsTrigger>}
          {puedeVerHistorial && <TabsTrigger value="historial">Historial</TabsTrigger>}
          {puedeCorregirEstado && <TabsTrigger value="estado">Estado de rollos</TabsTrigger>}
        </TabsList>
        <TabsContent value="panel">
          <TabPanel />
        </TabsContent>
        {puedeMontar && (
          <TabsContent value="montaje">
            <TabMontaje />
          </TabsContent>
        )}
        {puedeIngresar && (
          <TabsContent value="ingreso">
            <TabIngreso />
          </TabsContent>
        )}
        {puedeIngresar && (
          <TabsContent value="corregir">
            <TabCorregirIngreso />
          </TabsContent>
        )}
        {puedeVerInventario && (
          <TabsContent value="inventario">
            <TabInventario />
          </TabsContent>
        )}
        {puedeVerHistorial && (
          <TabsContent value="historial">
            <TabHistorial />
          </TabsContent>
        )}
        {puedeCorregirEstado && (
          <TabsContent value="estado">
            <TabEstado />
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}
