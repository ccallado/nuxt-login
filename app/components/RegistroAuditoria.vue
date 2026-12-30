<script setup lang="ts">
// Datos de auditoría del registro cargado en un formulario: quién lo creó y cuándo, quién lo modificó por
// última vez y cuándo. Los rellena la base de datos (triggers de auditoría), así que aquí son de solo lectura.
const props = defineProps<{
  /** Estado del formulario: el registro cargado, con sus columnas creado_por, fecha_creacion… */
  valores: Record<string, unknown>
  /** Lista { id, email } de /api/db/users-list para mostrar el usuario en lugar de su número. */
  usuarios: Array<{ id: number, email: string }>
}>()

function usuario(id: unknown, siVacio: string) {
  if (id === null || id === undefined || id === '') return siVacio
  return props.usuarios.find(item => String(item.id) === String(id))?.email ?? `Usuario ${id}`
}

function fecha(value: unknown) {
  if (!value) return ''
  const date = new Date(value as string)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'medium' })
}

const auditada = computed(() => 'fecha_creacion' in props.valores || 'creado_por' in props.valores)
const modificado = computed(() => Boolean(props.valores.fecha_modificacion))

const campos = computed(() => [
  { id: 'creado_por', label: 'Creado por', valor: usuario(props.valores.creado_por, 'sistema') },
  { id: 'fecha_creacion', label: 'Fecha de creación', valor: fecha(props.valores.fecha_creacion) || '—' },
  { id: 'modificado_por', label: 'Modificado por', valor: modificado.value ? usuario(props.valores.modificado_por, 'sistema') : 'Sin modificaciones' },
  { id: 'fecha_modificacion', label: 'Fecha de modificación', valor: fecha(props.valores.fecha_modificacion) || '—' },
  // Registro marcado para borrar (borrado lógico): quién y cuándo.
  ...(props.valores.fecha_borrado
    ? [
        { id: 'borrado_por', label: 'Marcado para borrar por', valor: usuario(props.valores.borrado_por, 'sistema') },
        { id: 'fecha_borrado', label: 'Fecha de la marca', valor: fecha(props.valores.fecha_borrado) }
      ]
    : [])
])
</script>

<template>
  <div
    v-if="auditada"
    class="mt-6 border-t border-default pt-4"
  >
    <p class="mb-3 flex items-center gap-1.5 text-xs font-medium text-muted">
      <UIcon
        name="i-lucide-shield-check"
        class="size-4"
      />
      Auditoría (la rellena el sistema, no se puede modificar)
    </p>
    <div class="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2 lg:grid-cols-4">
      <UFormField
        v-for="campo in campos"
        :key="campo.id"
        :label="campo.label"
        class="flex w-full flex-col gap-1.5"
      >
        <UInput
          :model-value="campo.valor"
          class="w-full"
          readonly
          disabled
          :ui="{ base: 'cursor-default' }"
        />
      </UFormField>
    </div>
  </div>
</template>
