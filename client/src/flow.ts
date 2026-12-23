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
  slide?: boolean // keep the line breaks and only move sideways, instead of flowing around the circle
}

type Slot = { x: number; w: number }

/** The horizontal span the circle covers within a line band, or null if it misses it. */
function blocked(top: number, lh: number, c: Circle | null): { left: number; right: number } | null {
  if (!c) return null
  const bottom = top + lh
  if (bottom <= c.y - c.r || top >= c.y + c.r) return null
  // Widest part of the circle inside this band.
  const dy = c.y >= top && c.y <= bottom ? 0 : Math.min(Math.abs(top - c.y), Math.abs(bottom - c.y))
  const half = Math.sqrt(Math.max(0, c.r * c.r - dy * dy))
  return { left: c.x - half, right: c.x + half }
}

function freeSlots(width: number, top: number, lh: number, c: Circle | null, minSlot: number): Slot[] {
  const hit = blocked(top, lh, c)
  if (!hit) return [{ x: 0, w: width }]
  const { left, right } = hit
  const slots: Slot[] = []
  if (left > 0) slots.push({ x: 0, w: Math.min(left, width) })
  if (right < width) slots.push({ x: Math.max(right, 0), w: width - Math.max(right, 0) })
  return slots.filter(s => s.w >= minSlot)
}

/** Where a line of width w, resting at x = 0, ends up when the circle shoves it sideways. */
function slideX(width: number, w: number, top: number, lh: number, c: Circle | null): number {
  const hit = blocked(top, lh, c)
  if (!hit || hit.left >= w || hit.right <= 0) return 0
  const toLeft = hit.left - w
  const toRight = hit.right
  // The shorter way out wins, but ending up outside the text column counts against it.
  const costRight = toRight + Math.max(0, toRight + w - width)
  return -toLeft * 2 < costRight ? toLeft : toRight
}

type Placed = { text: string; x: number; y: number; block: number }

export class FlowText {
  private blocks: FlowBlock[] = []
  private prepared: PreparedTextWithSegments[] = []
  private spans: HTMLSpanElement[] = []
  private spanKeys: string[] = []
  private slid: number[] = [] // current x of sliding lines, which ease towards their target

  constructor(private root: HTMLElement) {}

  /** Expensive: segment and measure. Call once per text/font change, not per frame. */
  setBlocks(blocks: FlowBlock[]) {
    this.blocks = blocks
    this.slid = []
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
        for (const slot of freeSlots(width, y, b.lineHeight, b.slide ? null : circle, b.minSlot)) {
          const range = layoutNextLineRange(p, slot.w, cursor)
          if (range === null) { finished = true; break }
          // In a squeezed slot, don't chop a word in half; try the next slot or line.
          if (range.end.graphemeIndex !== 0 && slot.w < width) continue
          const x = b.slide ? slideX(width, range.width, y, b.lineHeight, circle) : slot.x
          lines.push({ text: materializeLineRange(p, range).text, x, y, block: bi })
          cursor = range.end
        }
        if (finished || layoutNextLineRange(p, width, cursor) === null) break
        y += b.lineHeight
      }
      y += b.lineHeight + b.gapAfter
    })
    return { lines, height: y }
  }

  /**
   * Positions the spans and returns the laid-out height.
   * @param follow 0..1, how much of the way sliding lines move towards their target this frame
   */
  render(width: number, circle: Circle | null, follow: number): number {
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
      const key = `${line.block}|${b.font}|${line.text}`
      if (this.spanKeys[i] !== key) {
        this.spanKeys[i] = key
        span.className = `flow-line ${b.className}`
        span.style.font = b.font
        span.style.lineHeight = `${b.lineHeight}px`
        span.style.letterSpacing = `${b.letterSpacing ?? 0}px`
        span.textContent = line.text
        span.style.display = ''
      }
      let x = line.x
      if (b.slide) {
        const prev = this.slid[i] ?? x
        x = this.slid[i] = prev + (x - prev) * follow
      }
      span.style.transform = `translate3d(${x.toFixed(1)}px, ${line.y}px, 0)`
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
