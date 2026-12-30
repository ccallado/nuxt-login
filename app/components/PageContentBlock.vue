<script setup lang="ts">
// Pinta un bloque de contenido web de una página creada con el creador de páginas
// (portada, título, texto, imagen, carrusel, tarjetas, botones, separador).
// Los textos se muestran siempre como texto (nunca como HTML) y los enlaces se comprueban otra vez aquí.
import { isExternalLink, isSafeImageUrl, isSafeLink, normalizeImageUrl } from '#shared/utils/page-blocks'

interface LinkButton { label?: string, link?: string, icon?: string, variant?: 'solid' | 'outline' | 'soft' | 'ghost' }
interface Slide { imageUrl?: string, title?: string, text?: string, link?: string }
interface CardItem { icon?: string, title?: string, text?: string, imageUrl?: string, link?: string, linkLabel?: string }

interface ContentBlock {
  id: string
  type: string
  title?: string
  description?: string
  level?: 'h1' | 'h2' | 'h3'
  align?: 'left' | 'center' | 'right'
  text?: string
  imageUrl?: string
  alt?: string
  caption?: string
  autoplay?: boolean
  slides?: Slide[]
  items?: CardItem[]
  cardColumns?: number
  links?: LinkButton[]
}

const props = defineProps<{ block: ContentBlock }>()

// Diapositiva con enlace: se pinta como NuxtLink (en la plantilla no se puede llamar a resolveComponent).
const NuxtLink = resolveComponent('NuxtLink')

const alignText = computed(() => ({
  left: 'text-left',
  center: 'text-center',
  right: 'text-right'
})[props.block.align || 'left'])

const alignFlex = computed(() => ({
  left: 'justify-start',
  center: 'justify-center',
  right: 'justify-end'
})[props.block.align || 'left'])

const headingClass = computed(() => ({
  h1: 'text-4xl sm:text-5xl font-bold tracking-tight',
  h2: 'text-2xl sm:text-3xl font-bold tracking-tight',
  h3: 'text-xl font-semibold'
})[props.block.level || 'h2'])

// Clases completas (Tailwind solo genera las que aparecen escritas tal cual).
const cardGridClass = computed(() => ({
  1: 'grid-cols-1',
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
} as Record<number, string>)[props.block.cardColumns || 3])

const links = computed(() => (props.block.links || []).filter(item => item.label && isSafeLink(item.link)))
const slides = computed(() => (props.block.slides || []).filter(slide => isSafeImageUrl(normalizeImageUrl(slide.imageUrl))))

/** Props de UButton/ULink para un enlace: externo en pestaña nueva, interno con el router. */
function linkProps(link?: string) {
  const to = String(link || '').trim()
  if (!to || !isSafeLink(to)) return {}
  return isExternalLink(to) ? { to, target: '_blank', rel: 'noopener noreferrer' } : { to }
}

function safeImage(url?: string) {
  const value = normalizeImageUrl(url)
  return value && isSafeImageUrl(value) ? value : ''
}
</script>

<template>
  <!-- PORTADA (hero) -->
  <section
    v-if="block.type === 'hero'"
    class="py-10 sm:py-16"
  >
    <div
      class="flex flex-col items-center gap-8"
      :class="block.align === 'center' ? 'text-center' : 'md:flex-row md:items-center md:justify-between text-left'"
    >
      <img
        v-if="safeImage(block.imageUrl) && block.align === 'center'"
        :src="safeImage(block.imageUrl)"
        :alt="block.alt || ''"
        class="max-h-40 w-auto"
      >
      <div class="space-y-5 max-w-3xl">
        <h1 class="text-4xl sm:text-6xl font-bold tracking-tight text-gray-900 dark:text-white">
          {{ block.title }}
        </h1>
        <p
          v-if="block.description"
          class="text-lg sm:text-xl text-gray-600 dark:text-gray-400 whitespace-pre-line"
        >
          {{ block.description }}
        </p>
        <div
          v-if="links.length"
          class="flex flex-wrap gap-3"
          :class="block.align === 'center' ? 'justify-center' : 'justify-start'"
        >
          <UButton
            v-for="(item, index) in links"
            :key="index"
            :label="item.label"
            :icon="item.icon || undefined"
            :variant="item.variant || 'solid'"
            size="xl"
            trailing
            v-bind="linkProps(item.link)"
          />
        </div>
      </div>
      <img
        v-if="safeImage(block.imageUrl) && block.align !== 'center'"
        :src="safeImage(block.imageUrl)"
        :alt="block.alt || ''"
        class="max-h-80 w-full md:w-auto md:max-w-md object-contain"
      >
    </div>
  </section>

  <!-- TÍTULO -->
  <div
    v-else-if="block.type === 'heading'"
    :class="alignText"
    class="space-y-1"
  >
    <component
      :is="block.level || 'h2'"
      :class="headingClass"
      class="text-gray-900 dark:text-white"
    >
      {{ block.title }}
    </component>
    <p
      v-if="block.description"
      class="text-gray-500 dark:text-gray-400"
    >
      {{ block.description }}
    </p>
  </div>

  <!-- TEXTO -->
  <p
    v-else-if="block.type === 'text'"
    :class="alignText"
    class="text-base leading-relaxed text-gray-700 dark:text-gray-300 whitespace-pre-line"
  >
    {{ block.text }}
  </p>

  <!-- IMAGEN -->
  <figure
    v-else-if="block.type === 'image'"
    class="flex flex-col gap-2"
    :class="{ 'items-start': block.align === 'left', 'items-center': !block.align || block.align === 'center', 'items-end': block.align === 'right' }"
  >
    <img
      v-if="safeImage(block.imageUrl)"
      :src="safeImage(block.imageUrl)"
      :alt="block.alt || ''"
      class="max-w-full h-auto rounded-xl"
    >
    <div
      v-else
      class="flex h-40 w-full items-center justify-center rounded-xl border border-dashed border-gray-300 text-sm text-gray-400 dark:border-gray-700"
    >
      <UIcon
        name="i-lucide-image"
        class="mr-2 size-5"
      />
      Imagen sin configurar
    </div>
    <figcaption
      v-if="block.caption"
      class="text-sm text-gray-500 dark:text-gray-400"
    >
      {{ block.caption }}
    </figcaption>
  </figure>

  <!-- CARRUSEL -->
  <div
    v-else-if="block.type === 'carousel'"
    class="space-y-3"
  >
    <h2
      v-if="block.title"
      class="text-2xl font-bold text-gray-900 dark:text-white"
    >
      {{ block.title }}
    </h2>
    <UCarousel
      v-slot="{ item }"
      :items="slides"
      :autoplay="block.autoplay ? { delay: 5000 } : false"
      loop
      arrows
      dots
      class="w-full"
      :ui="{ item: 'basis-full', prev: 'start-4 sm:start-4', next: 'end-4 sm:end-4' }"
    >
      <component
        :is="item.link && linkProps(item.link).to ? NuxtLink : 'div'"
        v-bind="linkProps(item.link)"
        class="relative block overflow-hidden rounded-xl bg-gray-100 dark:bg-gray-800"
      >
        <img
          v-if="safeImage(item.imageUrl)"
          :src="safeImage(item.imageUrl)"
          :alt="item.title || ''"
          class="h-64 sm:h-96 w-full object-cover"
        >
        <div
          v-else
          class="h-64 sm:h-96 w-full"
        />
        <div
          v-if="item.title || item.text"
          class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-6 text-white"
        >
          <p
            v-if="item.title"
            class="text-xl font-semibold"
          >
            {{ item.title }}
          </p>
          <p
            v-if="item.text"
            class="text-sm opacity-90 whitespace-pre-line"
          >
            {{ item.text }}
          </p>
        </div>
      </component>
    </UCarousel>
  </div>

  <!-- TARJETAS -->
  <div
    v-else-if="block.type === 'cards'"
    class="space-y-6"
  >
    <div
      v-if="block.title || block.description"
      class="text-center space-y-2"
    >
      <h2
        v-if="block.title"
        class="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white"
      >
        {{ block.title }}
      </h2>
      <p
        v-if="block.description"
        class="text-gray-500 dark:text-gray-400"
      >
        {{ block.description }}
      </p>
    </div>
    <div
      class="grid gap-6"
      :class="cardGridClass"
    >
      <UCard
        v-for="(card, index) in block.items || []"
        :key="index"
        class="flex flex-col overflow-hidden"
        :ui="{ header: 'p-0 sm:p-0', body: 'flex-1 space-y-3' }"
      >
        <template
          v-if="safeImage(card.imageUrl)"
          #header
        >
          <img
            :src="safeImage(card.imageUrl)"
            :alt="card.title || ''"
            class="h-44 w-full object-cover"
          >
        </template>
        <div
          v-if="card.icon && !safeImage(card.imageUrl)"
          class="flex size-11 items-center justify-center rounded-xl bg-primary-100 text-primary-600 dark:bg-primary-900/30 dark:text-primary-400"
        >
          <UIcon
            :name="card.icon"
            class="size-6"
          />
        </div>
        <h3
          v-if="card.title"
          class="text-lg font-semibold text-gray-900 dark:text-white"
        >
          {{ card.title }}
        </h3>
        <p
          v-if="card.text"
          class="text-sm text-gray-600 dark:text-gray-400 whitespace-pre-line"
        >
          {{ card.text }}
        </p>
        <template
          v-if="card.link && linkProps(card.link).to"
          #footer
        >
          <UButton
            :label="card.linkLabel || 'Ver más'"
            variant="link"
            trailing-icon="i-lucide-arrow-right"
            class="px-0"
            v-bind="linkProps(card.link)"
          />
        </template>
      </UCard>
    </div>
  </div>

  <!-- BOTONES -->
  <div
    v-else-if="block.type === 'buttons'"
    class="flex flex-wrap gap-3"
    :class="alignFlex"
  >
    <UButton
      v-for="(item, index) in links"
      :key="index"
      :label="item.label"
      :icon="item.icon || undefined"
      :variant="item.variant || 'solid'"
      v-bind="linkProps(item.link)"
    />
  </div>

  <!-- SEPARADOR -->
  <USeparator
    v-else-if="block.type === 'divider'"
    :label="block.title || undefined"
    class="my-2"
  />
</template>
