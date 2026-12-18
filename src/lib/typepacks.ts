export const SYSTEM_FONT = "system-ui, 'Segoe UI', Roboto, sans-serif"

export type TypePack = {
  id: string
  name: string
  titleFamily: string
  textFamily: string
  titleWeight: 400 | 600 | 700
}

export const TYPE_PACKS: TypePack[] = [
  {
    id: 'sistema',
    name: 'Sistema',
    titleFamily: SYSTEM_FONT,
    textFamily: SYSTEM_FONT,
    titleWeight: 600,
  },
  {
    id: 'source',
    name: 'Source',
    titleFamily: `'Source Serif 4', ${SYSTEM_FONT}`,
    textFamily: `'Source Sans 3', ${SYSTEM_FONT}`,
    titleWeight: 600,
  },
  {
    id: 'plex',
    name: 'Plex',
    titleFamily: `'IBM Plex Serif', ${SYSTEM_FONT}`,
    textFamily: `'IBM Plex Sans', ${SYSTEM_FONT}`,
    titleWeight: 600,
  },
  {
    id: 'dm',
    name: 'DM',
    titleFamily: `'DM Serif Display', ${SYSTEM_FONT}`,
    textFamily: `'DM Sans', ${SYSTEM_FONT}`,
    titleWeight: 400,
  },
  {
    id: 'libre',
    name: 'Libre',
    titleFamily: `'Libre Baskerville', ${SYSTEM_FONT}`,
    textFamily: `'Libre Franklin', ${SYSTEM_FONT}`,
    titleWeight: 700,
  },
  {
    id: 'atkinson',
    name: 'Atkinson',
    titleFamily: `'Atkinson Hyperlegible', ${SYSTEM_FONT}`,
    textFamily: `'Atkinson Hyperlegible', ${SYSTEM_FONT}`,
    titleWeight: 700,
  },
]

export const DEFAULT_TYPE_ID = 'sistema'

export function getTypePack(id: string | undefined): TypePack {
  return TYPE_PACKS.find((item) => item.id === id) ?? TYPE_PACKS[0]!
}
