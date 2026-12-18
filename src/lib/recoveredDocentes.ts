import { createSlide, type Slide } from './slides.ts'
import type { Analysis, SheetTable } from './types.ts'

export type RecoveredSlide = {
  title: string
  footer: string
  pick: (all: Analysis[]) => Analysis | undefined
}

export const RECOVERED_DOCENTES: RecoveredSlide[] = [
  {
    title: '61 proyectos históricos',
    footer:
      'El fondo nace en 2018 con cuatro proyectos, pero se consolida finalmente en 2021. Actualmente tiene tres líneas: Innovación en el Aula, Innovación Social y Escalamiento.',
    pick: (all) =>
      all.find((item) => item.kind === 'time-count' && item.columns.some((column) => /año|ano|year|fecha/i.test(column))),
  },
  {
    title: 'Desarrollo de metodologías como actividad de innovación principal',
    footer:
      'La mayor parte de los proyectos se han enfocado en el Desarrollo de metodologías como su actividad central de innovación, es decir, encontrar una nueva forma innovadora de hacer las cosas. Esto es impulsado principalmente por la línea "Innovación en el Aula", que es la línea con mayor cantidad de proyectos.',
    pick: (all) =>
      all.find(
        (item) =>
          item.kind === 'bar-category' &&
          item.columns.some((column) => /tipo actividad/i.test(column)) &&
          !item.filter,
      ),
  },
  {
    title: 'Consolidación del Foco Social y poca aparición del Foco Ambiental',
    footer:
      'Social aparece en 80,3% de los proyectos, convirtiéndose en el eje de impacto principal del fondo, seguido por Productiva en un 50,8% y finalmente Ambiental en el 1,6%.',
    pick: (all) =>
      all.find(
        (item) =>
          (item.kind === 'bar-multi' || item.kind === 'bar-category') &&
          item.columns.some((column) => /helices|hélice|linea|línea|foco/i.test(column)) &&
          !item.filter,
      ),
  },
  {
    title: 'Valparaíso como foco geográfico-técnico',
    footer:
      'Valparaíso se consolida no solo como la sede con mayor cantidad de proyectos del fondo, sino también como principal representante de la escuela de Artes e Industrias Creativas, convirtiéndose en un foco geográfico-técnico relevante.',
    pick: (all) =>
      all.find((item) => item.kind === 'bar-category' && item.columns.some((column) => /^sede$/i.test(column)) && !item.filter),
  },
  {
    title: 'Inclusión, Tecnología y Ed. Superior como principales categorías de impacto',
    footer:
      'Sociedad Civil, Cultura y Salud aparece en 85,2 % de las filas. Si las 5 opciones aparecieran por igual, cada una estaría en el 20 % de las filas: esta opción queda por encima. Le sigue Sistema Educativo y Academia (78,7 %). La suma de porcentajes supera 100: una fila entra en más de una opción.',
    pick: (all) =>
      all.find(
        (item) => item.kind === 'bar-multi' && item.columns.some((column) => /etiqueta/i.test(column)) && !item.filter,
      ),
  },
]

export function isDocentesWorkbook(fileName: string): boolean {
  return fileName.toLowerCase().includes('proyectos docentes')
}

export function missingRecoveredSlides(fileName: string, slides: Slide[]): RecoveredSlide[] {
  if (!isDocentesWorkbook(fileName)) return []
  return RECOVERED_DOCENTES.filter(
    (item) => !slides.some((slide) => slide.title.trim().toLowerCase() === item.title.trim().toLowerCase()),
  )
}

export function restoreRecoveredSlides(slides: Slide[], all: Analysis[], table: SheetTable): Slide[] {
  const next = [...slides]
  for (const item of RECOVERED_DOCENTES) {
    if (next.some((slide) => slide.title.trim().toLowerCase() === item.title.trim().toLowerCase())) continue
    const analysis = item.pick(all)
    if (!analysis) continue
    next.push({ ...createSlide(analysis, table), title: item.title, footer: item.footer })
  }
  return next
}
