<!-- eslint-disable @typescript-eslint/no-explicit-any -->
<script setup lang="ts">
// Editor de un bloque de contenido web en el creador de páginas (portada, título, texto, imagen,
// carrusel, tarjetas, botones, separador). Modifica el bloque recibido directamente.
import { navigationIconOptions } from '#shared/utils/navigation-icons'
import { BUTTON_VARIANTS, isSafeImageUrl, isSafeLink, normalizeImageUrl } from '#shared/utils/page-blocks'

const props = defineProps<{ block: any }>()
const block = toRef(props, 'block')

const alignOptions = [
  { label: 'Izquierda', value: 'left', icon: 'i-lucide-align-left' },
  { label: 'Centro', value: 'center', icon: 'i-lucide-align-center' },
  { label: 'Derecha', value: 'right', icon: 'i-lucide-align-right' }
]
const levelOptions = [
  { label: 'Muy grande (H1)', value: 'h1' },
  { label: 'Grande (H2)', value: 'h2' },
  { label: 'Mediano (H3)', value: 'h3' }
]
const variantLabels: Record<string, string> = { solid: 'Relleno', outline: 'Borde', soft: 'Suave', ghost: 'Transparente' }
const variantOptions = BUTTON_VARIANTS.map(value => ({ label: variantLabels[value] ?? value, value }))
const cardColumnOptions = [1, 2, 3, 4].map(value => ({ label: `${value} por fila`, value }))

const linkHelp = 'Ruta interna (/clientes), ancla (#productos) o URL https://…'
const imageHelp = 'Nombre de un archivo de la carpeta public (imagen1.jpg) o URL https://…'

function linkError(value: unknown) {
  return isSafeLink(value) ? undefined : 'Enlace no válido'
}
function imageError(value: unknown) {
  return isSafeImageUrl(normalizeImageUrl(value)) ? undefined : 'Imagen no válida: usa imagen1.jpg (de la carpeta public) o https://…'
}

/** Al salir del campo deja la ruta como se guardará: "public/imagen1.jpg" → "/imagen1.jpg". */
function fixImage(target: any, key = 'imageUrl') {
  target[key] = normalizeImageUrl(target[key])
}

function ensureList(key: 'links' | 'slides' | 'items') {
  if (!Array.isArray(block.value[key])) block.value[key] = []
  return block.value[key] as any[]
}

function addLink() {
  ensureList('links').push({ label: 'Botón', link: '/', icon: '', variant: 'solid' })
}
function addSlide() {
  ensureList('slides').push({ imageUrl: '', title: '', text: '', link: '' })
}
function addCard() {
  ensureList('items').push({ icon: 'i-lucide-star', title: 'Nueva tarjeta', text: '', imageUrl: '', link: '', linkLabel: '' })
}

/** Mueve un elemento de una lista una posición arriba (-1) o abajo (+1). */
function move(list: any[], index: number, offset: number) {
  const target = index + offset
  if (target < 0 || target >= list.length) return
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item)
}
</script>

<template>
  <div class="space-y-3">
    <!-- Título y subtítulo (todos menos texto, imagen, botones y separador) -->
    <div
      v-if="['hero', 'heading', 'carousel', 'cards'].includes(block.type)"
      class="grid grid-cols-1 gap-3 sm:grid-cols-2"
    >
      <UFormField :label="block.type === 'carousel' ? 'Título (opcional)' : 'Título'">
        <UInput
          v-model="block.title"
          class="w-full"
        />
      </UFormField>
      <UFormField
        v-if="block.type !== 'carousel'"
        :label="block.type === 'hero' ? 'Subtítulo' : 'Subtítulo (opcional)'"
      >
        <UTextarea
          v-if="block.type === 'hero'"
          v-model="block.description"
          :rows="2"
          autoresize
          class="w-full"
        />
        <UInput
          v-else
          v-model="block.description"
          class="w-full"
        />
      </UFormField>
    </div>

    <!-- Tamaño y alineación -->
    <div
      v-if="['hero', 'heading', 'text', 'image', 'buttons'].includes(block.type)"
      class="flex flex-wrap gap-3"
    >
      <UFormField
        v-if="block.type === 'heading'"
        label="Tamaño"
      >
        <USelect
          v-model="block.level"
          :items="levelOptions"
          class="w-44"
        />
      </UFormField>
      <UFormField label="Alineación">
        <USelect
          v-model="block.align"
          :items="block.type === 'hero' ? alignOptions.filter(item => item.value !== 'right') : alignOptions"
          class="w-40"
        />
      </UFormField>
      <p
        v-if="block.type === 'hero'"
        class="self-end pb-2 text-xs text-gray-400"
      >
        Centro: imagen encima del título. Izquierda: imagen a la derecha.
      </p>
    </div>

    <!-- Texto -->
    <UFormField
      v-if="block.type === 'text'"
      label="Texto"
      help="Los saltos de línea se respetan. Se muestra como texto, sin HTML."
    >
      <UTextarea
        v-model="block.text"
        :rows="5"
        autoresize
        class="w-full"
      />
    </UFormField>

    <!-- Imagen (portada e imagen) -->
    <div
      v-if="block.type === 'hero' || block.type === 'image'"
      class="grid grid-cols-1 gap-3 sm:grid-cols-2"
    >
      <UFormField
        :label="block.type === 'hero' ? 'Imagen o logo (opcional)' : 'Imagen'"
        :help="imageHelp"
        :error="imageError(block.imageUrl)"
      >
        <UInput
          v-model="block.imageUrl"
          icon="i-lucide-image"
          class="w-full"
          @blur="fixImage(block)"
        />
      </UFormField>
      <UFormField
        label="Texto alternativo"
        help="Describe la imagen (accesibilidad)."
      >
        <UInput
          v-model="block.alt"
          class="w-full"
        />
      </UFormField>
      <UFormField
        v-if="block.type === 'image'"
        label="Pie de foto (opcional)"
        class="sm:col-span-2"
      >
        <UInput
          v-model="block.caption"
          class="w-full"
        />
      </UFormField>
    </div>

    <!-- Separador -->
    <UFormField
      v-if="block.type === 'divider'"
      label="Texto en el centro (opcional)"
    >
      <UInput
        v-model="block.title"
        class="w-full"
      />
    </UFormField>

    <!-- Botones (portada y botones) -->
    <div
      v-if="block.type === 'hero' || block.type === 'buttons'"
      class="space-y-2"
    >
      <div class="flex items-center justify-between">
        <span class="text-xs font-semibold text-gray-600 dark:text-gray-300">Botones</span>
        <UButton
          icon="i-lucide-plus"
          size="xs"
          variant="subtle"
          label="Añadir botón"
          @click="addLink"
        />
      </div>
      <div
        v-for="(item, index) in block.links || []"
        :key="index"
        class="flex flex-wrap items-start gap-2 rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-800 dark:bg-gray-900"
      >
        <UInput
          v-model="item.label"
          placeholder="Texto"
          size="sm"
          class="min-w-28 flex-1"
        />
        <UFormField
          :error="linkError(item.link)"
          class="min-w-40 flex-[2]"
        >
          <UInput
            v-model="item.link"
            :placeholder="linkHelp"
            size="sm"
            icon="i-lucide-link"
            class="w-full"
          />
        </UFormField>
        <USelectMenu
          v-model="item.icon"
          :items="navigationIconOptions"
          value-key="value"
          label-key="label"
          searchable
          placeholder="Icono"
          size="sm"
          class="w-36"
        >
          <template #leading>
            <UIcon
              v-if="item.icon"
              :name="item.icon"
            />
          </template>
        </USelectMenu>
        <USelect
          v-model="item.variant"
          :items="variantOptions"
          size="sm"
          class="w-32"
        />
        <UButton
          icon="i-lucide-x"
          color="error"
          variant="ghost"
          size="xs"
          aria-label="Quitar botón"
          @click="block.links.splice(index, 1)"
        />
      </div>
    </div>

    <!-- Carrusel -->
    <div
      v-if="block.type === 'carousel'"
      class="space-y-2"
    >
      <div class="flex items-center justify-between gap-2">
        <UCheckbox
          v-model="block.autoplay"
          label="Pasar solo cada 5 segundos"
        />
        <UButton
          icon="i-lucide-plus"
          size="xs"
          variant="subtle"
          label="Añadir diapositiva"
          @click="addSlide"
        />
      </div>
      <div
        v-for="(slide, index) in block.slides || []"
        :key="index"
        class="grid grid-cols-1 gap-2 rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-800 dark:bg-gray-900 sm:grid-cols-2"
      >
        <div class="flex items-center justify-between sm:col-span-2">
          <span class="text-xs font-semibold text-gray-500">Diapositiva {{ Number(index) + 1 }}</span>
          <div class="flex gap-1">
            <UButton
              icon="i-lucide-arrow-up"
              variant="ghost"
              size="xs"
              aria-label="Subir"
              :disabled="index === 0"
              @click="move(block.slides, Number(index), -1)"
            />
            <UButton
              icon="i-lucide-arrow-down"
              variant="ghost"
              size="xs"
              aria-label="Bajar"
              :disabled="index === block.slides.length - 1"
              @click="move(block.slides, Number(index), 1)"
            />
            <UButton
              icon="i-lucide-x"
              color="error"
              variant="ghost"
              size="xs"
              aria-label="Quitar diapositiva"
              @click="block.slides.splice(index, 1)"
            />
          </div>
        </div>
        <UFormField
          :error="imageError(slide.imageUrl)"
          class="sm:col-span-2"
        >
          <UInput
            v-model="slide.imageUrl"
            :placeholder="imageHelp"
            icon="i-lucide-image"
            size="sm"
            class="w-full"
            @blur="fixImage(slide)"
          />
        </UFormField>
        <UInput
          v-model="slide.title"
          placeholder="Título sobre la imagen (opcional)"
          size="sm"
        />
        <UFormField :error="linkError(slide.link)">
          <UInput
            v-model="slide.link"
            placeholder="Enlace al pulsar (opcional)"
            icon="i-lucide-link"
            size="sm"
            class="w-full"
          />
        </UFormField>
        <UInput
          v-model="slide.text"
          placeholder="Texto sobre la imagen (opcional)"
          size="sm"
          class="sm:col-span-2"
        />
      </div>
    </div>

    <!-- Tarjetas -->
    <div
      v-if="block.type === 'cards'"
      class="space-y-2"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <USelect
          v-model="block.cardColumns"
          :items="cardColumnOptions"
          size="sm"
          class="w-36"
        />
        <UButton
          icon="i-lucide-plus"
          size="xs"
          variant="subtle"
          label="Añadir tarjeta"
          @click="addCard"
        />
      </div>
      <div
        v-for="(card, index) in block.items || []"
        :key="index"
        class="grid grid-cols-1 gap-2 rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-800 dark:bg-gray-900 sm:grid-cols-2"
      >
        <div class="flex items-center justify-between sm:col-span-2">
          <span class="text-xs font-semibold text-gray-500">Tarjeta {{ Number(index) + 1 }}</span>
          <div class="flex gap-1">
            <UButton
              icon="i-lucide-arrow-up"
              variant="ghost"
              size="xs"
              aria-label="Subir"
              :disabled="index === 0"
              @click="move(block.items, Number(index), -1)"
            />
            <UButton
              icon="i-lucide-arrow-down"
              variant="ghost"
              size="xs"
              aria-label="Bajar"
              :disabled="index === block.items.length - 1"
              @click="move(block.items, Number(index), 1)"
            />
            <UButton
              icon="i-lucide-x"
              color="error"
              variant="ghost"
              size="xs"
              aria-label="Quitar tarjeta"
              @click="block.items.splice(index, 1)"
            />
          </div>
        </div>
        <UInput
          v-model="card.title"
          placeholder="Título"
          size="sm"
        />
        <USelectMenu
          v-model="card.icon"
          :items="navigationIconOptions"
          value-key="value"
          label-key="label"
          searchable
          placeholder="Icono (si no hay imagen)"
          size="sm"
        >
          <template #leading>
            <UIcon
              v-if="card.icon"
              :name="card.icon"
            />
          </template>
        </USelectMenu>
        <UTextarea
          v-model="card.text"
          placeholder="Texto"
          :rows="2"
          autoresize
          size="sm"
          class="sm:col-span-2"
        />
        <UFormField
          :error="imageError(card.imageUrl)"
          class="sm:col-span-2"
        >
          <UInput
            v-model="card.imageUrl"
            placeholder="Imagen superior (opcional)"
            icon="i-lucide-image"
            size="sm"
            class="w-full"
            @blur="fixImage(card)"
          />
        </UFormField>
        <UFormField :error="linkError(card.link)">
          <UInput
            v-model="card.link"
            placeholder="Enlace (opcional)"
            icon="i-lucide-link"
            size="sm"
            class="w-full"
          />
        </UFormField>
        <UInput
          v-model="card.linkLabel"
          placeholder="Texto del enlace (Ver más)"
          size="sm"
        />
      </div>
    </div>
  </div>
</template>
