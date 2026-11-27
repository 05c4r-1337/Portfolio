// Text that flows around a moving circle, laid out line by line with Pretext.
//
// Each frame we ask, per line band, which horizontal slots the circle leaves
// free, and let layoutNextLineRange() fill them in order. No DOM measuring:
// the only DOM work is moving a pool of absolutely positioned <span>s.

import {
  layoutNextLineRange,
  materializeLineRange,
  prepareWithSegments,
  type LayoutCursor,
  type PreparedTextWithSegments,
} from '@chenglou/pretext'

export type Circle = { x: number; y: number; r: number }

export type FlowBlock = {
  text: string
  font: string // canvas font shorthand, also applied to the spans
  lineHeight: number
  letterSpacing?: number
  className: string
  gapAfter: number
  minSlot: number // narrowest slot worth putting text in
}

type Slot = { x: number; w: number }

function freeSlots(width: number, top: number, lh: number, c: Circle | null, minSlot: number): Slot[] {
  if (!c) return [{ x: 0, w: width }]
  const bottom = top + lh
  if (bottom <= c.y - c.r || top >= c.y + c.r) return [{ x: 0, w: width }]
  // Widest part of the circle inside this band.
  const dy = c.y >= top && c.y <= bottom ? 0 : Math.min(Math.abs(top - c.y), Math.abs(bottom - c.y))
  const half = Math.sqrt(Math.max(0, c.r * c.r - dy * dy))
  const left = c.x - half
  const right = c.x + half
  const slots: Slot[] = []
  if (left > 0) slots.push({ x: 0, w: Math.min(left, width) })
  if (right < width) slots.push({ x: Math.max(right, 0), w: width - Math.max(right, 0) })
  return slots.filter(s => s.w >= minSlot)
}

type Placed = { text: string; x: number; y: number; block: number }

export class FlowText {
  private blocks: FlowBlock[] = []
  private prepared: PreparedTextWithSegments[] = []
  private spans: HTMLSpanElement[] = []
  private spanKeys: string[] = []

  constructor(private root: HTMLElement) {}

  /** Expensive: segment and measure. Call once per text/font change, not per frame. */
  setBlocks(blocks: FlowBlock[]) {
    this.blocks = blocks
    this.prepared = blocks.map(b => prepareWithSegments(b.text, b.font, { letterSpacing: b.letterSpacing ?? 0 }))
  }

  /** Pure arithmetic: where every line goes for this width and obstacle. */
  layout(width: number, circle: Circle | null): { lines: Placed[]; height: number } {
    const lines: Placed[] = []
    let y = 0
    this.blocks.forEach((b, bi) => {
      const p = this.prepared[bi]
      let cursor: LayoutCursor = { segmentIndex: 0, graphemeIndex: 0 }
      for (let guard = 0; guard < 400; guard++) {
        let finished = false
        for (const slot of freeSlots(width, y, b.lineHeight, circle, b.minSlot)) {
          const range = layoutNextLineRange(p, slot.w, cursor)
          if (range === null) { finished = true; break }
          // In a squeezed slot, don't chop a word in half; try the next slot or line.
          if (range.end.graphemeIndex !== 0 && slot.w < width) continue
          lines.push({ text: materializeLineRange(p, range).text, x: slot.x, y, block: bi })
          cursor = range.end
        }
        if (finished || layoutNextLineRange(p, width, cursor) === null) break
        y += b.lineHeight
      }
      y += b.lineHeight + b.gapAfter
    })
    return { lines, height: y }
  }

  /** Positions the spans and returns the laid-out height. */
  render(width: number, circle: Circle | null): number {
    const { lines, height } = this.layout(width, circle)
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      let span = this.spans[i]
      if (!span) {
        span = document.createElement('span')
        span.setAttribute('aria-hidden', 'true')
        this.root.appendChild(span)
        this.spans[i] = span
        this.spanKeys[i] = ''
      }
      const b = this.blocks[line.block]
      const key = `${line.block}|${line.text}`
      if (this.spanKeys[i] !== key) {
        this.spanKeys[i] = key
        span.className = `flow-line ${b.className}`
        span.style.font = b.font
        span.style.lineHeight = `${b.lineHeight}px`
        span.style.letterSpacing = `${b.letterSpacing ?? 0}px`
        span.textContent = line.text
        span.style.display = ''
      }
      span.style.transform = `translate3d(${line.x.toFixed(1)}px, ${line.y}px, 0)`
    }
    for (let i = lines.length; i < this.spans.length; i++) {
      if (this.spanKeys[i] !== '') {
        this.spanKeys[i] = ''
        this.spans[i].style.display = 'none'
      }
    }
    return height
  }
}
