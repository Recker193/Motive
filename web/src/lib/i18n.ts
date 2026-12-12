import { useSyncExternalStore } from 'react'

// Add a key to `en` first; other languages fall back to it when a key is missing.
const en = {
  tagline: 'Frontend foundation scaffold. Application shell arrives in the next issue.',
  language: 'Language',
  plugins: 'Integrations',
  noPlugins: 'No integrations registered. Add plugins.json to the engine.',
  pluginsError: 'Engine not reachable.',
}
type Key = keyof typeof en

export const LANGS = {
  en: 'English',
  ro: 'Română',
  fr: 'Français',
  de: 'Deutsch',
  es: 'Español',
  it: 'Italiano',
} as const
export type Lang = keyof typeof LANGS

const dict: Record<Lang, Partial<Record<Key, string>>> = {
  en,
  ro: { tagline: 'Schelet de bază al interfeței. Structura aplicației vine în următorul task.', language: 'Limbă', plugins: 'Integrări', noPlugins: 'Nicio integrare înregistrată. Adaugă plugins.json în engine.', pluginsError: 'Engine-ul nu poate fi contactat.' },
  fr: { tagline: "Squelette de base de l'interface. La structure de l'application arrive au prochain ticket.", language: 'Langue', plugins: 'Intégrations', noPlugins: 'Aucune intégration enregistrée. Ajoutez plugins.json au moteur.', pluginsError: 'Moteur injoignable.' },
  de: { tagline: 'Grundgerüst der Oberfläche. Die Anwendungsstruktur folgt im nächsten Ticket.', language: 'Sprache', plugins: 'Integrationen', noPlugins: 'Keine Integrationen registriert. Füge plugins.json zur Engine hinzu.', pluginsError: 'Engine nicht erreichbar.' },
  es: { tagline: 'Estructura base de la interfaz. El armazón de la aplicación llega en la siguiente tarea.', language: 'Idioma', plugins: 'Integraciones', noPlugins: 'No hay integraciones registradas. Añade plugins.json al motor.', pluginsError: 'Motor no accesible.' },
  it: { tagline: "Struttura di base dell'interfaccia. La struttura dell'app arriva nel prossimo task.", language: 'Lingua', plugins: 'Integrazioni', noPlugins: 'Nessuna integrazione registrata. Aggiungi plugins.json al motore.', pluginsError: 'Motore non raggiungibile.' },
}

const isLang = (s: string | null): s is Lang => !!s && s in LANGS
const initial = (): Lang => {
  const saved = localStorage.getItem('lang')
  if (isLang(saved)) return saved
  const nav = navigator.language.slice(0, 2)
  return isLang(nav) ? nav : 'en'
}

let current = initial()
const subs = new Set<() => void>()

export function setLang(l: Lang) {
  current = l
  localStorage.setItem('lang', l)
  document.documentElement.lang = l
  subs.forEach((f) => f())
}

export function useI18n() {
  const lang = useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => current,
  )
  return { lang, t: (k: Key) => dict[lang][k] ?? en[k] }
}
