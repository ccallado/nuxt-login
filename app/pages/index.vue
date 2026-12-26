<script setup lang="ts">
definePageMeta({
  layout: 'dashboard-layout'
})

const productos = [
  { nombre: 'Hypocampos', compania: 'Ilyas Butchers', icono: 'i-lucide-fish' },
  { nombre: 'Renta 12', compania: 'Inversus Capital', icono: 'i-lucide-piggy-bank' },
  { nombre: 'Marketing', compania: 'Make & Mark', icono: 'i-lucide-megaphone' },
  { nombre: 'Mintech', compania: 'Mintech', icono: 'i-lucide-cpu' }
]
</script>

<template>
  <div class="contents">
    <UDashboardNavbar>
      <template #left>
        <UDashboardSidebarCollapse />
        <AppBreadcrumb />
      </template>
      <template #right />
    </UDashboardNavbar>
    <div class="flex flex-col gap-4 sm:gap-6 lg:gap-12 w-full overflow-y-auto h-full">
      <div class="px-4 sm:px-6 lg:px-8">
        <section class="py-20 lg:py-32 bg-white dark:bg-slate-900">
          <div class="text-center">
            <div class="flex flex-col md:flex-row items-center justify-center gap-6 lg:gap-10 mb-6">
              <img
                src="/alae-horizonte.png"
                alt="Alae Horizonte"
                class="h-28 sm:h-36 lg:h-44 w-auto shrink-0 dark:bg-white dark:rounded-xl dark:p-2"
              >
              <h1 class="text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-slate-900 dark:text-white">
                Tu futuro financiero,<br>
                <span class="text-green-600">en buenas manos.</span>
              </h1>
            </div>
            <p class="text-lg sm:text-xl text-slate-600 dark:text-slate-400 mb-10 leading-relaxed">
              Te ayudo a tomar el control de tus ahorros e inversiones con un plan personalizado, transparente y adaptado a tus objetivos de vida.
            </p>
            <div class="flex flex-col sm:flex-row gap-4 justify-center">
              <UButton
                to="#productos"
                size="xl"
                label="Ver productos"
                icon="i-lucide-arrow-right"
                trailing-icon
              />
              <UButton
                variant="outline"
                size="xl"
                label="Agendar cita"
                icon="i-lucide-calendar"
                trailing-icon
              />
            </div>
          </div>
        </section>
      </div>
      <section class="py-12 px-4 sm:px-6 lg:px-8 border-y border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
        <div>
          <div class="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            <div>
              <div class="text-3xl font-bold text-slate-900 dark:text-white">
                15+
              </div>
              <div class="text-sm text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                años de experiencia
              </div>
            </div>
            <div>
              <div class="text-3xl font-bold text-slate-900 dark:text-white">
                500+
              </div>
              <div class="text-sm text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                clientes satisfechos
              </div>
            </div>
            <div>
              <div class="text-3xl font-bold text-slate-900 dark:text-white">
                50M €
              </div>
              <div class="text-sm text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                bajo gestión
              </div>
            </div>
            <div>
              <div class="text-3xl font-bold text-slate-900 dark:text-white">
                100 %
              </div>
              <div class="text-sm text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                asesoría independiente
              </div>
            </div>
          </div>
        </div>
      </section>
      <section
        id="productos"
        class="py-24 px-4 sm:px-6 lg:px-8"
      >
        <div>
          <div class="text-center mb-16">
            <h2 class="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white mb-4">
              Nuestros productos destacados
            </h2>
            <p class="text-lg text-slate-600 dark:text-slate-400">
              Soluciones para diferentes etapas y objetivos financieros.
            </p>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div
              v-for="(producto, index) in productos"
              :key="index"
              class="group relative"
            >
              <UCard
                class="overflow-hidden transition-all duration-300 hover:border-green-600/50 group-hover:border-green-600/50"
                :ui="{ root: 'border-slate-200 dark:border-slate-700' }"
              >
                <div class="p-6">
                  <div class="w-12 h-12 rounded-xl flex items-center justify-center mb-4 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400">
                    <UIcon
                      :name="producto.icono"
                      class="w-6 h-6"
                    />
                  </div>
                  <h3 class="text-xl font-bold text-slate-900 dark:text-white mb-1">
                    {{ producto.nombre }}
                  </h3>
                  <p class="text-sm text-slate-600 dark:text-slate-400">
                    {{ producto.compania }}
                  </p>
                </div>

                <template #footer>
                  <div class="p-6 border-t border-slate-100 dark:border-slate-800">
                    <UButton
                      full-width
                      size="sm"
                      color="primary"
                      label="Contratar producto"
                      icon="i-lucide-arrow-right"
                      trailing-icon
                    />
                  </div>
                </template>
              </UCard>
            </div>
          </div>
        </div>
      </section>
      <section class="py-24 px-4 sm:px-6 lg:px-8">
        <div>
          <UCard
            :ui="{ root: 'bg-green-900 text-white rounded-2xl p-8 md:p-12' }"
          >
            <div class="grid md:grid-cols-2 gap-8 items-center">
              <div>
                <h2 class="text-2xl sm:text-3xl font-bold mb-4">
                  ¿Listo para invertir en tu futuro?
                </h2>
                <p class="text-green-100 text-lg leading-relaxed">
                  Reserva una consulta gratuita de 30 minutos y revisaremos juntos tu situación financiera.
                </p>
              </div>
              <div class="flex justify-end">
                <UButton
                  size="xl"
                  variant="outline"
                  color="neutral"
                  label="Agendar consulta gratuita"
                  icon="i-lucide-mail"
                  leading-icon
                />
              </div>
            </div>
          </UCard>
        </div>
      </section>
      <footer class="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 mt-auto">
        <div class="px-4 sm:px-6 lg:px-8 py-8">
          <div class="flex flex-col md:flex-row justify-between items-center gap-4 text-sm text-slate-500 dark:text-slate-400">
            <div class="flex items-center gap-2">
              <div class="w-6 h-6 rounded bg-green-600 flex items-center justify-center text-white text-xs font-bold">
                AF
              </div>
              <span class="font-semibold text-slate-900 dark:text-white">AsesorFin Pro</span>
            </div>
            <p>© 2026 Asesoría Financiera Profesional. Todos los derechos reservados.</p>
            <div class="flex gap-4">
              <a
                href="#"
                class="hover:text-slate-900 dark:hover:text-white transition-colors"
              >Política de privacidad</a>
              <a
                href="#"
                class="hover:text-slate-900 dark:hover:text-white transition-colors"
              >Aviso legal</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  </div>
</template>
