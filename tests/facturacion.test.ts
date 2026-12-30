// Cálculo de comisiones (server/utils/facturacion.ts) con los casos de la hoja facturacion_alae.xlsx.
import { describe, expect, it } from 'vitest'
import {
  addMonths, calcularComisiones, mesCiclo2120, semanaCobro,
  type ContratoFact, type DatosFacturacion, type MovimientoFact, type ReglaFact
} from '../server/utils/facturacion'

const opciones = { horizonte: '2027-03-31', porcentajePrescriptor: 0.25, horaRegistroDefecto: '09:00' }

const regla = (r: Partial<ReglaFact> & Pick<ReglaFact, 'id' | 'idProducto' | 'concepto' | 'periodicidad' | 'base' | 'porcentaje'>): ReglaFact => ({
  retencionPct: 0, renovacionDesde: null, renovacionHasta: null, cicloFacturacion: 'mes', cobroProduccion: 'mes',
  vigenteDesde: '2000-01-01', vigenteHasta: null, notas: null, ...r
})

// Productos: 1 Hypocampos, 2 Renta 12 (Inversus), 3 Marketing, 4 Mintech, 6 Safe Company (no comisiona).
const reglas: ReglaFact[] = [
  regla({ id: 1, idProducto: 3, concepto: 'produccion', periodicidad: 'inicio', base: 'importe', porcentaje: 0.04, retencionPct: 0.15, vigenteHasta: '2026-08-31' }),
  regla({ id: 2, idProducto: 3, concepto: 'produccion', periodicidad: 'inicio', base: 'importe', porcentaje: 0.04, retencionPct: 0.15, vigenteDesde: '2026-09-01', cobroProduccion: 'semanal' }),
  regla({ id: 3, idProducto: 3, concepto: 'cartera', periodicidad: 'semestral', base: 'capital_total', porcentaje: 0.04, retencionPct: 0.15, cicloFacturacion: '21_20', vigenteHasta: '2026-08-31' }),
  regla({ id: 4, idProducto: 3, concepto: 'cartera', periodicidad: 'semestral', base: 'aportado', porcentaje: 0.04, retencionPct: 0.15, cicloFacturacion: '21_20', vigenteDesde: '2026-09-01' }),
  regla({ id: 5, idProducto: 1, concepto: 'produccion', periodicidad: 'inicio', base: 'importe', porcentaje: 0.048, retencionPct: 0.15 }),
  regla({ id: 6, idProducto: 1, concepto: 'cartera', periodicidad: 'semestral', base: 'capital_devengado', porcentaje: 0.048, retencionPct: 0.15 }),
  regla({ id: 7, idProducto: 4, concepto: 'produccion', periodicidad: 'inicio', base: 'importe', porcentaje: 0.04 }),
  regla({ id: 8, idProducto: 4, concepto: 'cartera', periodicidad: 'anual', base: 'capital_total', porcentaje: 0.04 }),
  regla({ id: 9, idProducto: 2, concepto: 'produccion', periodicidad: 'inicio', base: 'importe', porcentaje: 0.10, vigenteHasta: '2026-05-31' }),
  regla({ id: 10, idProducto: 2, concepto: 'produccion', periodicidad: 'inicio', base: 'importe', porcentaje: 0.065, vigenteDesde: '2026-06-01' }),
  regla({ id: 11, idProducto: 2, concepto: 'cartera', periodicidad: 'renovacion', base: 'importe', porcentaje: 0.03, vigenteHasta: '2026-05-31' }),
  regla({ id: 12, idProducto: 2, concepto: 'cartera', periodicidad: 'renovacion', base: 'importe', porcentaje: 0.03, renovacionDesde: 1, renovacionHasta: 1, vigenteDesde: '2026-06-01' }),
  regla({ id: 13, idProducto: 2, concepto: 'cartera', periodicidad: 'renovacion', base: 'importe', porcentaje: 0.04, renovacionDesde: 2, renovacionHasta: 2, vigenteDesde: '2026-06-01' }),
  regla({ id: 15, idProducto: 2, concepto: 'cartera', periodicidad: 'renovacion', base: 'importe', porcentaje: 0.06, renovacionDesde: 4, vigenteDesde: '2026-06-01' })
]

const productos = [
  { id: 1, idCompanhia: 4, companhiaComisiona: true },
  { id: 2, idCompanhia: 1, companhiaComisiona: true },
  { id: 3, idCompanhia: 2, companhiaComisiona: true },
  { id: 4, idCompanhia: 3, companhiaComisiona: true },
  { id: 6, idCompanhia: 5, companhiaComisiona: false }
]

const contrato = (c: Partial<ContratoFact> & Pick<ContratoFact, 'idContrato' | 'idProducto' | 'fechaInicio' | 'capitalInicial'>): ContratoFact => ({
  idCliente: 'C1', conTermino: false, esAutocontrato: false, fechaBaja: null, tasaInteres: null, periodoInteres: null, numeroRenovacion: 0, ...c
})

const mov = (m: Partial<MovimientoFact> & Pick<MovimientoFact, 'idMov' | 'idContrato' | 'fechaMov' | 'tipoMovimiento'>): MovimientoFact => ({
  importeNuevo: 0, importeReinvertido: 0, idContratoOrigen: null, baseProduccion: null, baseCartera: null,
  fechaRegistro: null, interesBruto: 0, importeRescateBruto: 0, ...m
})

const calcular = (datos: Partial<DatosFacturacion>, horizonte = opciones.horizonte) => calcularComisiones({
  contratos: [], movimientos: [], productos, reglas, prescriptorDeCliente: new Map(), ...datos
}, { ...opciones, horizonte })

describe('fechas', () => {
  it('suma meses sin pasarse del último día del mes', () => {
    expect(addMonths('2025-08-31', 6)).toBe('2026-02-28')
    expect(addMonths('2025-01-15', 12)).toBe('2026-01-15')
  })

  it('ciclo del 21 al 20: del 21/08 al 20/09 se factura en septiembre', () => {
    expect(mesCiclo2120('2026-08-21')).toBe('2026-09')
    expect(mesCiclo2120('2026-09-20')).toBe('2026-09')
    expect(mesCiclo2120('2026-12-25')).toBe('2027-01')
  })

  it('corte semanal: hasta el jueves a las 12:00 cuenta esa semana y se cobra el lunes siguiente', () => {
    // 2026-09-10 es jueves.
    expect(semanaCobro('2026-09-10T11:59')).toEqual({ semanaProduccion: '2026-09-07', semanaCobro: '2026-09-14' })
    expect(semanaCobro('2026-09-10T12:01')).toEqual({ semanaProduccion: '2026-09-14', semanaCobro: '2026-09-21' })
    expect(semanaCobro('2026-09-13T10:00')).toEqual({ semanaProduccion: '2026-09-14', semanaCobro: '2026-09-21' })
  })
})

describe('calcularComisiones', () => {
  it('Marketing: 25.000 € en enero de 2025 → 1.000 € brutos, 150 € de retención, y cartera semestral', () => {
    const lineas = calcular({ contratos: [contrato({ idContrato: 'M1', idProducto: 3, fechaInicio: '2025-01-10', capitalInicial: 25000 })] }, '2025-12-31')
    expect(lineas[0]).toMatchObject({ concepto: 'Nueva producción', mesFacturacion: '2025-01', base: 25000, bruto: 1000, retencion: 150, neto: 850, idCompanhia: 2 })
    expect(lineas[1]).toMatchObject({ concepto: 'Cartera semestral', fechaDevengo: '2025-07-10', mesFacturacion: '2025-07', bruto: 1000 })
    expect(lineas).toHaveLength(2)
  })

  it('Marketing: desde septiembre de 2026 la cartera es sobre lo aportado y la producción se cobra por semanas', () => {
    const lineas = calcular({
      contratos: [contrato({ idContrato: 'M2', idProducto: 3, fechaInicio: '2026-03-25', capitalInicial: 0 })],
      movimientos: [
        mov({ idMov: 'a', idContrato: 'M2', fechaMov: '2026-03-25', tipoMovimiento: 'contrato', importeNuevo: 10000 }),
        mov({ idMov: 'b', idContrato: 'M2', fechaMov: '2026-06-30', tipoMovimiento: 'capitalizacion', interesBruto: 500 }),
        mov({ idMov: 'c', idContrato: 'M2', fechaMov: '2026-09-10', tipoMovimiento: 'ampliacion', importeNuevo: 5000, fechaRegistro: '2026-09-10T15:00' })
      ]
    }, '2026-09-30')
    const ampliacion = lineas.find(linea => linea.idMovimiento === 'c')
    expect(ampliacion).toMatchObject({ semanaProduccion: '2026-09-14', semanaCobro: '2026-09-21', mesFacturacion: '2026-09', bruto: 200, esAportacionExtra: true })
    // 25/09/2026: cartera sobre 15.000 aportados (no sobre los 15.500 con intereses), ciclo 21_20 → octubre.
    const cartera = lineas.find(linea => linea.concepto === 'Cartera semestral')
    expect(cartera).toMatchObject({ fechaDevengo: '2026-09-25', base: 15000, bruto: 600, mesFacturacion: '2026-10' })
  })

  it('Marketing: un rescate sale primero de los intereses y no baja lo aportado si no lo supera', () => {
    const lineas = calcular({
      contratos: [contrato({ idContrato: 'M4', idProducto: 3, fechaInicio: '2026-03-25', capitalInicial: 10000 })],
      movimientos: [
        mov({ idMov: 'k', idContrato: 'M4', fechaMov: '2026-06-30', tipoMovimiento: 'capitalizacion', interesBruto: 800 }),
        mov({ idMov: 'r', idContrato: 'M4', fechaMov: '2026-07-15', tipoMovimiento: 'rescate_capital', importeRescateBruto: 800 }),
        mov({ idMov: 's', idContrato: 'M4', fechaMov: '2026-08-15', tipoMovimiento: 'rescate_capital', importeRescateBruto: 3000 })
      ]
    }, '2026-09-30')
    // Se sacaron 800 € de intereses y 3.000 € más: quedan 7.000 € aportados.
    expect(lineas.find(linea => linea.concepto === 'Cartera semestral')).toMatchObject({ base: 7000, bruto: 280 })
  })

  it('Inversus (junio de 2025): 66.000 € renovados al 3 % de cartera y 1.364,71 € nuevos al 10 % de producción', () => {
    const lineas = calcular({
      contratos: [contrato({ idContrato: 'I2', idProducto: 2, fechaInicio: '2025-06-15', capitalInicial: 67364.71, numeroRenovacion: 1, conTermino: true })],
      movimientos: [mov({ idMov: 'r1', idContrato: 'I2', fechaMov: '2025-06-15', tipoMovimiento: 'renovacion', importeNuevo: 1364.71, importeReinvertido: 66000 })]
    })
    expect(lineas.map(linea => [linea.concepto, linea.base, linea.bruto])).toEqual(expect.arrayContaining([
      ['Nueva producción', 1364.71, 136.47],
      ['Cartera (renovación)', 66000, 1980]
    ]))
    expect(lineas).toHaveLength(2)
  })

  it('Inversus desde junio de 2026: escala por número de renovación', () => {
    const lineas = calcular({
      contratos: [contrato({ idContrato: 'I3', idProducto: 2, fechaInicio: '2026-07-01', capitalInicial: 50000, numeroRenovacion: 2, conTermino: true })],
      movimientos: [mov({ idMov: 'r2', idContrato: 'I3', fechaMov: '2026-07-01', tipoMovimiento: 'renovacion', importeReinvertido: 50000 })]
    })
    expect(lineas).toHaveLength(1)
    expect(lineas[0]).toMatchObject({ concepto: 'Cartera (renovación)', porcentaje: 0.04, bruto: 2000 })
  })

  it('reinversión que viene de otro proveedor: todo comisiona como producción', () => {
    const lineas = calcular({
      contratos: [
        contrato({ idContrato: 'H1', idProducto: 1, fechaInicio: '2025-01-01', capitalInicial: 20000, fechaBaja: '2026-01-01' }),
        contrato({ idContrato: 'I4', idProducto: 2, fechaInicio: '2026-01-01', capitalInicial: 20000, conTermino: true })
      ],
      movimientos: [mov({ idMov: 'p1', idContrato: 'I4', fechaMov: '2026-01-01', tipoMovimiento: 'paso_producto', importeReinvertido: 20000, idContratoOrigen: 'H1' })]
    })
    const inversus = lineas.filter(linea => linea.idContrato === 'I4')
    expect(inversus).toEqual([expect.objectContaining({ concepto: 'Nueva producción', base: 20000, bruto: 2000 })])
  })

  it('sin comisión: autocontratos y compañías que no comisionan; la cartera se corta con la baja', () => {
    const lineas = calcular({
      contratos: [
        contrato({ idContrato: 'A1', idProducto: 2, fechaInicio: '2024-03-01', capitalInicial: 10000, esAutocontrato: true }),
        contrato({ idContrato: 'S1', idProducto: 6, fechaInicio: '2025-03-01', capitalInicial: 10000 }),
        contrato({ idContrato: 'T1', idProducto: 4, fechaInicio: '2024-02-01', capitalInicial: 10000, fechaBaja: '2026-02-01' })
      ]
    })
    expect(lineas.map(linea => [linea.idContrato, linea.concepto, linea.fechaDevengo])).toEqual([
      ['T1', 'Nueva producción', '2024-02-01'],
      ['T1', 'Cartera anual', '2025-02-01']
    ])
  })

  it('Hypocampos: la cartera suma los intereses devengados desde la última capitalización', () => {
    const lineas = calcular({
      contratos: [contrato({ idContrato: 'H2', idProducto: 1, fechaInicio: '2026-01-01', capitalInicial: 36500, tasaInteres: 0.10, periodoInteres: 'anual' })]
    }, '2026-07-01')
    const cartera = lineas.find(linea => linea.concepto === 'Cartera semestral')
    // 36.500 € al 10 % anual: 10 €/día durante 181 días.
    expect(cartera).toMatchObject({ fechaDevengo: '2026-07-01', base: 38310, bruto: 1838.88 })
  })

  it('prescriptor: 25 % de la comisión bruta, salvo en las aportaciones extraordinarias', () => {
    const lineas = calcular({
      contratos: [contrato({ idContrato: 'M3', idProducto: 3, fechaInicio: '2025-02-01', capitalInicial: 20000 })],
      movimientos: [mov({ idMov: 'x', idContrato: 'M3', fechaMov: '2025-03-01', tipoMovimiento: 'ampliacion', importeNuevo: 5000 })],
      prescriptorDeCliente: new Map([['C1', 7]])
    }, '2025-03-31')
    expect(lineas.map(linea => [linea.bruto, linea.idPrescriptor, linea.pagoPrescriptor])).toEqual([
      [800, 7, 200],
      [200, 7, 0]
    ])
  })
})
