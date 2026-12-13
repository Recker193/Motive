import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

const STORAGE_KEY = 'motive:preferences:v1'

export type Theme = 'light' | 'dark' | 'system'

export type Accent =
  | 'tangerine'
  | 'vermilion'
  | 'copper'
  | 'ochre'
  | 'forest'
  | 'teal'
  | 'cobalt'
  | 'berry'
  | 'violet'

export interface AccentOption {
  id: Accent
  name: string
  description: string
  hex: string
}

export const ACCENT_PALETTE: AccentOption[] = [
  { id: 'tangerine', name: 'Tangerine', description: 'Warm amber alternative', hex: '#FFAD00' },
  { id: 'vermilion', name: 'Vermilion', description: 'Motive default red-orange', hex: '#D94B35' },
  { id: 'copper', name: 'Copper', description: 'Burnt orange', hex: '#B9673C' },
  { id: 'ochre', name: 'Ochre', description: 'Warm golden yellow', hex: '#B58A32' },
  { id: 'forest', name: 'Forest', description: 'Deep green', hex: '#47765A' },
  { id: 'teal', name: 'Teal', description: 'Muted blue-green', hex: '#367F7A' },
  { id: 'cobalt', name: 'Cobalt', description: 'Strong blue', hex: '#4169A1' },
  { id: 'berry', name: 'Berry', description: 'Deep red', hex: '#994E68' },
  { id: 'violet', name: 'Violet', description: 'Restrained purple', hex: '#7962A6' },
]

export const DEFAULT_ACCENT: Accent = 'vermilion'

type ProjectView = 'grid' | 'list'

interface Preferences {
  theme: Theme
  accent: Accent
  reduceMotion: boolean
  displayName: string
  defaultProjectView: ProjectView
}

interface PreferencesContextValue {
  preferences: Preferences
  setTheme: (theme: Theme) => void
  setAccent: (accent: Accent) => void
  resetAccent: () => void
  setReduceMotion: (reduceMotion: boolean) => void
  setDisplayName: (displayName: string) => void
  setDefaultProjectView: (view: ProjectView) => void
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null)

const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  accent: DEFAULT_ACCENT,
  reduceMotion: false,
  displayName: '',
  defaultProjectView: 'grid',
}

const VALID_ACCENTS = new Set<string>(ACCENT_PALETTE.map((a) => a.id))

function normalizeAccent(value: unknown): Accent {
  if (typeof value === 'string' && VALID_ACCENTS.has(value)) {
    return value as Accent
  }
  if (value === 'wood') return 'copper'
  if (value === 'sage') return 'forest'
  return DEFAULT_ACCENT
}

function resolveTheme(theme: Theme): 'light' | 'dark' {
  if (theme !== 'system') return theme
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function loadPreferences(): Preferences {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<Preferences>
      return {
        ...DEFAULT_PREFERENCES,
        ...parsed,
        accent: normalizeAccent(parsed.accent),
      }
    }
  } catch {
    // Ignore parse errors
  }
  return DEFAULT_PREFERENCES
}

function savePreferences(preferences: Preferences) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences))
  } catch {
    // Ignore write errors
  }
}

function applyAttributes(preferences: Preferences) {
  const html = document.documentElement
  const resolvedTheme = resolveTheme(preferences.theme)

  html.setAttribute('data-theme', resolvedTheme)
  html.setAttribute('data-accent', preferences.accent)

  if (preferences.reduceMotion) {
    html.setAttribute('data-motion', 'reduced')
  } else {
    html.removeAttribute('data-motion')
  }

  html.style.colorScheme = resolvedTheme
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>(() => {
    const prefs = loadPreferences()
    applyAttributes(prefs)
    return prefs
  })

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')

    const handleChange = () => {
      applyAttributes(preferences)
    }

    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [preferences])

  const setTheme = (theme: Theme) => {
    const updated = { ...preferences, theme }
    setPreferences(updated)
    savePreferences(updated)
    applyAttributes(updated)
  }

  const setAccent = (accent: Accent) => {
    const updated = { ...preferences, accent }
    setPreferences(updated)
    savePreferences(updated)
    applyAttributes(updated)
  }

  const resetAccent = () => {
    setAccent(DEFAULT_ACCENT)
  }

  const setReduceMotion = (reduceMotion: boolean) => {
    const updated = { ...preferences, reduceMotion }
    setPreferences(updated)
    savePreferences(updated)
    applyAttributes(updated)
  }

  const setDisplayName = (displayName: string) => {
    const updated = { ...preferences, displayName }
    setPreferences(updated)
    savePreferences(updated)
  }

  const setDefaultProjectView = (defaultProjectView: ProjectView) => {
    const updated = { ...preferences, defaultProjectView }
    setPreferences(updated)
    savePreferences(updated)
  }

  return (
    <PreferencesContext.Provider
      value={{
        preferences,
        setTheme,
        setAccent,
        resetAccent,
        setReduceMotion,
        setDisplayName,
        setDefaultProjectView,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  )
}

export function usePreferences() {
  const context = useContext(PreferencesContext)
  if (!context) {
    throw new Error('usePreferences must be used within PreferencesProvider')
  }
  return context
}
