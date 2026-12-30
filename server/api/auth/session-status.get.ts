// Comprueba si la sesión sigue viva SIN contar como actividad (no toca modifiedAt).
// No es pública: si la sesión caducó por inactividad o fue cerrada, session-verifier responde 401.
export default defineEventHandler(() => ({ active: true }))
