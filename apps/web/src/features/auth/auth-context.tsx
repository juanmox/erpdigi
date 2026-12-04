import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, apiFetch, registerRefreshHandler, setAccessToken } from '@/lib/api'
import { decodeJwt } from '@/lib/jwt'

export interface EmpresaDisponible {
  idEmpresa: number
  codigo: string
  nombreComercial: string | null
  /** Nombre legal, para documentos impresos. */
  razonSocial: string
  /** TODOS los roles del usuario en esa empresa: nunca se elige uno solo. */
  roles: string[]
  /** #RRGGBB de marca. Null si la empresa todavía no tiene color asignado. */
  colorMarca: string | null
  /** Logo como data URI; `null` si esa empresa todavía no tiene uno cargado. */
  logo: string | null
}

export interface Usuario {
  idUsuario: number
  username: string
  email: string | null
  nombreCompleto: string
}

interface SesionRespuesta {
  accessToken: string
  usuario: Usuario
  idEmpresa: number | null
  empresasDisponibles: EmpresaDisponible[]
}

interface AuthState {
  usuario: Usuario | null
  idEmpresa: number | null
  empresasDisponibles: EmpresaDisponible[]
  roles: string[]
  permisos: string[]
  /**
   * Minutos sin actividad antes de cerrar la sesión; 0 = nunca cerrar. Lo
   * resuelve el servidor (usuario → rol → 15 por defecto) y viaja en el token,
   * así que la pantalla no conoce la regla ni puede alterarla.
   */
  minutosInactividad: number
}

interface AuthContextValue extends AuthState {
  cargando: boolean
  autenticado: boolean
  requiereSeleccionEmpresa: boolean
  login: (username: string, password: string) => Promise<void>
  seleccionarEmpresa: (idEmpresa: number) => Promise<void>
  logout: () => Promise<void>
  tienePermiso: (permiso: string) => boolean
}

const ESTADO_VACIO: AuthState = {
  usuario: null,
  idEmpresa: null,
  empresasDisponibles: [],
  roles: [],
  permisos: [],
  minutosInactividad: 15,
}

const AuthContext = createContext<AuthContextValue | null>(null)

/**
 * La empresa en la que está ESTA pestaña. En `sessionStorage` a propósito: sobrevive a
 * una recarga (o a que el teléfono descarte la pestaña) y no se comparte entre pestañas,
 * que pueden estar en empresas distintas.
 */
const CLAVE_EMPRESA = 'digitexsa.empresa'

function recordarEmpresa(idEmpresa: number | null) {
  try {
    if (idEmpresa == null) sessionStorage.removeItem(CLAVE_EMPRESA)
    else sessionStorage.setItem(CLAVE_EMPRESA, String(idEmpresa))
  } catch {
    // Sin almacenamiento solo se pierde la empresa al recargar.
  }
}

function empresaRecordada(): number | undefined {
  try {
    return Number(sessionStorage.getItem(CLAVE_EMPRESA)) || undefined
  } catch {
    return undefined
  }
}

function estadoDesdeSesion(sesion: SesionRespuesta): AuthState {
  const claims = decodeJwt(sesion.accessToken)
  return {
    usuario: sesion.usuario,
    idEmpresa: sesion.idEmpresa,
    empresasDisponibles: sesion.empresasDisponibles,
    roles: claims?.roles ?? [],
    permisos: claims?.permisos ?? [],
    // ?? y no ||: 0 es "nunca cerrar", un valor legítimo que || convertiría
    // en 15 y activaría el cierre justo donde se pidió desactivarlo.
    minutosInactividad: claims?.minutosInactividad ?? 15,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<AuthState>(ESTADO_VACIO)
  const [cargando, setCargando] = useState(true)

  const aplicarSesion = useCallback((sesion: SesionRespuesta) => {
    setAccessToken(sesion.accessToken)
    recordarEmpresa(sesion.idEmpresa)
    setEstado(estadoDesdeSesion(sesion))
  }, [])

  const intentarRefrescar = useCallback(async (): Promise<boolean> => {
    try {
      const sesion = await apiFetch<SesionRespuesta>('/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ idEmpresa: empresaRecordada() }),
      })
      aplicarSesion(sesion)
      return true
    } catch (e) {
      // Solo se cierra la sesión si el servidor la rechaza. Un corte de red o los
      // segundos de un despliegue (502) no pueden botar a nadie ni borrar lo que
      // está llenando: se reintenta en la siguiente petición.
      if (e instanceof ApiError && e.status === 401) {
        setAccessToken(null)
        setEstado(ESTADO_VACIO)
      }
      return false
    }
  }, [aplicarSesion])

  useEffect(() => {
    registerRefreshHandler(intentarRefrescar)
    intentarRefrescar().finally(() => setCargando(false))
  }, [intentarRefrescar])

  const login = useCallback(
    async (username: string, password: string) => {
      const sesion = await apiFetch<SesionRespuesta>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      })
      aplicarSesion(sesion)
    },
    [aplicarSesion],
  )

  const seleccionarEmpresa = useCallback(
    async (idEmpresa: number) => {
      const sesion = await apiFetch<SesionRespuesta>('/auth/seleccionar-empresa', {
        method: 'POST',
        body: JSON.stringify({ idEmpresa }),
      })
      aplicarSesion(sesion)
    },
    [aplicarSesion],
  )

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' })
    } catch {
      // si el logout falla igual limpiamos la sesión local
    }
    recordarEmpresa(null)
    setAccessToken(null)
    setEstado(ESTADO_VACIO)
  }, [])

  const tienePermiso = useCallback((permiso: string) => estado.permisos.includes(permiso), [estado.permisos])

  const value = useMemo<AuthContextValue>(
    () => ({
      ...estado,
      cargando,
      autenticado: estado.usuario !== null,
      requiereSeleccionEmpresa:
        estado.usuario !== null && estado.idEmpresa === null && estado.empresasDisponibles.length > 1,
      login,
      seleccionarEmpresa,
      logout,
      tienePermiso,
    }),
    [estado, cargando, login, seleccionarEmpresa, logout, tienePermiso],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return ctx
}

export { ApiError }
