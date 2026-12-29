import type { RteLabels } from './labels'

export interface RteColor {
  /** Те, що потрапляє в HTML документа. */
  value: string
  label: keyof RteLabels
}

/**
 * Кольори тексту — токени, а не hex: `color: var(--danger)` читається в обох
 * темах, а `#b91c1c` на темній картці майже зникає. Документ при цьому
 * потребує `tokens.css` і там, де його показують.
 */
export const TEXT_COLORS: RteColor[] = [
  { value: 'var(--ink-muted)', label: 'colorMuted' },
  { value: 'var(--accent)', label: 'colorAccent' },
  { value: 'var(--success)', label: 'colorSuccess' },
  { value: 'var(--warning)', label: 'colorWarning' },
  { value: 'var(--danger)', label: 'colorDanger' },
]

/**
 * Маркер — навпаки, світлі літерали: це фарба, і в темній темі вона лишається
 * такою самою. Темний текст під нею тримає правило `mark` в `ui-prose.css`.
 */
export const MARKER_COLORS: RteColor[] = [
  { value: '#fef08a', label: 'markerYellow' },
  { value: '#bbf7d0', label: 'markerGreen' },
  { value: '#bfdbfe', label: 'markerBlue' },
  { value: '#fbcfe8', label: 'markerPink' },
  { value: '#fed7aa', label: 'markerOrange' },
]
