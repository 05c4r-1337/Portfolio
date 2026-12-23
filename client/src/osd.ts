// Betaflight-style OSD along the bottom edge. Every reading comes from the page:
// the pack drains as you scroll, the timer is time on the page, the sticks show
// what the quad is doing.

const FULL = 25.2 // 6S at 4.2 V per cell
const EMPTY = 19.8 // 3.3 V per cell, Betaflight's default minimum
const WARN = 21.0 // 3.5 V per cell, its default warning

export type Sticks = { throttle: number; yaw: number; pitch: number; roll: number } // throttle 0..1, the rest -1..1

export class Osd {
  private volts: HTMLElement
  private charge: HTMLElement
  private message: HTMLElement
  private timer: HTMLElement
  private left: HTMLElement
  private right: HTMLElement

  constructor(private root: HTMLElement) {
    const q = (sel: string) => root.querySelector<HTMLElement>(sel)!
    this.volts = q('[data-osd=volts]')
    this.charge = q('[data-osd=charge]')
    this.message = q('[data-osd=message]')
    this.timer = q('[data-osd=timer]')
    this.left = q('[data-osd=left]')
    this.right = q('[data-osd=right]')
  }

  /** @param progress 0..1 down the page @param trick name of the running trick, if any */
  update(seconds: number, progress: number, sticks: Sticks, trick: string | null) {
    const v = FULL - (FULL - EMPTY) * progress
    const state = v <= EMPTY + 0.05 ? 'land' : v <= WARN ? 'low' : 'ok'
    set(this.volts, `${v.toFixed(1)}V`)
    this.charge.style.transform = `scaleX(${(1 - progress).toFixed(3)})`
    if (this.root.dataset.battery !== state) this.root.dataset.battery = state
    set(this.message, trick ?? (state === 'land' ? 'LAND NOW' : state === 'low' ? 'LOW BATTERY' : ''))
    const s = Math.floor(seconds)
    set(this.timer, `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`)
    stick(this.left, sticks.yaw, sticks.throttle * 2 - 1)
    stick(this.right, sticks.roll, sticks.pitch)
  }
}

function set(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text
}

function stick(el: HTMLElement, x: number, y: number) {
  const c = (n: number) => Math.max(-1, Math.min(1, n)) * 11
  el.style.transform = `translate(${c(x).toFixed(1)}px, ${(-c(y)).toFixed(1)}px)`
}
