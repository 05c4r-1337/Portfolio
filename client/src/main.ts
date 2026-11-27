import '@fontsource-variable/inter'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import './style.css'

import { clearCache } from '@chenglou/pretext'
import { FlowText, type Circle, type FlowBlock } from './flow'
import { ProjectGrid, type Project } from './masonry'
import { OrbScene } from './scene'

type Portfolio = {
  profile: { name: string; role: string; location: string; email: string; github: string; intro: string; about: string[] }
  projects: Project[]
  skills: { category: string; items: string[] }[]
  timeline: { when: string; what: string; where: string }[]
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
const DRIFT = 0.015 // idle sideways sway, as a fraction of the text width
const SWAY_Y = 0.15 // idle vertical sway, as a fraction of the orb radius

async function loadFonts(text: string) {
  const fonts = ['400 16px "Inter Variable"', '650 16px "Inter Variable"', '600 16px "Inter Variable"', '500 12px "JetBrains Mono"']
  await Promise.all(fonts.map(f => document.fonts.load(f, text)))
  clearCache() // widths measured before the web font loaded are the fallback font's
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
}

async function main() {
  let data: Portfolio
  try {
    const res = await fetch('/api/portfolio')
    if (!res.ok) throw new Error(`${res.status}`)
    data = await res.json()
  } catch (err) {
    $('#hero-flow').textContent = 'Kunde inte hämta innehållet just nu. Försök igen om en stund.'
    console.error(err)
    return
  }
  const { profile } = data

  await loadFonts(JSON.stringify(data))

  // Accessible / indexable copy of the flowing hero text.
  $('#hero-a11y').innerHTML = `<h1>${esc(profile.name)}</h1><p>${esc(profile.intro)}</p>`
  $('#hero-meta').textContent = `${profile.role} — ${profile.location}`
  document.title = `${profile.name} · Portfölj`

  renderStatic(data)
  const grid = setupProjects(data.projects)
  setupHero(profile)
  setupContact()
  setupReveal()

  window.addEventListener('resize', () => grid.layout())
  ;(window as any).__portfolio = { grid } // dev poking
}

// ---------------------------------------------------------------- hero

function setupHero(profile: Portfolio['profile']) {
  const hero = $('#hero')
  const root = $('#hero-flow')
  const canvas = $<HTMLCanvasElement>('#scene')
  const flow = new FlowText(root)

  let scene: OrbScene | null = null
  try {
    scene = new OrbScene(canvas)
  } catch (err) {
    console.warn('WebGL unavailable; hero text flows without the orb', err)
    canvas.remove()
  }

  let width = 0
  let radius = 0
  let home = { x: 0, y: 0 }
  let homeHeight = 0 // hero text height with the orb resting at home
  let shownHeight = -1
  const obstacleAt = (x: number, y: number): Circle | null => (scene ? { x, y, r: radius * scene.bulge + 18 } : null)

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
        font: `650 ${headSize}px "Inter Variable"`,
        lineHeight: Math.round(headSize * 0.98),
        letterSpacing: -headSize * 0.045,
        className: 'flow-head',
        gapAfter: Math.round(bodySize * 0.6),
        minSlot: headSize * 2.6,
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

    radius = narrow ? Math.min(width * 0.2, 90) : Math.min(Math.max(Math.min(vw, vh) * 0.135, 96), 180)
    home = findHome(blocks, vh)
    homeHeight = flow.layout(width, obstacleAt(home.x, home.y)).height
  }
  // Pick where the orb rests. Layout is cheap, so just try a grid of spots and keep the best one:
  // the name must keep its plain line breaks (even with the orb swaying), the intro should
  // visibly wrap around the orb, and the orb should sit right of centre and above the fold.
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
        const r = radius * (scene?.bulge ?? 1) + 18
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

  // Orb physics: a damped spring towards its resting spot, or towards the pointer while dragged.
  const pos = { ...home }
  const vel = { x: 0, y: 0 }
  const pointer = { x: 0, y: 0 }
  let dragging = false
  let grabOffset = { x: 0, y: 0 }

  const local = (e: PointerEvent) => {
    const r = root.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const overOrb = (p: { x: number; y: number }) => Math.hypot(p.x - pos.x, p.y - pos.y) < radius * 1.05

  hero.addEventListener('pointermove', e => {
    const p = local(e)
    pointer.x = p.x
    pointer.y = p.y
    hero.classList.toggle('orb-hover', dragging || (scene !== null && overOrb(p)))
  })
  hero.addEventListener('pointerdown', e => {
    const p = local(e)
    if (!scene || !overOrb(p)) return
    dragging = true
    grabOffset = { x: pos.x - p.x, y: pos.y - p.y }
    hero.setPointerCapture(e.pointerId)
    hero.classList.add('orb-drag')
    $('#drag-hint').classList.add('used')
    e.preventDefault()
  })
  const release = () => { dragging = false; hero.classList.remove('orb-drag') }
  hero.addEventListener('pointerup', release)
  hero.addEventListener('pointercancel', release)

  const start = performance.now()
  let last = start
  const tick = (now: number) => {
    const t = (now - start) / 1000
    const dt = Math.min((now - last) / 16.667, 3)
    last = now

    let target = { ...home }
    if (!reducedMotion) {
      target.x += Math.sin(t * 0.37) * width * DRIFT
      target.y += Math.cos(t * 0.29) * radius * SWAY_Y
    }
    if (dragging) target = { x: pointer.x + grabOffset.x, y: pointer.y + grabOffset.y }

    const k = dragging ? 0.35 : 0.045
    const damp = dragging ? 0.55 : 0.86
    vel.x = (vel.x + (target.x - pos.x) * k * dt) * Math.pow(damp, dt)
    vel.y = (vel.y + (target.y - pos.y) * k * dt) * Math.pow(damp, dt)
    pos.x += vel.x * dt
    pos.y += vel.y * dt

    const speed = Math.hypot(vel.x, vel.y)
    const rect = root.getBoundingClientRect()
    const visible = rect.bottom > -radius * 2 && rect.top < window.innerHeight + radius

    if (visible || shownHeight < 0 || !scene) {
      // Never shorter than the resting layout, so content below doesn't jump while the orb drifts.
      const h = Math.ceil(Math.max(homeHeight, flow.render(width, obstacleAt(pos.x, pos.y))))
      if (h !== shownHeight) { shownHeight = h; root.style.height = `${h}px` }
    }
    if (scene) {
      const distort = 0.075 + Math.min(speed * 0.005, 0.14)
      const tilt = { x: (pos.x - home.x) / Math.max(width, 1), y: (pos.y - home.y) / Math.max(width, 1) }
      scene.frame(reducedMotion ? 0 : t, rect.left + pos.x, rect.top + pos.y, radius, distort, window.scrollY, tilt)
    }
    if (!reducedMotion || dragging || speed > 0.05) requestAnimationFrame(tick)
    else setTimeout(() => requestAnimationFrame(tick), 100)
  }
  requestAnimationFrame(tick)
}

// ---------------------------------------------------------------- projects

function setupProjects(projects: Project[]) {
  const grid = new ProjectGrid($('#project-grid'), projects)
  const bar = $('#project-filter')
  const tags = [null, ...grid.topTags(7)]
  bar.innerHTML = tags
    .map(t => `<button type="button" data-tag="${t ? esc(t) : ''}" aria-pressed="${t === null}">${t ? esc(t) : 'Alla'}</button>`)
    .join('')
  bar.addEventListener('click', e => {
    const btn = (e.target as HTMLElement).closest('button')
    if (!btn) return
    for (const b of bar.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === btn))
    grid.setFilter(btn.dataset.tag || null)
  })
  grid.layout()
  return grid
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
  form.addEventListener('submit', async e => {
    e.preventDefault()
    const button = form.querySelector('button')!
    for (const el of form.querySelectorAll('.field-error')) el.textContent = ''
    status.textContent = 'Skickar…'
    status.dataset.state = 'pending'
    button.disabled = true
    try {
      const body = Object.fromEntries(new FormData(form))
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (res.status === 202) {
        form.reset()
        status.textContent = 'Tack! Meddelandet har kommit fram, jag svarar så snart jag kan.'
        status.dataset.state = 'ok'
      } else if (res.status === 400) {
        const problem = await res.json()
        for (const [field, msgs] of Object.entries<string[]>(problem.errors ?? {})) {
          const slot = form.querySelector(`[data-error-for="${field}"]`)
          if (slot) slot.textContent = msgs.join(' ')
        }
        status.textContent = 'Kolla fälten ovan.'
        status.dataset.state = 'error'
      } else if (res.status === 429) {
        status.textContent = 'Du har skickat många meddelanden på kort tid. Vänta en stund eller mejla mig direkt.'
        status.dataset.state = 'error'
      } else {
        throw new Error(String(res.status))
      }
    } catch {
      status.textContent = 'Något gick fel. Mejla mig direkt istället.'
      status.dataset.state = 'error'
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
