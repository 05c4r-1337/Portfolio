// Project cards in a masonry grid. Every card height is computed with Pretext
// before the card is placed, so the grid never measures the DOM and filtering
// or resizing is pure arithmetic + CSS transforms.

import { layout, measureNaturalWidth, prepare, type PreparedText } from '@chenglou/pretext'
import { t } from './i18n'

export type Project = {
  id: string
  title: string
  kind: string
  period: string
  summary: string
  tags: string[]
  url: string | null
  featured: boolean
}

// Card metrics. These must match .card styles in style.css (see the CSS comment there).
const M = {
  pad: 28,
  border: 1,
  metaH: 18,
  metaGap: 14,
  titleFont: '600 24px "Inter Variable"',
  titleLH: 30,
  titleGap: 12,
  bodyFont: '400 15.5px "Inter Variable"',
  bodyLH: 25,
  tagsGap: 22,
  chipFont: '500 12px "JetBrains Mono"',
  chipPadX: 10,
  chipH: 26,
  chipGap: 6,
  linkGap: 20,
  linkH: 20,
}

type Card = {
  project: Project
  el: HTMLElement
  title: PreparedText
  body: PreparedText
  chipWidths: number[]
  height: number
}

function chipRows(widths: number[], max: number): number {
  let rows = 1
  let x = 0
  for (const w of widths) {
    const next = x === 0 ? w : x + M.chipGap + w
    if (next > max && x > 0) { rows++; x = w } else x = next
  }
  return widths.length ? rows : 0
}

function cardHeight(c: Card, inner: number): number {
  const title = layout(c.title, inner, M.titleLH).height
  const body = layout(c.body, inner, M.bodyLH).height
  const rows = chipRows(c.chipWidths, inner)
  const tags = rows ? M.tagsGap + rows * M.chipH + (rows - 1) * M.chipGap : 0
  const link = c.project.url ? M.linkGap + M.linkH : 0
  return 2 * (M.pad + M.border) + M.metaH + M.metaGap + title + M.titleGap + body + tags + link
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
}

export class ProjectGrid {
  private cards: Card[] = []
  private filter: string | null = null

  constructor(private root: HTMLElement, projects: Project[]) {
    for (const p of projects) {
      const el = document.createElement('article')
      el.className = `card${p.featured ? ' featured' : ''}`
      el.innerHTML = `
        <div class="card-meta"><span>${esc(p.kind)}</span><span>${esc(p.period)}</span></div>
        <h3 class="card-title">${esc(p.title)}</h3>
        <p class="card-body">${esc(p.summary)}</p>
        <ul class="card-tags">${p.tags.map(tag => `<li>${esc(tag)}</li>`).join('')}</ul>
        ${p.url ? `<a class="card-link" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(t('source'))} <span aria-hidden="true">↗</span></a>` : ''}`
      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect()
        el.style.setProperty('--mx', `${e.clientX - r.left}px`)
        el.style.setProperty('--my', `${e.clientY - r.top}px`)
      })
      root.appendChild(el)
      this.cards.push({
        project: p,
        el,
        title: prepare(p.title, M.titleFont),
        body: prepare(p.summary, M.bodyFont),
        chipWidths: p.tags.map(t => measureNaturalWidth(prepare(t, M.chipFont)) + 2 * M.chipPadX + 2),
        height: 0,
      })
    }
  }

  setFilter(tag: string | null) {
    this.filter = tag
    this.layout()
  }

  layout() {
    const width = this.root.clientWidth
    const gap = 20
    const cols = width >= 980 ? 3 : width >= 620 ? 2 : 1
    const colW = (width - gap * (cols - 1)) / cols
    const inner = colW - 2 * (M.pad + M.border)
    const heights = new Array(cols).fill(0)

    for (const c of this.cards) {
      const visible = !this.filter || c.project.tags.includes(this.filter)
      c.el.classList.toggle('hidden', !visible)
      c.el.style.width = `${colW}px`
      if (!visible) continue
      c.height = cardHeight(c, inner)
      // Shortest column wins.
      let col = 0
      for (let i = 1; i < cols; i++) if (heights[i] < heights[col] - 1) col = i
      c.el.style.height = `${c.height}px`
      c.el.style.transform = `translate(${col * (colW + gap)}px, ${heights[col]}px)`
      heights[col] += c.height + gap
    }
    this.root.style.height = `${Math.max(0, Math.max(...heights) - gap)}px`
  }

  /** Dev aid: how far each predicted height is from what the browser actually renders. */
  verify(): { id: string; predicted: number; actual: number }[] {
    return this.cards
      .filter(c => !c.el.classList.contains('hidden'))
      .map(c => {
        const prev = c.el.style.height
        c.el.style.height = 'auto'
        const actual = c.el.getBoundingClientRect().height
        c.el.style.height = prev
        return { id: c.project.id, predicted: c.height, actual }
      })
  }

  topTags(n: number): string[] {
    const count = new Map<string, number>()
    for (const c of this.cards) for (const t of c.project.tags) count.set(t, (count.get(t) ?? 0) + 1)
    return [...count].filter(([, k]) => k > 1).sort((a, b) => b[1] - a[1]).slice(0, n).map(([t]) => t)
  }
}
