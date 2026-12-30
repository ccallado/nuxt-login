// Bloqueos de edición de los formularios (server/utils/bloqueos.ts, /api/bloqueos).
// Al entrar en modo edición se bloquea el registro; mientras sigue abierto se renueva el bloqueo y al guardar,
// cancelar o salir de la página se libera. Si otra sesión lo tiene, se avisa de quién, en qué sesión y desde cuándo.
import { onBeforeUnmount, onMounted } from 'vue'

interface BloqueoActivo {
  id: number
  timer: ReturnType<typeof setInterval>
}

export interface InfoBloqueoCliente {
  usuario: string
  sesion: string | null
  dispositivo: string | null
  ip: string | null
  desde: string
  tipo: string
}

/** Si un error de la API es un registro bloqueado (423), sus datos: usuario, sesión y desde cuándo. */
export function bloqueoDelError(error: unknown): { mensaje: string, info?: InfoBloqueoCliente } | null {
  const err = error as { statusCode?: number, status?: number, data?: { message?: string, data?: { bloqueo?: InfoBloqueoCliente } } }
  if ((err?.statusCode ?? err?.status) !== 423) return null
  return { mensaje: err.data?.message || 'El registro está bloqueado por otro usuario.', info: err.data?.data?.bloqueo }
}

export function useBloqueos() {
  const toast = useToast()
  const requestFetch = useRequestFetch()
  // Identificador de esta ventana (plugins/ventana.client.ts): el bloqueo es suyo.
  const ventana = String(useNuxtApp().$ventana ?? '')
  const activos = new Map<string, BloqueoActivo>()

  function avisarBloqueo(error: unknown) {
    const bloqueo = bloqueoDelError(error)
    if (!bloqueo) return false
    toast.add({ title: 'Registro bloqueado', description: bloqueo.mensaje, color: 'warning', icon: 'i-lucide-lock', duration: 10000 })
    return true
  }

  /** Bloquea el registro para editarlo. Devuelve false (y avisa) si otra sesión lo tiene. */
  async function tomar(id: string, tabla: string, clave: string) {
    await liberar(id)
    try {
      const bloqueo = await requestFetch<{ id: number, duracion: number }>('/api/bloqueos', { method: 'POST', body: { tabla, clave } })
      const timer = setInterval(async () => {
        try {
          await requestFetch(`/api/bloqueos/${bloqueo.id}`, { method: 'PATCH' })
        } catch {
          // Lo borró un administrador o caducó: se deja de renovar; al guardar se volverá a comprobar.
          clearInterval(timer)
          activos.delete(id)
        }
      }, Math.max(30, bloqueo.duracion / 2) * 1000)
      activos.set(id, { id: bloqueo.id, timer })
      return true
    } catch (error) {
      if (!avisarBloqueo(error)) {
        toast.add({ title: 'No se pudo bloquear el registro', description: getApiErrorMessage(error, 'Inténtalo de nuevo.'), color: 'error' })
      }
      return false
    }
  }

  /** Libera el bloqueo de edición de un formulario (o todos). keepalive: al cerrar la pestaña. */
  async function liberar(id?: string, keepalive = false) {
    const ids = id === undefined ? [...activos.keys()] : [id]
    await Promise.all(ids.map(async (key) => {
      const bloqueo = activos.get(key)
      if (!bloqueo) return
      clearInterval(bloqueo.timer)
      activos.delete(key)
      if (keepalive) {
        fetch(`/api/bloqueos/${bloqueo.id}`, {
          method: 'DELETE',
          keepalive: true,
          credentials: 'same-origin',
          headers: ventana ? { 'x-ventana': ventana } : undefined
        }).catch(() => {})
        return
      }
      await requestFetch(`/api/bloqueos/${bloqueo.id}`, { method: 'DELETE' }).catch(() => {})
    }))
  }

  const alCerrar = () => {
    void liberar(undefined, true)
  }
  onMounted(() => window.addEventListener('pagehide', alCerrar))
  onBeforeUnmount(() => {
    window.removeEventListener('pagehide', alCerrar)
    void liberar(undefined, true)
  })

  return { tomar, liberar, avisarBloqueo }
}
