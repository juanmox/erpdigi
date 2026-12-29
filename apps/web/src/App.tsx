import { Navigate, Route, BrowserRouter, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { Shell } from '@/app/shell'
import { AuthProvider, useAuth } from '@/features/auth/auth-context'
import { LoginPage } from '@/features/auth/login-page'
import { SeleccionarEmpresa } from '@/features/auth/seleccionar-empresa'
import { CatalogoPage } from '@/features/catalogo/catalogo-page'
import { ConsumoPage } from '@/features/costeo-consumo/consumo-page'
import { EstandarPage } from '@/features/costeo-estandar/estandar-page'
import { OrdenesPage } from '@/features/costeo-ordenes/ordenes-page'
import { ReposicionesPage } from '@/features/costeo-reposiciones/reposiciones-page'
import { SeguimientoReposicionesPage } from '@/features/costeo-reposiciones/seguimiento/seguimiento-page'
import { RollosPage } from '@/features/costeo-rollos/rollos-page'
import { InicioPage } from '@/features/inicio/inicio-page'
import { InventarioPage } from '@/features/inventario/inventario-page'
import { ConfiguracionPlantaPage } from '@/features/produccion/configuracion-page'
import { DashboardProdPage } from '@/features/produccion/dashboard/dashboard-page'
import { EscanearPage } from '@/features/produccion/escanear-page'
import { EstacionesPage } from '@/features/produccion/estaciones-page'
import { SeguimientoOpPage } from '@/features/produccion/seguimiento-page'
import { CotizacionPage } from '@/features/recetas/cotizacion-page'
import { OrdenesFacturacionPage } from '@/features/costeo-facturacion/ordenes-facturacion-page'
import { MaterialesPage } from '@/features/costeo-materiales/materiales-page'
import { ReportesPage } from '@/features/costeo-reportes/reportes-page'
import { TablerosPage } from '@/features/bi/tableros-page'
import { BitacoraPage } from '@/features/auditoria/bitacora-page'
import { RolesPage } from '@/features/roles/roles-page'
import { UsuariosPage } from '@/features/usuarios/usuarios-page'

function RutaProtegida({ children }: { children: React.ReactNode }) {
  const { autenticado, cargando, requiereSeleccionEmpresa } = useAuth()
  if (cargando) {
    return (
      <div className="flex min-h-svh items-center justify-center text-muted-foreground">
        Cargando…
      </div>
    )
  }
  if (!autenticado) return <Navigate to="/login" replace />
  if (requiereSeleccionEmpresa) return <SeleccionarEmpresa />
  return <>{children}</>
}

// Antes solo el sidebar ocultaba los links sin permiso — la ruta en sí no
// tenía ningún guard, así que navegar directo a la URL (ej. /recetas)
// cargaba la página igual. El backend rechaza las acciones de escritura,
// pero la lectura/navegación quedaba abierta. Exige al menos uno de los
// permisos indicados (mismo criterio "OR" que ya usan sidebar.tsx/
// cotizacion-page.tsx para decidir qué mostrar) o redirige a Inicio.
function RutaConPermiso({ children, permisos }: { children: React.ReactNode; permisos: string[] }) {
  const { tienePermiso } = useAuth()
  if (!permisos.some((p) => tienePermiso(p))) return <Navigate to="/" replace />
  return <>{children}</>
}

function RutaPublica({ children }: { children: React.ReactNode }) {
  const { autenticado, cargando } = useAuth()
  if (cargando) return null
  if (autenticado) return <Navigate to="/" replace />
  return <>{children}</>
}

function App() {
  return (
    <AuthProvider>
      {/* Un solo <Toaster> para toda la app — montarlo por pantalla
          duplicaria los avisos o los perderia al cambiar de ruta. Colores
          ricos (richColors) para que el nivel se distinga sin leer el
          texto, y un boton de cerrar visible en todos — los errores no
          desaparecen solos (ver lib/avisos.tsx) y necesitan una salida. */}
      <Toaster richColors closeButton position="top-center" />
      <BrowserRouter basename="/erp">
        <Routes>
          <Route
            path="/login"
            element={
              <RutaPublica>
                <LoginPage />
              </RutaPublica>
            }
          />
          <Route
            path="/"
            element={
              <RutaProtegida>
                <Shell />
              </RutaProtegida>
            }
          >
            <Route index element={<InicioPage />} />
            <Route
              path="recetas"
              element={
                <RutaConPermiso permisos={['recetas.cotizaciones.ver']}>
                  <CotizacionPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="catalogo"
              element={
                <RutaConPermiso
                  permisos={[
                    'recetas.productos.editar',
                    // Un rol que solo pudiera diseñar desarrollos llegaba a la
                    // API pero nunca a la pantalla que la usa.
                    'recetas.desarrollos.editar',
                    'recetas.recetas.editar',
                    'recetas.importar',
                  ]}
                >
                  <CatalogoPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="inventario/insumos"
              element={
                <RutaConPermiso permisos={['inventario.insumo.ver']}>
                  <InventarioPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="costeo/rollos"
              element={
                <RutaConPermiso permisos={['costeo.rollo.ver']}>
                  <RollosPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="costeo/ordenes"
              element={
                <RutaConPermiso permisos={['costeo.orden.ver']}>
                  <OrdenesPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="costeo/reposiciones"
              element={
                <RutaConPermiso permisos={['costeo.reposicion.ver']}>
                  <ReposicionesPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="costeo/reposiciones/seguimiento"
              element={
                <RutaConPermiso permisos={['costeo.reposicion.ver']}>
                  <SeguimientoReposicionesPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="costeo/consumo"
              element={
                <RutaConPermiso permisos={['costeo.consumo.ver']}>
                  <ConsumoPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="costeo/reportes"
              element={
                <RutaConPermiso permisos={['costeo.dashboard.ver']}>
                  <ReportesPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="dashboards"
              element={
                <RutaConPermiso permisos={['plataforma.tableros.acceder']}>
                  <TablerosPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="costeo/facturacion"
              element={
                <RutaConPermiso permisos={['costeo.of.ver']}>
                  <OrdenesFacturacionPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="costeo/materiales"
              element={
                <RutaConPermiso permisos={['costeo.material.ver']}>
                  <MaterialesPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="costeo/estandar"
              element={
                <RutaConPermiso permisos={['costeo.estandar.ver']}>
                  <EstandarPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="produccion/escanear"
              element={
                <RutaConPermiso permisos={['produccion.movimiento.capturar']}>
                  <EscanearPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="produccion/dashboard"
              element={
                <RutaConPermiso permisos={['produccion.dashboard.ver']}>
                  <DashboardProdPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="produccion/estaciones"
              element={
                <RutaConPermiso permisos={['produccion.mes.ver']}>
                  <EstacionesPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="produccion/seguimiento"
              element={
                <RutaConPermiso permisos={['produccion.mes.ver']}>
                  <SeguimientoOpPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="produccion/configuracion"
              element={
                <RutaConPermiso permisos={['produccion.configurar', 'produccion.ruta.alias']}>
                  <ConfiguracionPlantaPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="usuarios"
              element={
                <RutaConPermiso permisos={['plataforma.usuarios.administrar']}>
                  <UsuariosPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="roles"
              element={
                <RutaConPermiso permisos={['plataforma.roles.administrar']}>
                  <RolesPage />
                </RutaConPermiso>
              }
            />
            <Route
              path="bitacora"
              element={
                <RutaConPermiso permisos={['plataforma.auditoria.ver']}>
                  <BitacoraPage />
                </RutaConPermiso>
              }
            />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
