import type { BenchmarkId } from '../i18n/types'

// Measured speedups are shared by every locale; only labels and explanations are translated.
export const highlights: Array<{ id: BenchmarkId; speedup: string }> = [
  { id: 'binding', speedup: '1.24×' },
  { id: 'native', speedup: '1.35×' },
  { id: 'navigation', speedup: '25.24×' },
  { id: 'streaming-navigation', speedup: '3905x' },
  { id: 'validation', speedup: '44.42×' },
  { id: 'streaming-validation', speedup: '5.71×' },
  { id: 'mapping', speedup: '1.31×' },
  { id: 'jdbc', speedup: '16.03×' },
  { id: 'patch', speedup: '7.94×' }
]
