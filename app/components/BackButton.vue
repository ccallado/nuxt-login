<template>
  <UButton
    v-if="backUrl"
    :to="backUrl"
    color="neutral"
    variant="ghost"
    icon="i-lucide-arrow-left"
    label="Volver atrás"
  />
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'

const props = defineProps<{
  currentPath: string
}>()

const backUrl = ref<string | null>(null)

async function loadBackUrl(path: string) {
  try {
    const result = await $fetch<{ direccion: string | null, etiqueta: string | null }>(
      '/api/admin/menu-back',
      { query: { path } }
    )
    backUrl.value = result.direccion ?? null
  } catch (e) {
    console.error('❌ Error cargando menú padre:', e)
    backUrl.value = null
  }
}

onMounted(() => {
  loadBackUrl(props.currentPath)
})

// Recargar si cambia la ruta
watch(() => props.currentPath, (newPath) => {
  loadBackUrl(newPath)
})
</script>
