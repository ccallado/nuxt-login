<script setup lang="ts">
// Panel de indicadores (bloque stat-cards de las páginas creadas): en la raíz de la página o dentro de una columna.
defineProps<{
  block: {
    title?: string
    description?: string
    stats?: Array<{ label: string, value: string, change?: string, icon?: string }>
  }
}>()
</script>

<template>
  <div
    class="space-y-3"
  >
    <div class="border-b border-gray-200 dark:border-gray-800 pb-2">
      <h2 class="text-lg font-bold text-gray-900 dark:text-white">
        {{ block.title }}
      </h2>
      <p
        v-if="block.description"
        class="text-xs text-gray-500"
      >
        {{ block.description }}
      </p>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      <div
        v-for="(stat, idx) in block.stats || []"
        :key="idx"
        class="p-4 bg-gray-900/50 border border-gray-800 rounded-xl flex items-center justify-between shadow-sm"
      >
        <div class="space-y-1">
          <p class="text-xs font-semibold text-gray-400 uppercase tracking-wider">
            {{ stat.label }}
          </p>
          <div class="flex items-baseline gap-2">
            <span class="text-2xl font-bold font-mono text-white">
              {{ stat.value }}
            </span>
            <span
              v-if="stat.change"
              class="text-xs font-medium text-green-400"
            >
              {{ stat.change }}
            </span>
          </div>
        </div>
        <div class="p-2 bg-gray-800 rounded-lg text-green-500 flex items-center justify-center">
          <!-- Fallback a icono genérico si no encuentra el de heroicons -->
          <UIcon
            :name="stat.icon || 'i-lucide-chart-no-axes-column-increasing'"
            class="w-6 h-6"
          />
        </div>
      </div>
    </div>
  </div>
</template>
