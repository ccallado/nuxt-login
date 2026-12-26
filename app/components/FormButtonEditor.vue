<script setup lang="ts">
// Edición de un botón con acción (macro) de un formulario, en el creador de páginas.
import { navigationIconOptions } from '#shared/utils/navigation-icons'
import {
  FORM_BUTTON_ACTIONS,
  isValidMacroTarget,
  macroPlaceholders,
  type FormButton
} from '#shared/utils/form-macros'

const props = defineProps<{
  button: FormButton
  /** Campos del formulario, para insertar {campo} en el destino y avisar de los que no existen. */
  fieldIds: string[]
}>()

const emit = defineEmits<{ remove: [] }>()

const button = toRef(props, 'button')

const buttonActionOptions = Object.entries(FORM_BUTTON_ACTIONS).map(([value, label]) => ({ value, label }))

function insertPlaceholder(fieldId: string) {
  button.value.target = `${button.value.target || ''}{${fieldId}}`
}

/** Aviso bajo el botón: destino no válido o campos que el formulario no tiene. */
const warning = computed(() => {
  const { action, target } = button.value
  if (!target?.trim()) return 'Indica el destino.'
  if (!isValidMacroTarget(action, target)) {
    return action === 'open-page'
      ? 'Una página de la aplicación debe empezar por / (ej: /informe?clienteId={id_cliente}).'
      : 'Una URL externa debe empezar por http:// o https://.'
  }
  const unknown = macroPlaceholders(target).filter(field => !props.fieldIds.includes(field))
  return unknown.length ? `El formulario no tiene ${unknown.map(field => `{${field}}`).join(', ')}.` : ''
})
</script>

<template>
  <div class="space-y-2 bg-white dark:bg-gray-900 p-2 rounded-lg border border-gray-200 dark:border-gray-800">
    <div class="flex flex-wrap gap-2 items-center">
      <UInput
        v-model="button.label"
        placeholder="Texto del botón"
        size="sm"
        class="min-w-32 flex-1"
      />
      <USelectMenu
        v-model="button.icon"
        :items="navigationIconOptions"
        value-key="value"
        label-key="label"
        searchable
        placeholder="Icono"
        size="sm"
        class="w-44"
      >
        <template #leading>
          <UIcon
            v-if="button.icon"
            :name="button.icon"
          />
        </template>
      </USelectMenu>
      <USelectMenu
        v-model="button.action"
        :items="buttonActionOptions"
        value-key="value"
        label-key="label"
        size="sm"
        class="w-56"
      />
      <UButton
        icon="i-lucide-x"
        color="error"
        variant="ghost"
        size="xs"
        aria-label="Quitar el botón"
        @click="emit('remove')"
      />
    </div>
    <div class="flex flex-wrap gap-2 items-center">
      <UInput
        v-model="button.target"
        :placeholder="button.action === 'open-page' ? '/informe?clienteId={id_cliente}' : 'https://ejemplo.com/buscar?q={nombre}'"
        size="sm"
        icon="i-lucide-link"
        class="min-w-64 flex-1"
      />
      <UCheckbox
        v-if="button.action === 'open-page'"
        v-model="button.newTab"
        label="Pestaña nueva"
      />
    </div>
    <div
      v-if="fieldIds.length"
      class="flex flex-wrap gap-1 items-center"
    >
      <span class="text-xs text-gray-500">Insertar campo:</span>
      <UButton
        v-for="field in fieldIds"
        :key="field"
        :label="`{${field}}`"
        size="xs"
        color="neutral"
        variant="soft"
        @click="insertPlaceholder(field)"
      />
    </div>
    <p
      v-if="warning"
      class="text-xs text-warning"
    >
      {{ warning }}
    </p>
  </div>
</template>
