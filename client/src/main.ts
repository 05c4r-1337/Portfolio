import '@fontsource-variable/archivo/wght-italic.css'
import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '@fontsource/vt323'
import './style.css'

import { clearCache } from '@chenglou/pretext'
import { FlowText, type Circle, type FlowBlock } from './flow'
import { applyLang, initialLang, lang, langToUrl, otherLang, t, type Key, type Lang } from './i18n'
import { ProjectGrid, type Project } from './masonry'
import { Osd } from './osd'
import { FlightScene } from './scene'
import { TrickPlayer } from './tricks'

type Portfolio = {
  profile: { name: string; role: string; location: string; email: string; github: string; intro: string; about: string[] }
  projects: Project[]
  skills: { category: string; items: string[] }[]
  timeline: { when: string; what: string; where: string }[]
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
const DRIFT = 0.015 // idle sideways sway, as a fraction of the text width
const CLEARANCE = 14 // px between the prop tips and the text
const SWAY_Y = 0.15 // idle vertical sway, as a fraction of the quad's radius
const LEAVE = 0.6 // screens of scrolling it takes the quad to get from the hero to the right edge
const ROOMY = 130 // px of empty margin that fits a whole quad beside the content
const CARRY = 0.88 // how much of the scrolling the quad follows at once; the spring catches up with the rest

async function loadFonts(text: string) {
  const fonts = ['italic 800 16px "Archivo Variable"', '400 16px "Inter Variable"', '600 16px "Inter Variable"', '500 12px "JetBrains Mono"']
  await Promise.all(fonts.map(f => document.fonts.load(f, text)))
  clearCache() // widths measured before the web font loaded are the fallback font's
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
}

async function fetchPortfolio(l: Lang): Promise<Portfolio> {
  const res = await fetch(`/api/portfolio?lang=${l}`)
  if (!res.ok) throw new Error(`${res.status}`)
  const data: Portfolio = await res.json()
  await loadFonts(JSON.stringify(data))
  return data
}

async function main() {
  applyLang(initialLang())
  let data: Portfolio
  try {
    data = await fetchPortfolio(lang())
  } catch (err) {
    $('#hero-flow').textContent = t('loadFailed')
    console.error(err)
    return
  }

  const showProjects = setupProjects()
  const show = (d: Portfolio) => {
    // Accessible / indexable copy of the flowing hero text.
    $('#hero-a11y').innerHTML = `<h1>${esc(d.profile.name)}</h1><p>${esc(d.profile.intro)}</p>`
    $('#hero-meta').textContent = `${d.profile.role} — ${d.profile.location}`
    renderStatic(d)
    showProjects(d.projects)
  }
  show(data)
  const setProfile = setupHero(data.profile)
  setupContact()
  setupReveal()

  const toggle = $<HTMLButtonElement>('#lang')
  toggle.addEventListener('click', async () => {
    toggle.disabled = true
    try {
      const next = otherLang()
      const translated = await fetchPortfolio(next)
      applyLang(next)
      langToUrl()
      for (const el of document.querySelectorAll('.field-error')) el.textContent = '' // written by the server in the old language
      show(translated)
      setProfile(translated.profile)
    } catch (err) {
      console.error(err) // stay in the current language
    } finally {
      toggle.disabled = false
      toggle.focus({ preventScroll: true })
    }
  })
}

// ---------------------------------------------------------------- hero

function setupHero(profile: Portfolio['profile']) {
  const hero = $('#hero')
  const root = $('#hero-flow')
  const canvas = $<HTMLCanvasElement>('#scene')
  const flow = new FlowText(root)

  let scene: FlightScene | null = null
  try {
    scene = new FlightScene(canvas)
  } catch (err) {
    console.warn('WebGL unavailable; hero text flows without the quad', err)
    canvas.remove()
    $('#trick').hidden = true
  }

  let width = 0
  let radius = 0
  let home = { x: 0, y: 0 }
  let wing = { x: 0, y: 0, r: 0, clear: false } // where it follows along once you scroll, in viewport px
  let homeHeight = 0 // hero text height with the quad resting at home
  let shownHeight = -1
  const obstacleAt = (x: number, y: number, r: number): Circle | null => (scene ? { x, y, r: r + CLEARANCE } : null)

  const configure = () => {
    width = root.clientWidth
    const vw = window.innerWidth
    const vh = window.innerHeight
    const narrow = width < 640
    const headSize = Math.round(Math.min(Math.max(vw * 0.105, 54), 196))
    const bodySize = Math.round(Math.min(Math.max(vw * 0.0205, 19), 34) * 2) / 2
    const blocks: FlowBlock[] = [
      {
        text: profile.name,
        font: `italic 800 ${headSize}px "Archivo Variable"`,
        lineHeight: Math.round(headSize * 0.98),
        letterSpacing: -headSize * 0.035,
        className: 'flow-head',
        gapAfter: Math.round(bodySize * 0.6),
        minSlot: 0,
        slide: true,
      },
      {
        text: profile.intro,
        font: `400 ${bodySize}px "Inter Variable"`,
        lineHeight: Math.round(bodySize * 1.48),
        className: 'flow-body',
        gapAfter: 0,
        minSlot: bodySize * 4,
      },
    ]
    flow.setBlocks(blocks)
    scene?.resize(vw, vh)

    radius = narrow ? Math.min(width * 0.24, 105) : Math.min(Math.max(Math.min(vw, vh) * 0.17, 110), 220)
    home = findHome(blocks, vh)
    homeHeight = flow.layout(width, obstacleAt(home.x, home.y, radius)).height
    wing = findWing(vh)
  }
  // Beside the content where the margin is wide enough, otherwise small and half outside the right edge.
  function findWing(vh: number) {
    const right = document.documentElement.clientWidth
    const edge = $('#project-grid').getBoundingClientRect().right
    const margin = right - edge
    if (margin >= ROOMY) return { x: edge + margin / 2, y: vh * 0.5, r: Math.min(radius * 0.75, margin * 0.38), clear: true }
    const r = Math.min(Math.max(radius * 0.45, 40), 80)
    return { x: right - r * 0.1, y: vh * 0.5, r, clear: false }
  }
  /** Where the quad belongs at a scroll position, in hero text coordinates, and how big it is there. */
  function station(scroll: number, rect: DOMRect) {
    const p = reducedMotion ? 0 : Math.min(1, Math.max(0, scroll) / (window.innerHeight * LEAVE))
    const s = p * p * (3 - 2 * p)
    const mix = (a: number, b: number) => a + (b - a) * s
    return {
      x: mix(home.x, wing.x - rect.left),
      y: mix(home.y, scroll + wing.y - (rect.top + window.scrollY)),
      r: mix(radius, wing.r),
      swayX: mix(width * DRIFT, wing.r * 0.08),
    }
  }
  // Pick where the quad hovers. Layout is cheap, so just try a grid of spots and keep the best one:
  // the name must be left alone (even with the quad swaying), the intro should
  // visibly wrap around the quad, and the quad should sit right of centre and above the fold.
  function findHome(blocks: FlowBlock[], vh: number) {
    const plain = flow.layout(width, null)
    const key = (lines: { text: string; x: number; y: number; block: number }[]) =>
      lines.filter(l => l.block === 0).map(l => `${l.y}:${l.x}:${l.text}`).join('|')
    const headKey = key(plain.lines)
    const sway = Math.hypot(width * DRIFT, radius * SWAY_Y) + 4
    const body = blocks[1]
    const maxY = vh * 0.62 - root.offsetTop
    let best = { x: width * 0.72, y: Math.min(plain.height * 0.55, vh * 0.42) }
    let bestScore = -Infinity
    for (let fx = 0.5; fx <= 0.9; fx += 0.025) {
      for (let y = radius * 0.8; y <= plain.height + radius * 0.5; y += 12) {
        const x = width * fx
        if (x + radius * 0.75 > width) continue
        const r = radius + CLEARANCE
        if (key(flow.layout(width, { x, y, r: r + sway }).lines) !== headKey) continue
        const wrapped = flow.layout(width, { x, y, r }).lines.filter(l => l.block === 1 && Math.abs(l.y + body.lineHeight / 2 - y) < r).length
        const overhang = Math.max(0, y + r - plain.height) / r // hanging into the buttons below
        const score = Math.min(wrapped, 4) * 2 - Math.abs(fx - 0.72) * 8 - (y > maxY ? 20 : 0) - overhang * 6
        if (score > bestScore) { bestScore = score; best = { x, y } }
      }
    }
    return best
  }

  configure()
  window.addEventListener('resize', configure)

  // Quad physics: a damped spring towards its hover spot, or towards the pointer while dragged.
  // It flies in from the right on load.
  const first = station(window.scrollY, root.getBoundingClientRect())
  const pos = reducedMotion ? { ...home } : { x: width + radius * 3, y: first.y }
  let size = first.r // current prop-tip radius
  const vel = { x: 0, y: 0 }
  const lean = { x: 0, z: 0 }
  const pointer = { x: 0, y: 0 } // in the viewport, so a drag holds while the page scrolls
  const tricks = new TrickPlayer()
  const osd = new Osd($('#osd'))
  let dragging = false
  let calm = true // fly to the hover spot without overshooting into the name; bouncy once you've grabbed it
  let grabOffset = { x: 0, y: 0 }
  let grabbedAt = { x: 0, y: 0, time: 0 }

  const local = (e: PointerEvent) => {
    const r = root.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const overQuad = (p: { x: number; y: number }) => Math.hypot(p.x - pos.x, p.y - pos.y) < size
  // Below the hero the quad is behind the content, which keeps its clicks and text selection.
  const reachable = (e: PointerEvent) => {
    const el = e.target
    if (!scene || !(el instanceof Element) || el.closest('a, button')) return false
    return hero.contains(el) || !el.closest('.nav, .card, .footer, p, h2, h3, li, label')
  }

  const page = document.documentElement
  window.addEventListener('pointermove', e => {
    pointer.x = e.clientX
    pointer.y = e.clientY
    page.classList.toggle('quad-hover', dragging || (reachable(e) && overQuad(local(e))))
  })
  window.addEventListener('pointerdown', e => {
    const p = local(e)
    if (!reachable(e) || !overQuad(p)) return
    dragging = true
    calm = false
    pointer.x = e.clientX
    pointer.y = e.clientY
    grabOffset = { x: pos.x - p.x, y: pos.y - p.y }
    grabbedAt = { x: e.clientX, y: e.clientY, time: e.timeStamp }
    document.body.setPointerCapture(e.pointerId)
    page.classList.add('quad-drag')
    e.preventDefault()
  })
  const release = () => { dragging = false; page.classList.remove('quad-drag') }
  window.addEventListener('pointerup', e => {
    if (!dragging) return
    release()
    // A press that didn't go anywhere is a click.
    if (Math.hypot(e.clientX - grabbedAt.x, e.clientY - grabbedAt.y) < 6 && e.timeStamp - grabbedAt.time < 400) tricks.start()
  })
  window.addEventListener('pointercancel', release)
  $('#trick').addEventListener('click', () => tricks.start())

  const clamp = (n: number, max: number) => Math.max(-max, Math.min(max, n))
  const start = performance.now()
  let last = start
  let lastScroll = window.scrollY
  let scrollSpeed = 0
  let trickPitch = 0
  let trickRoll = 0
  let trickYaw = 0
  const tick = (frameTime: number) => {
    // The first frame can be stamped before `start` (setup blocks for a while); a negative step would fling the quad away.
    const now = Math.max(frameTime, last)
    const t = (now - start) / 1000
    const seconds = Math.min((now - last) / 1000, 0.05)
    const dt = seconds * 60 // in 60 Hz frames
    last = now

    const rect = root.getBoundingClientRect()
    const scroll = window.scrollY
    const at0 = station(lastScroll, rect)
    const spot = station(scroll, rect)
    size = spot.r
    let target = { x: spot.x, y: spot.y }
    if (!reducedMotion) {
      target.x += Math.sin(t * 0.37) * spot.swayX
      target.y += Math.cos(t * 0.29) * size * SWAY_Y
    }
    if (dragging) target = { x: pointer.x - rect.left + grabOffset.x, y: pointer.y - rect.top + grabOffset.y }
    else {
      // Scrolling takes the quad along, a little late, but never more than its own size behind.
      const down = spot.y - at0.y
      const behind = (at0.y - pos.y) * Math.sign(down)
      pos.x += (spot.x - at0.x) * CARRY
      pos.y += down * (behind > size ? 1 : CARRY)
    }

    const k = dragging ? 0.35 : 0.045
    const damp = dragging ? 0.55 : calm ? 0.62 : 0.86
    vel.x = (vel.x + (target.x - pos.x) * k * dt) * Math.pow(damp, dt)
    vel.y = (vel.y + (target.y - pos.y) * k * dt) * Math.pow(damp, dt)
    pos.x += vel.x * dt
    pos.y += vel.y * dt

    // A quad has to lean to move sideways, so bank with the speed.
    const follow = 1 - Math.pow(0.8, dt)
    lean.z += (clamp(-vel.x * 0.05, 1.1) - lean.z) * follow
    lean.x += (clamp(vel.y * 0.03, 0.6) - lean.x) * follow
    scrollSpeed += ((scroll - lastScroll) / Math.max(dt, 0.1) - scrollSpeed) * follow
    lastScroll = scroll

    const pose = tricks.step(seconds)
    const at = { x: pos.x + pose.dx * size, y: pos.y + pose.dy * size }

    const speed = Math.hypot(vel.x, vel.y)
    const visible = rect.bottom > -radius * 2 && rect.top < window.innerHeight + radius

    if (visible || shownHeight < 0 || !scene) {
      // Never shorter than the resting layout, so content below doesn't jump while the quad drifts.
      const h = Math.ceil(Math.max(homeHeight, flow.render(width, obstacleAt(at.x, at.y, size), follow)))
      if (h !== shownHeight) { shownHeight = h; root.style.height = `${h}px` }
    }

    const throttle = Math.max(0, Math.min(1, 0.35 + speed * 0.02 - vel.y * 0.02 + Math.abs(scrollSpeed) * 0.012 + (tricks.name ? 0.3 : 0)))
    if (scene) {
      // The building steps back behind the reading sections, and the quad with it where it has to share space with them.
      const back = 0.6 * Math.min(1, scroll / (window.innerHeight * 0.8))
      scene.frame({
        dt: reducedMotion && !tricks.name ? 0 : seconds,
        x: rect.left + at.x,
        y: rect.top + at.y,
        r: size,
        lean,
        trick: pose,
        throttle,
        travel: reducedMotion ? 0 : t * 0.7 + scroll * 0.012,
        veil: wing.clear && !reducedMotion ? back : 0,
        camera: reducedMotion
          ? { roll: 0, pitch: 0 }
          : { roll: clamp((pos.x - spot.x) / Math.max(width, 1), 1) * -0.35, pitch: clamp(-scrollSpeed * 0.0015, 0.08) },
      })
      canvas.style.opacity = (wing.clear && !reducedMotion ? 1 : 1 - back).toFixed(3)
    }

    // Stick positions are rates, so tricks show up as how fast the rotation changes.
    const rate = (n: number, prev: number) => (seconds > 0 ? (n - prev) / seconds / 12 : 0)
    osd.update(
      t,
      Math.max(0, Math.min(1, scroll / Math.max(1, page.scrollHeight - window.innerHeight))),
      {
        throttle,
        yaw: tricks.name ? rate(pose.yaw, trickYaw) : 0,
        pitch: tricks.name ? rate(pose.pitch, trickPitch) : scrollSpeed * 0.015,
        roll: tricks.name ? rate(pose.roll, trickRoll) : -lean.z,
      },
      tricks.name,
    )
    trickPitch = pose.pitch
    trickRoll = pose.roll
    trickYaw = pose.yaw

    if (!reducedMotion || dragging || tricks.name || speed > 0.05) requestAnimationFrame(tick)
    else setTimeout(() => requestAnimationFrame(tick), 100)
  }
  requestAnimationFrame(tick)
  return (next: Portfolio['profile']) => {
    profile = next
    calm = true
    configure()
  }
}

// ---------------------------------------------------------------- projects

/** Returns a function that fills the grid; call it again to swap language, the chosen filter stays. */
function setupProjects() {
  const root = $('#project-grid')
  const bar = $('#project-filter')
  let grid: ProjectGrid | null = null
  let selected: string | null = null

  bar.addEventListener('click', e => {
    const btn = (e.target as HTMLElement).closest('button')
    if (!btn) return
    selected = btn.dataset.tag || null
    for (const b of bar.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === btn))
    grid?.setFilter(selected)
  })
  window.addEventListener('resize', () => grid?.layout())

  return (projects: Project[]) => {
    root.replaceChildren()
    grid = new ProjectGrid(root, projects)
    const tags = [null, ...grid.topTags(7)]
    if (!tags.includes(selected)) selected = null
    bar.innerHTML = tags
      .map(tag => `<button type="button" data-tag="${tag ? esc(tag) : ''}" aria-pressed="${tag === selected}">${esc(tag ?? t('all'))}</button>`)
      .join('')
    grid.setFilter(selected)
    ;(window as any).__portfolio = { grid } // dev poking
  }
}

// ---------------------------------------------------------------- static sections

function renderStatic(data: Portfolio) {
  const { profile } = data
  $('#about-text').innerHTML = profile.about.map(p => `<p>${esc(p)}</p>`).join('')
  $('#timeline').innerHTML = data.timeline
    .map(e => `<li><span class="when">${esc(e.when)}</span><span class="what">${esc(e.what)}</span><span class="where">${esc(e.where)}</span></li>`)
    .join('')
  $('#skills').innerHTML = data.skills
    .map(g => `<div class="skill-group"><h3>${esc(g.category)}</h3><ul>${g.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>`)
    .join('')
  for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-email]')) {
    a.href = `mailto:${profile.email}`
    if (a.dataset.email === 'text') a.textContent = profile.email
  }
  for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-github]')) a.href = profile.github
  $('#year').textContent = String(new Date().getFullYear())
}

// ---------------------------------------------------------------- contact

function setupContact() {
  const form = $<HTMLFormElement>('#contact-form')
  const status = $('#contact-status')
  // Setting data-i18n too means a language switch translates the message already showing.
  const say = (key: Key, state: 'pending' | 'ok' | 'error') => {
    status.dataset.i18n = key
    status.dataset.state = state
    status.textContent = t(key)
  }
  form.addEventListener('submit', async e => {
    e.preventDefault()
    const button = form.querySelector('button')!
    for (const el of form.querySelectorAll('.field-error')) el.textContent = ''
    say('sending', 'pending')
    button.disabled = true
    try {
      const body = Object.fromEntries(new FormData(form))
      const res = await fetch(`/api/contact?lang=${lang()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (res.status === 202) {
        form.reset()
        say('sent', 'ok')
      } else if (res.status === 400) {
        const problem = await res.json()
        for (const [field, msgs] of Object.entries<string[]>(problem.errors ?? {})) {
          const slot = form.querySelector(`[data-error-for="${field}"]`)
          if (slot) slot.textContent = msgs.join(' ')
        }
        say('checkFields', 'error')
      } else if (res.status === 429) {
        say('tooMany', 'error')
      } else {
        throw new Error(String(res.status))
      }
    } catch {
      say('sendFailed', 'error')
    } finally {
      button.disabled = false
    }
  })
}

function setupReveal() {
  const io = new IntersectionObserver(
    entries => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) }
    },
    { rootMargin: '0px 0px -10% 0px' },
  )
  for (const el of document.querySelectorAll('.reveal')) io.observe(el)
}

main()
