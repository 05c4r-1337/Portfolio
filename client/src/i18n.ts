// Interface text in Swedish and English. The content itself (projects, about, ...)
// comes from the API, one JSON file per language.
//
// index.html holds the Swedish text for the first paint. Elements marked with
// data-i18n (text) or data-i18n-label (aria-label) are filled in from here.

export type Lang = 'sv' | 'en'

const sv = {
  title: 'Portfölj',
  description: 'Oscar Johansson, systemutvecklare i Borås. C#, .NET, backend och AI.',
  toTop: 'Till toppen',
  switchLang: 'Switch to English',
  navProjects: 'Projekt',
  navAbout: 'Om mig',
  navContact: 'Kontakt',
  seeProjects: 'Se projekten',
  contactMe: 'Kontakta mig',
  trick: 'Klicka för ett trick, eller dra i drönaren',
  projects: 'Projekt',
  projectsIntro: 'Egna projekt, examensarbete, uppdrag och kursuppgifter.',
  filterLabel: 'Filtrera projekt',
  all: 'Alla',
  source: 'Källkod på GitHub',
  about: 'Om mig',
  contact: 'Hör av dig.',
  contactBefore: 'Jag söker juniora roller inom C#/.NET, fullstack och AI i Borås och Göteborg, och är också intresserad av distansarbete. Mejla',
  contactAfter: 'eller skriv här.',
  name: 'Namn',
  email: 'E-post',
  message: 'Meddelande',
  send: 'Skicka',
  sending: 'Skickar…',
  sent: 'Tack! Meddelandet har kommit fram, jag svarar så snart jag kan.',
  checkFields: 'Kolla fälten ovan.',
  tooMany: 'Du har skickat många meddelanden på kort tid. Vänta en stund eller mejla mig direkt.',
  sendFailed: 'Något gick fel. Mejla mig direkt istället.',
  loadFailed: 'Kunde inte hämta innehållet just nu. Försök igen om en stund.',
}

export type Key = keyof typeof sv

const en: Record<Key, string> = {
  title: 'Portfolio',
  description: 'Oscar Johansson, software developer in Borås, Sweden. C#, .NET, backend and AI.',
  toTop: 'To the top',
  switchLang: 'Byt till svenska',
  navProjects: 'Projects',
  navAbout: 'About',
  navContact: 'Contact',
  seeProjects: 'See my projects',
  contactMe: 'Contact me',
  trick: 'Click for a trick, or drag the drone',
  projects: 'Projects',
  projectsIntro: 'Personal projects, degree project, client work and coursework.',
  filterLabel: 'Filter projects',
  all: 'All',
  source: 'Source on GitHub',
  about: 'About me',
  contact: 'Get in touch.',
  contactBefore: "I'm looking for junior roles in C#/.NET, full-stack and AI in Borås and Gothenburg, and I'm also interested in remote work. Email",
  contactAfter: 'or write here.',
  name: 'Name',
  email: 'Email',
  message: 'Message',
  send: 'Send',
  sending: 'Sending…',
  sent: "Thanks! Your message has arrived, I'll reply as soon as I can.",
  checkFields: 'Check the fields above.',
  tooMany: 'You have sent a lot of messages in a short time. Wait a while or email me directly.',
  sendFailed: 'Something went wrong. Email me directly instead.',
  loadFailed: "Couldn't load the content right now. Try again in a moment.",
}

const STRINGS: Record<Lang, Record<Key, string>> = { sv, en }

let current: Lang = 'sv'

export const lang = () => current
export const otherLang = (): Lang => (current === 'sv' ? 'en' : 'sv')
export const t = (key: Key) => STRINGS[current][key]

const isLang = (s: string | null): s is Lang => s === 'sv' || s === 'en'

/** The site always opens in Swedish, unless the address says ?lang=en. */
export function initialLang(): Lang {
  const fromUrl = new URLSearchParams(location.search).get('lang')
  return isLang(fromUrl) ? fromUrl : 'sv'
}

/** Puts the language in the address, so a reload or a copied link opens in the same one. */
export function langToUrl() {
  const url = new URL(location.href)
  if (current === 'sv') url.searchParams.delete('lang')
  else url.searchParams.set('lang', current)
  history.replaceState(history.state, '', url)
}

/** Switches the interface text on the page. */
export function applyLang(next: Lang) {
  current = next
  document.documentElement.lang = next
  document.title = `Oscar Johansson · ${t('title')}`
  document.querySelector('meta[name=description]')!.setAttribute('content', t('description'))
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) el.textContent = t(el.dataset.i18n as Key)
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n-label]')) el.setAttribute('aria-label', t(el.dataset.i18nLabel as Key))
  const toggle = document.querySelector<HTMLElement>('#lang')!
  toggle.textContent = otherLang().toUpperCase()
  toggle.lang = otherLang()
}
