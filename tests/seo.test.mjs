import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { alternatePages, localizedLink, translatedPages } from '../.vitepress/i18n/routes.ts'
import { docsNavigation } from '../.vitepress/locales/navigation.ts'
import { capabilities } from '../.vitepress/theme/data/capabilities.ts'

const dist = '.vitepress/dist'
const origin = 'https://sjf4j.org'
const url = path => new URL(path, origin).href
const englishRoutes = [
  '/', '/generator',
  ...docsNavigation.flatMap(section => section.pages)
    .map(page => page.link).filter(link => link.startsWith('/')),
]
const routes = [...new Set([
  ...englishRoutes,
  ...translatedPages['zh-CN'].map(path => localizedLink(path, 'zh-CN')),
])]

function pageHtml(path) {
  const file = path.endsWith('/') ? path + 'index.html' : path + '.html'
  return readFileSync(join(dist, file.slice(1)), 'utf8')
}

function decode(value) {
  return value.replaceAll('&amp;', '&')
}

function attributes(tag) {
  return Object.fromEntries(
    [...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
      .map(([, key, double, single, bare]) => [key, decode(double ?? single ?? bare)])
  )
}

function headOf(html) {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)
  assert.ok(head, 'Missing HTML head')
  return head[1]
}

test('built pages declare their own language, canonical URL and reciprocal alternates', () => {
  for (const path of routes) {
    const html = pageHtml(path)
    const htmlTag = html.match(/<html\b[^>]*>/i)?.[0]
    assert.ok(htmlTag, path + ': missing html element')
    assert.equal(attributes(htmlTag).lang, path.startsWith('/zh/') ? 'zh-CN' : 'en-US', path)

    const head = headOf(html)
    const links = [...head.matchAll(/<link\b[^>]*>/gi)].map(match => attributes(match[0]))
    assert.deepEqual(links.filter(link => link.rel === 'canonical').map(link => link.href),
      [url(path)], path + ': canonical')

    const counterparts = alternatePages(path)
    const expected = Object.keys(counterparts).length > 1
      ? [
          ...Object.entries(counterparts).map(([locale, route]) => [
            locale === 'en-US' ? 'en' : locale, url(route),
          ]),
          ['x-default', url(counterparts['en-US'])],
        ]
      : []
    const actual = links.filter(link => link.rel === 'alternate' && link.hreflang)
      .map(link => [link.hreflang, link.href])
    assert.deepEqual(actual.sort(), expected.sort(), path + ': hreflang')
  }
})

test('both built homepages expose every capability documentation link before interaction', () => {
  for (const [path, language] of [['/', 'en-US'], ['/zh/', 'zh-CN']]) {
    const html = pageHtml(path)
    const nav = [...html.matchAll(/<nav\b([^>]*)>([\s\S]*?)<\/nav>/gi)]
      .find(match => attributes(match[1]).class?.split(/\s+/).includes('capability-docs'))
    assert.ok(nav, path + ': missing capability documentation navigation')
    const links = [...nav[2].matchAll(/<a\b[^>]*>/gi)].map(match => attributes(match[0]).href)
    assert.deepEqual(links, capabilities.map(item => localizedLink(item.path, language)), path)
  }
})

test('English search titles identify the specific Java and JSON capabilities', () => {
  const titles = {
    '/docs/binding': 'JSON & YAML Binding',
    '/docs/navigating': 'JSONPath & JSON Pointer',
    '/docs/validating': 'JSON Schema Validation',
    '/docs/mapping': 'Java Object Mapping',
    '/docs/jdbc-mapping': 'JDBC Result Mapping',
    '/docs/patching': 'JSON Patch & Merge Patch',
    '/docs/modeling': 'Object Modeling (OBNT)',
    '/docs/benchmarks': 'Performance Benchmarks',
    '/generator': 'JSON Schema to Java Generator',
  }
  for (const [path, title] of Object.entries(titles)) {
    const match = headOf(pageHtml(path)).match(/<title>([\s\S]*?)<\/title>/i)
    assert.ok(match, path + ': missing title')
    const actual = decode(match[1])
    assert.ok(actual === title || actual.startsWith(title + ' | '),
      path + ': unexpected title ' + actual)
  }
})

test('one sitemap contains the canonical English and Chinese URLs and is discoverable', () => {
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8')
  const locations = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(match => new URL(decode(match[1].trim())).href)
  assert.equal(new Set(locations).size, locations.length, 'Duplicate sitemap URLs')
  for (const path of routes) {
    assert.ok(locations.includes(url(path)), 'Missing sitemap URL: ' + url(path))
  }

  const robots = readFileSync(join(dist, 'robots.txt'), 'utf8')
  assert.ok(robots.split(/\r?\n/).some(line => line.trim() === 'Sitemap: ' + url('/sitemap.xml')),
    'robots.txt does not advertise the sitemap')
})
