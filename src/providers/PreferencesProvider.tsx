import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

const STORAGE_KEY = 'motive:preferences:v1'

type Theme = 'light' | 'dark' | 'system'
type Accent = 'tangerine' | 'wood' | 'sage'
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
  setReduceMotion: (reduceMotion: boolean) => void
  setDisplayName: (displayName: string) => void
  setDefaultProjectView: (view: ProjectView) => void
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null)

const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  accent: 'tangerine',
  reduceMotion: false,
  displayName: '',
  defaultProjectView: 'grid',
}

function resolveTheme(theme: Theme): 'light' | 'dark' {
  if (theme !== 'system') return theme
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function loadPreferences(): Preferences {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      return { ...DEFAULT_PREFERENCES, ...JSON.parse(stored) }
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
