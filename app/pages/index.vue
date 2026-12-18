<script setup lang="ts">
definePageMeta({
  layout: 'dashboard-layout'
})

const productos = [
  {
    nombre: 'Plan Ahorro Futuro',
    icono: 'i-lucide-piggy-bank',
    color: 'blue',
    descripcion: 'Cuenta de ahorro a plazo fijo con interés garantizado y capital protegido. Ideal para metas a corto y medio plazo.',
    rentabilidad: '3,5 % TAE',
    plazo: '12 a 60 meses',
    aporteMinimo: '1.000 €',
    detalles: [
      'Interés anual garantizado',
      'Sin comisiones de mantenimiento',
      'Disponibilidad total al vencimiento',
      'Cobertura del FGD hasta 100.000 €'
    ]
  },
  {
    nombre: 'Fondo Inversión Global',
    icono: 'i-lucide-globe',
    color: 'green',
    descripcion: 'Fondo de inversión diversificado que combina renta variable y renta fija internacional. Gestión activa profesional.',
    rentabilidad: '6,8 % TIR (promedio 5 años)',
    plazo: 'Sin plazo mínimo',
    aporteMinimo: '5.000 €',
    detalles: [
      'Diversificación global por activos y geografías',
      'Gestión activa por expertos',
      'Posible rescate parcial en cualquier momento',
      'Fiscalidad preferente en traspasos entre fondos'
    ]
  },
  {
    nombre: 'Seguro Retiro Plus',
    icono: 'i-lucide-shield-check',
    color: 'purple',
    descripcion: 'Plan de pensiones individual con cobertura de vida e invalidez. Diseñado para complementar tu jubilación pública.',
    rentabilidad: '4,2 % estimado',
    plazo: 'Hasta la edad de jubilación',
    aporteMinimo: '100 €/mes',
    detalles: [
      'Aportaciones deducibles en el IRPF',
      'Cobertura de vida e invalidez incluida',
      'Opción de renta vitalicia o capital al cobro',
      'Cambios de perfil de riesgo sin coste'
    ]
  }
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
            <span class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 text-xs font-semibold uppercase tracking-wider mb-6">
              <i
                data-lucide="circle-check"
                class="w-3 h-3"
              />
              Asesoramiento Financiero Certificado
            </span>
            <h1 class="text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight mb-6 text-slate-900 dark:text-white">
              Tu futuro financiero,<br>
              <span class="text-green-600">en buenas manos.</span>
            </h1>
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
              Tres soluciones diseñadas para diferentes etapas y objetivos financieros.
            </p>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div
              v-for="(producto, index) in productos"
              :key="index"
              class="group relative"
            >
              <UCard
                class="overflow-hidden transition-all duration-300 hover:border-green-600/50 group-hover:border-green-600/50"
                :ui="{ root: 'border-slate-200 dark:border-slate-700' }"
              >
                <template #header>
                  <div class="flex items-center justify-between p-6">
                    <div
                      class="w-12 h-12 rounded-xl flex items-center justify-center"
                      :class="producto.color === 'blue' ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400' : producto.color === 'green' ? 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400' : 'bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400'"
                    >
                      <i
                        :data-lucide="producto.icono"
                        class="w-6 h-6"
                      />
                    </div>
                    <span
                      class="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                    >
                      {{ producto.rentabilidad }}
                    </span>
                  </div>
                </template>

                <div class="p-6">
                  <h3 class="text-xl font-bold text-slate-900 dark:text-white mb-3">
                    {{ producto.nombre }}
                  </h3>
                  <p class="text-slate-600 dark:text-slate-400 text-sm leading-relaxed mb-6">
                    {{ producto.descripcion }}
                  </p>

                  <div class="space-y-3 mb-6">
                    <div
                      v-for="(detalle, dIndex) in producto.detalles"
                      :key="dIndex"
                      class="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-400"
                    >
                      <i
                        data-lucide="chevron-right"
                        class="w-4 h-4 mt-0.5 shrink-0 text-green-600"
                      />
                      <span>{{ detalle }}</span>
                    </div>
                  </div>

                  <div class="border-t border-slate-100 dark:border-slate-800 pt-6">
                    <div class="flex items-baseline gap-1 mb-1">
                      <span class="text-sm font-semibold text-slate-500 dark:text-slate-400">Aporte mínimo</span>
                      <span class="text-base font-bold text-slate-900 dark:text-white">{{ producto.aporteMinimo }}</span>
                    </div>
                    <div class="flex items-baseline gap-1">
                      <span class="text-sm font-semibold text-slate-500 dark:text-slate-400">Plazo</span>
                      <span class="text-sm text-slate-900 dark:text-slate-100">{{ producto.plazo }}</span>
                    </div>
                  </div>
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
