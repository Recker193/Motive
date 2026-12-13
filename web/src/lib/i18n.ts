import { useSyncExternalStore } from 'react'

/**
 * Lightweight interface language for the workspace shell.
 *
 * This is the i18n commit from `feat/rust-local-app` re-based onto the current
 * app (that branch still edited the old frontend scaffold). Add a key to `en`
 * first; other languages fall back to it when a key is missing. The shell and
 * the language control are translated so far; studio screens stay English
 * until each one moves to `t()`.
 */
const en = {
  language: 'Language',
  languageHint: 'Interface language. Applies immediately and is remembered in this browser.',
  mainNavigation: 'Main navigation',
  mobileNavigation: 'Mobile navigation',
  openMenu: 'Open menu',
  closeMenu: 'Close menu',
  workspace: 'Atelier Workspace',
  localStudio: 'Local studio',
  saved: 'Preferences & drafts saved',
  overview: 'Motive Overview',
  navStudio: 'Studio',
  navDashboard: 'Dashboard',
  navProjects: 'Projects',
  navCreate: 'Create',
  navCreativeSuite: 'Creative suite',
  navProduction: 'Production',
  navMedia: 'Media Library',
  navScripts: 'Scripts',
  navTimeline: 'Timeline',
  navSettings: 'Settings',
  navPricing: 'Pricing',
  currentPlan: 'Current plan',
  freePlan: 'Free',
  proPlan: 'Pro',
  upgradeToPro: 'Upgrade to Pro',
  cancelSubscription: 'Cancel subscription',
  subscription: 'Subscription',
  plans: 'Plans',
  monthly: 'monthly',
  perMonth: '/month',
  features: 'Features',
  startFreeTrial: 'Start free trial',
  getPro: 'Get Pro',
  cancelConfirm: 'Are you sure you want to cancel your subscription?',
  upgradeRequired: 'Upgrade required',
  upgradeRequiredMessage: 'This feature requires a Pro subscription.',
  projectLimitReached: 'Project limit reached',
  projectLimitReachedMessage: 'Free users can create up to 5 projects. Upgrade to Pro for unlimited projects.',
  active: 'Active',
  manage: 'Manage',
}

export type I18nKey = keyof typeof en

export const LANGS = {
  en: 'English',
  ro: 'Română',
  fr: 'Français',
  de: 'Deutsch',
  es: 'Español',
  it: 'Italiano',
} as const

export type Lang = keyof typeof LANGS

const dict: Record<Lang, Partial<Record<I18nKey, string>>> = {
  en,
  ro: {
    language: 'Limbă',
    languageHint: 'Limba interfeței. Se aplică imediat și este reținută în acest browser.',
    mainNavigation: 'Navigare principală',
    mobileNavigation: 'Navigare mobilă',
    openMenu: 'Deschide meniul',
    closeMenu: 'Închide meniul',
    workspace: 'Spațiu de lucru Atelier',
    localStudio: 'Studio local',
    saved: 'Preferințe și schițe salvate',
    overview: 'Prezentare Motive',
    navStudio: 'Studio',
    navDashboard: 'Panou',
    navProjects: 'Proiecte',
    navCreate: 'Creează',
    navCreativeSuite: 'Suita creativă',
    navProduction: 'Producție',
    navMedia: 'Bibliotecă media',
    navScripts: 'Scenarii',
    navTimeline: 'Cronologie',
    navSettings: 'Setări',
  },
  fr: {
    language: 'Langue',
    languageHint: "Langue de l'interface. S'applique immédiatement et est mémorisée dans ce navigateur.",
    mainNavigation: 'Navigation principale',
    mobileNavigation: 'Navigation mobile',
    openMenu: 'Ouvrir le menu',
    closeMenu: 'Fermer le menu',
    workspace: 'Espace de travail Atelier',
    localStudio: 'Studio local',
    saved: 'Préférences et brouillons enregistrés',
    overview: 'Aperçu de Motive',
    navStudio: 'Studio',
    navDashboard: 'Tableau de bord',
    navProjects: 'Projets',
    navCreate: 'Créer',
    navCreativeSuite: 'Suite créative',
    navProduction: 'Production',
    navMedia: 'Médiathèque',
    navScripts: 'Scénarios',
    navTimeline: 'Chronologie',
    navSettings: 'Paramètres',
  },
  de: {
    language: 'Sprache',
    languageHint: 'Sprache der Oberfläche. Gilt sofort und wird in diesem Browser gespeichert.',
    mainNavigation: 'Hauptnavigation',
    mobileNavigation: 'Mobile Navigation',
    openMenu: 'Menü öffnen',
    closeMenu: 'Menü schließen',
    workspace: 'Atelier-Arbeitsbereich',
    localStudio: 'Lokales Studio',
    saved: 'Einstellungen und Entwürfe gespeichert',
    overview: 'Motive-Übersicht',
    navStudio: 'Studio',
    navDashboard: 'Übersicht',
    navProjects: 'Projekte',
    navCreate: 'Erstellen',
    navCreativeSuite: 'Kreativ-Suite',
    navProduction: 'Produktion',
    navMedia: 'Medienbibliothek',
    navScripts: 'Skripte',
    navTimeline: 'Zeitleiste',
    navSettings: 'Einstellungen',
  },
  es: {
    language: 'Idioma',
    languageHint: 'Idioma de la interfaz. Se aplica al instante y se recuerda en este navegador.',
    mainNavigation: 'Navegación principal',
    mobileNavigation: 'Navegación móvil',
    openMenu: 'Abrir menú',
    closeMenu: 'Cerrar menú',
    workspace: 'Espacio de trabajo Atelier',
    localStudio: 'Estudio local',
    saved: 'Preferencias y borradores guardados',
    overview: 'Vista general de Motive',
    navStudio: 'Estudio',
    navDashboard: 'Panel',
    navProjects: 'Proyectos',
    navCreate: 'Crear',
    navCreativeSuite: 'Suite creativa',
    navProduction: 'Producción',
    navMedia: 'Biblioteca multimedia',
    navScripts: 'Guiones',
    navTimeline: 'Línea de tiempo',
    navSettings: 'Ajustes',
  },
  it: {
    language: 'Lingua',
    languageHint: "Lingua dell'interfaccia. Si applica subito e viene ricordata in questo browser.",
    mainNavigation: 'Navigazione principale',
    mobileNavigation: 'Navigazione mobile',
    openMenu: 'Apri menu',
    closeMenu: 'Chiudi menu',
    workspace: 'Spazio di lavoro Atelier',
    localStudio: 'Studio locale',
    saved: 'Preferenze e bozze salvate',
    overview: 'Panoramica di Motive',
    navStudio: 'Studio',
    navDashboard: 'Pannello',
    navProjects: 'Progetti',
    navCreate: 'Crea',
    navCreativeSuite: 'Suite creativa',
    navProduction: 'Produzione',
    navMedia: 'Libreria multimediale',
    navScripts: 'Sceneggiature',
    navTimeline: 'Cronologia',
    navSettings: 'Impostazioni',
  },
}

const STORAGE_KEY = 'motive:lang:v1'

// `in` would also accept prototype keys such as "toString"; only own keys are languages.
const isLang = (value: string | null): value is Lang =>
  !!value && Object.prototype.hasOwnProperty.call(LANGS, value)

function readStoredLang(): Lang | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return isLang(saved) ? saved : null
  } catch {
    // storage blocked: fall back to the browser language
    return null
  }
}

function initialLang(): Lang {
  const stored = readStoredLang()
  if (stored) return stored
  const fromBrowser = typeof navigator === 'undefined' ? '' : navigator.language.slice(0, 2)
  return isLang(fromBrowser) ? fromBrowser : 'en'
}

let current: Lang = initialLang()
const subscribers = new Set<() => void>()

if (typeof document !== 'undefined') {
  document.documentElement.lang = current
}

export function setLang(lang: Lang): void {
  current = lang
  try {
    localStorage.setItem(STORAGE_KEY, lang)
  } catch {
    // storage blocked: the choice only lasts for this page view
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = lang
  }
  subscribers.forEach((notify) => notify())
}

function subscribe(notify: () => void): () => void {
  subscribers.add(notify)
  return () => void subscribers.delete(notify)
}

export function useI18n() {
  const lang = useSyncExternalStore(subscribe, () => current)
  return { lang, t: (key: I18nKey) => dict[lang][key] ?? en[key] }
}
