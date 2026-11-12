const activityThrottleMs = 60_000

export default defineNuxtPlugin(() => {
  const { user, loggedIn, clear } = useUserSession()
  const router = useRouter()
  let lastActivitySentAt = 0
  let requestInFlight = false

  function getStatusCode(error: unknown) {
    if (!error || typeof error !== 'object') return undefined
    if ('statusCode' in error && typeof error.statusCode === 'number') return error.statusCode
    if ('status' in error && typeof error.status === 'number') return error.status
    return undefined
  }

  async function sendActivity() {
    if (
      !loggedIn.value
      || !user.value?.sessionId
      || requestInFlight
      || Date.now() - lastActivitySentAt < activityThrottleMs
    ) {
      return
    }

    lastActivitySentAt = Date.now()
    requestInFlight = true

    try {
      await $fetch('/api/auth/session-activity', { method: 'POST' })
    } catch (error) {
      if (getStatusCode(error) === 401) {
        try {
          await clear()
        } catch (clearError) {
          console.error('No se pudo limpiar la sesión caducada:', clearError)
        }
        await router.push('/login')
      } else {
        console.error('No se pudo registrar la actividad de la sesión:', error)
      }
    } finally {
      requestInFlight = false
    }
  }

  function handleUserActivity(event: Event) {
    if (!event.isTrusted || document.visibilityState !== 'visible') return
    void sendActivity()
  }

  for (const eventName of ['pointerdown', 'pointermove', 'keydown', 'input', 'change', 'scroll', 'wheel', 'touchstart']) {
    window.addEventListener(eventName, handleUserActivity, { passive: true })
  }
})
