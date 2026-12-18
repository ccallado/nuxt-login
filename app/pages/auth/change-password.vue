<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { newpasswordSchema } from '#shared/zod/new-password.schema'
import type { NewpasswordSchemaType } from '#shared/zod/new-password.schema'
import type { NuxtError } from '#app'

definePageMeta({
  // Página pública: se llega desde el enlace del correo, sin sesión iniciada.
  middleware: ['authenticated'],
  layout: 'default-layout'
})

const toast = useToast()
const route = useRoute()
const token = typeof route.query.token === 'string' ? route.query.token : ''
const loading = ref(false)

const password = reactive<Partial<NewpasswordSchemaType>>({
  token,
  new1: '',
  new2: ''
})

// Comprobamos el enlace antes de mostrar el formulario; el servidor lo vuelve a validar al guardar.
const { error: tokenError } = await useFetch('/api/user/verify-token', {
  method: 'POST',
  body: { token }
})

if (!token || tokenError.value) {
  throw createError({
    statusCode: 400,
    message: 'Token inválido o expirado'
  })
}

async function onSubmit(event: FormSubmitEvent<NewpasswordSchemaType>) {
  try {
    loading.value = true
    await $fetch('/api/user/update-new-password', {
      method: 'PUT',
      body: event?.data
    })
    toast.add({
      title: 'Success',
      description: 'Your password have been updated.',
      icon: 'i-lucide-check',
      color: 'success'
    })
    await navigateTo('/login')
  } catch (error) {
    const err = error as NuxtError
    toast.add({
      title: 'Error',
      description: err.statusText || 'Failed to update your password.',
      icon: 'i-lucide-x',
      color: 'error'
    })
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-4 p-4 h-screen">
    <UPageCard
      title="Password"
      description="Escribe tu nueva contraseña."
      variant="subtle"
    >
      <UForm
        :schema="newpasswordSchema"
        :state="password"
        :loading="loading"
        class="flex flex-col gap-4 max-w-xs"
        @submit="onSubmit"
      >
        <UFormField name="new1">
          <UInput
            v-model="password.new1"
            type="password"
            placeholder="New password"
            class="w-full"
          />
        </UFormField>

        <UFormField name="new2">
          <UInput
            v-model="password.new2"
            type="password"
            placeholder="Retype new password"
            class="w-full"
          />
        </UFormField>

        <UButton
          label="Update"
          class="w-fit"
          type="submit"
        />
      </UForm>
    </UPageCard>

    <!-- <UPageCard
      title="Account"
      description="No longer want to use our service? You can delete your account here. This action is not reversible. All information related to this account will be deleted permanently."
      class="bg-linear-to-tl from-error/10 from-5% to-default"
    >
      <template #footer>
        <UButton
          label="Delete account"
          color="error"
        />
      </template>
    </UPageCard> -->
  </div>
</template>
