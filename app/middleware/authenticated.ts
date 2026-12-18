// Páginas a las que se llega desde un enlace de correo, con o sin sesión iniciada.
const PUBLIC_PATHS = new Set([
  '/auth/forgot-password',
  '/auth/change-password',
  '/auth/verifica-email'
])

export default defineNuxtRouteMiddleware(async (to) => {
  if (PUBLIC_PATHS.has(to.path)) return

  const { user, loggedIn, fetch: refreshSession } = useUserSession()
  // En SSR, $fetch no reenvía las cookies del navegador: useRequestFetch sí.
  const requestFetch = useRequestFetch()

  // console.log({ aut: user.value?.authorizations })
  // 1. CONTROL DE ACCESO GLOBAL (Siempre al principio)
  // Evita bucles infinitos y protege las páginas públicas
  if (loggedIn.value && (to.path === '/login' || to.path === '/register')) {
    return navigateTo('/')
  }

  if (!loggedIn.value && to.path !== '/login' && to.path !== '/register') {
    return navigateTo('/login')
  }

  // Si no hay sesión activa tras el filtro anterior, detenemos cualquier proceso
  if (!loggedIn.value) return

  // 2. FILTRO DE METADATOS SAP
  let autobj = to.meta.autobj as string[] | undefined
  let autact = to.meta.autact as string[] | undefined
  let autvar = to.meta.autvar as Record<string, string> | undefined

  if ((!autobj || autobj.length === 0) && to.params.slug) {
    const slugActivo = Array.isArray(to.params.slug) ? to.params.slug.join('/') : to.params.slug
    const cleanSlug = slugActivo.replace(/^\/+|\/+$/g, '')

    try {
      // Llamamos a tu API real de public.pages
      const freshPage = await requestFetch<{ meta?: { obj_req?: string, act_req?: string, var_req?: string } | null }>(`/api/pages/${cleanSlug}`)

      if (freshPage?.meta) {
        // Almacenamos la definición en la ruta para que la pantalla [...slug].vue no tenga que volver a descargarla
        to.meta.pageData = freshPage

        // Inyectamos los campos jsonb de tu tabla public.pages en las variables de control
        autobj = freshPage.meta.obj_req ? [freshPage.meta.obj_req] : []
        autact = freshPage.meta.act_req ? [freshPage.meta.act_req] : ['03']
        autvar = freshPage.meta.var_req ? { FIELD: freshPage.meta.var_req } : {}

        console.log(`🔒 [SEGURIDAD] Ruta dinámica /${cleanSlug} blindada asíncronamente con: ${freshPage.meta.obj_req}`)
      }
    } catch (err) {
      // Si la página no existe, [...slug].vue muestra su propio 404.
      // Cualquier otro fallo deniega el acceso en vez de dejar pasar sin comprobar permisos.
      if ((err as { statusCode?: number })?.statusCode !== 404) {
        console.warn('⚠️ No se pudieron validar los metadatos de seguridad dinámicos de Postgres.')
        return navigateTo('/unauthorized')
      }
    }
  }

  // Si la página de destino no requiere autorizaciones específicas SAP, permitimos el acceso libre
  if (!autobj || autobj.length === 0) {
    return
  }

  // 3. SINCRONIZACIÓN EN CALIENTE / TIEMPO REAL (Postgresql)
  try {
    const syncCheck = await requestFetch<{ mustRefresh: boolean }>('/api/auth/sync-check', {
      credentials: 'include'
    })

    if (syncCheck?.mustRefresh) {
      await refreshSession()
      // console.log('🔄 Autorizaciones actualizadas en caliente para el usuario activo.')
    }
  } catch (error) {
    console.error('Error al sincronizar autorizaciones en segundo plano:', error)
  }

  // 4. PREPARACIÓN DE PERMISOS BLINDADA PARA TYPESCRIPT
  const { checkAuthority } = useSAPAuth()

  // Extraemos el primer índice asegurando un string primitivo con ?? ''
  const objReq: string = autobj[0] ?? ''

  // 👑 CORRECCIÓN DE TIPOS: Forzamos la extracción limpia del string y agregamos respaldo estricto
  const actReq: string = (autact && autact.length > 0) ? (autact[0] ?? '03') : '03'

  const varReq: Record<string, string> = autvar ?? {}

  // 5. EVALUACIÓN FINAL DE AUTORIDAD SAP
  if (!user.value || !checkAuthority(objReq, actReq, varReq)) {
    return navigateTo('/unauthorized')
  }
})
