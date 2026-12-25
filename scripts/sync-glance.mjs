import { writeFileSync } from 'node:fs'

const url = 'https://raw.githubusercontent.com/sjf4j-projects/sjf4j/main/docs/performance/glance.json'
const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
if (!response.ok) throw new Error(`Cannot fetch benchmark glance: HTTP ${response.status}`)
const items = await response.json()
const fields = ['id', 'label', 'speedup', 'baseline', 'workload']
if (!Array.isArray(items) || items.length !== 9 ||
    items.some(item => !item || fields.some(key => typeof item[key] !== 'string' || !item[key].trim())) ||
    new Set(items.map(item => item.id)).size !== items.length) {
  throw new Error('Invalid upstream benchmark glance data')
}
writeFileSync(new URL('../.vitepress/theme/data/glance.generated.ts', import.meta.url),
  '// Generated from sjf4j/docs/performance/glance.json; do not edit.\nexport const highlights = ' +
  JSON.stringify(items, null, 2) + '\n')
