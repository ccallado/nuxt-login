<script setup lang="ts">
import type { NuxtError } from '#app'

const route = useRoute()
const token = route.query.token

const { fetch: refreshSession } = useUserSession()

try {
  await useFetch('/api/user/verify-email', {
    method: 'POST',
    body: { token }
  })
  await refreshSession()
  await navigateTo('/admin/dashboard')
} catch (error) {
  const err = error as NuxtError
  throw createError({
    statusCode: 400,
    message: err.statusText
  })
}
</script>

<template>
  <div>
    .
  </div>
</template>
