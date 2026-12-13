import { useState, useEffect } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import {
  ACCENT_PALETTE,
  DEFAULT_ACCENT,
  usePreferences,
} from '@/providers/PreferencesProvider'
import { useProjects } from '@/features/projects/ProjectProvider'
import { PageHeader, SectionHeading } from '@/app-shell'
import { Field, Input, SegmentedControl, Switch, Button, Card, Dialog, Badge } from '@/components/ui'
import { LanguageSelect } from '@/components/LanguageSelect'
import { ScrollReveal } from '@/components/spatial'
import { useToast } from '@/providers/ToastProvider'
import { useMotionEnabled } from '@/lib/motion'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/cn'
import { Check, RotateCcw, Trash, RefreshCw, User, Crown } from 'lucide-react'
import { deleteAccount, getAuthToken, getSubscription, type Subscription } from '@/lib/api'
import { useNavigate } from 'react-router-dom'

const THEME_OPTIONS = [
  { value: 'light' as const, label: 'Light' },
  { value: 'dark' as const, label: 'Dark' },
  { value: 'system' as const, label: 'System' },
]

const VIEW_OPTIONS = [
  { value: 'grid' as const, label: 'Grid' },
  { value: 'list' as const, label: 'List' },
]

export function SettingsPage() {
  usePageTitle('Settings')
  const {
    preferences,
    setTheme,
    setAccent,
    resetAccent,
    setReduceMotion,
    setDisplayName,
    setDefaultProjectView,
  } = usePreferences()
  const { projects, deleteProject } = useProjects()
  const { toast } = useToast()
  const motionEnabled = useMotionEnabled()
  const { t } = useI18n()
  const navigate = useNavigate()

  const [displayNameInput, setDisplayNameInput] = useState(preferences.displayName)
  const [resetDialogOpen, setResetDialogOpen] = useState(false)
  const [subscription, setSubscription] = useState<Subscription | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deletePassword, setDeletePassword] = useState('')

  useEffect(() => {
    async function loadSubscription() {
      try {
        const sub = await getSubscription()
        setSubscription(sub)
      } catch {
        // Ignore errors if not logged in
      }
    }
    loadSubscription()
  }, [])

  const handleDisplayNameSave = () => {
    setDisplayName(displayNameInput)
    toast('Display name updated', { tone: 'success' })
  }

  const defaultAccentName =
    ACCENT_PALETTE.find((option) => option.id === DEFAULT_ACCENT)?.name ?? 'default'

  const handleResetData = () => {
    [...projects].forEach((p) => deleteProject(p.id))
    localStorage.removeItem('motive:projects:v1')
    window.location.reload()
  }

  const handleDeleteAccount = async () => {
    try {
      await deleteAccount(deletePassword)
      localStorage.clear() // projects, keys and tokens kept in this browser go too
      window.location.assign('/')
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not delete the account', { tone: 'danger' })
    }
  }

  return (
    <div className="max-w-2xl mx-auto">
      <PageHeader
        eyebrow="Preferences"
        title="Settings"
        description="Customize your Motive experience."
      />

      <ScrollReveal>
        <SectionHeading label="Profile" title="Display name" />
        <Card tone="card" className="p-6 mb-8">
          <Field
            id="display-name"
            label="Your name"
            hint="Shown in the dashboard greeting"
            optional
          >
            {({ describedBy }) => (
              <div className="flex gap-3">
                <Input
                  id="display-name"
                  value={displayNameInput}
                  onChange={(e) => setDisplayNameInput(e.target.value)}
                  placeholder="Enter your name"
                  aria-describedby={describedBy}
                  className="flex-1"
                />
                <Button onClick={handleDisplayNameSave} disabled={displayNameInput === preferences.displayName}>
                  Save
                </Button>
              </div>
            )}
          </Field>
        </Card>
      </ScrollReveal>

      <ScrollReveal delay={0.02}>
        <SectionHeading label="Subscription" title="Your plan" />
        <Card tone="card" className="p-6 mb-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {subscription?.plan.name === 'pro' ? (
                <Crown className="w-5 h-5 text-yellow-500" />
              ) : (
                <User className="w-5 h-5 text-gray-400" />
              )}
              <div>
                <div className="font-semibold">
                  {subscription?.plan.display_name || t('freePlan')}
                </div>
                <div className="text-sm text-gray-600">
                  {subscription?.status === 'active' ? t('active') : t('freePlan')}
                </div>
              </div>
            </div>
            <Button
              variant="ghost"
              onClick={() => navigate('/app/pricing')}
              className="text-sm"
            >
              {subscription?.plan.name === 'pro' ? t('manage') : t('upgradeToPro')}
            </Button>
          </div>
        </Card>
      </ScrollReveal>

      <ScrollReveal delay={0.04}>
        <SectionHeading
          label="Appearance"
          title="Theme & motion"
          actions={
            <Badge tone={motionEnabled ? 'accent' : 'neutral'} dot>
              {motionEnabled ? 'Motion active' : 'Motion reduced'}
            </Badge>
          }
        />
        <Card tone="card" className="p-6 mb-8 space-y-6">
          <SegmentedControl
            label="Color scheme"
            value={preferences.theme}
            options={THEME_OPTIONS}
            onChange={setTheme}
          />

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p id="accent-color-label" className="text-sm font-medium text-ink-strong">
                  Accent color
                </p>
                <p className="text-xs text-ink-muted">
                  Applies immediately across navigation, primary actions, and active studio markers.
                </p>
              </div>
              {preferences.accent !== DEFAULT_ACCENT && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    resetAccent()
                    toast(`Accent restored to ${defaultAccentName}`, { tone: 'success' })
                  }}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Reset to default
                </Button>
              )}
            </div>

            <div
              role="radiogroup"
              aria-labelledby="accent-color-label"
              className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            >
              {ACCENT_PALETTE.map((option) => {
                const isSelected = preferences.accent === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setAccent(option.id)}
                    className={cn(
                      'flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                      isSelected
                        ? 'border-accent bg-accent-surface text-ink-strong'
                        : 'border-line bg-panel/40 hover:border-line-strong hover:bg-panel/80 text-ink',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="size-6 shrink-0 rounded-md border border-line-strong/60 flex items-center justify-center"
                      style={{ backgroundColor: option.hex }}
                    >
                      {isSelected && <Check className="size-3.5 text-white drop-shadow-xs" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-sm font-medium text-ink-strong">
                        <span className="truncate">{option.name}</span>
                        {isSelected && (
                          <span className="font-mono text-[0.625rem] uppercase tracking-wider text-accent-ink">
                            Active
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-xs text-ink-muted">
                        {option.description}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <Switch
            checked={preferences.reduceMotion}
            onChange={setReduceMotion}
            label="Reduce motion"
            description="Disable animations, parallax depth, and 3D continuous motion"
          />

          <div className="space-y-3">
            <div>
              <p className="text-sm font-medium text-ink-strong">{t('language')}</p>
              <p className="text-xs text-ink-muted">{t('languageHint')}</p>
            </div>
            <LanguageSelect />
          </div>
        </Card>
      </ScrollReveal>

      <ScrollReveal delay={0.08}>
        <SectionHeading label="Projects" title="Default view" />
        <Card tone="card" className="p-6 mb-8">
          <SegmentedControl
            label="Project list layout"
            value={preferences.defaultProjectView}
            options={VIEW_OPTIONS}
            onChange={setDefaultProjectView}
          />
        </Card>
      </ScrollReveal>

      <ScrollReveal delay={0.1}>
        <SectionHeading label="Account" title="Account" />
        <Card tone="panel" className="p-6 mb-8">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 bg-sunken rounded-full flex items-center justify-center shrink-0">
              <User className="w-6 h-6 text-ink-muted" />
            </div>
            <div className="flex-1">
              <h3 className="text-ink-strong font-medium mb-1">Not connected yet</h3>
              <p className="text-ink-muted text-sm">
                Account sync is coming soon. Your preferences are stored locally in your browser.
              </p>
            </div>
          </div>
        </Card>
      </ScrollReveal>

      <ScrollReveal delay={0.12}>
        <SectionHeading label="Data" title="Data management" />
        <Card tone="panel" className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-ink-strong font-medium mb-1">Reset sample data</h3>
              <p className="text-ink-muted text-sm">
                Restore the original demo projects. This will delete all your current projects.
              </p>
            </div>
            <Button
              variant="danger"
              size="sm"
              onClick={() => setResetDialogOpen(true)}
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              Reset
            </Button>
          </div>
        </Card>
      </ScrollReveal>

      {getAuthToken() && (
        <ScrollReveal delay={0.15}>
          <SectionHeading label="Account" title="Delete account" />
          <Card tone="panel" className="p-6 mb-8">
            <p className="text-ink-muted text-sm mb-4">
              Permanently deletes your account, projects, files, tasks and subscription from our server, and clears what
              this browser stores for Motive. This cannot be undone.
            </p>
            {deleting ? (
              <div className="flex gap-3">
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Confirm with your password"
                  aria-label="Password"
                  className="flex-1"
                />
                <Button variant="secondary" onClick={() => setDeleting(false)}>
                  Cancel
                </Button>
                <Button variant="danger" onClick={handleDeleteAccount} disabled={!deletePassword}>
                  <Trash className="w-4 h-4" aria-hidden="true" />
                  Delete forever
                </Button>
              </div>
            ) : (
              <Button variant="danger" size="sm" onClick={() => setDeleting(true)}>
                <Trash className="w-4 h-4" aria-hidden="true" />
                Delete my account
              </Button>
            )}
          </Card>
        </ScrollReveal>
      )}

      <Dialog
        open={resetDialogOpen}
        onClose={() => setResetDialogOpen(false)}
        title="Reset sample data?"
        description="This will delete all your current projects and restore the original demo data. This action cannot be undone."
        size="md"
        footer={
          <div className="flex items-center justify-end gap-3">
            <Button variant="secondary" onClick={() => setResetDialogOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleResetData}>
              <Trash className="w-4 h-4" aria-hidden="true" />
              Reset data
            </Button>
          </div>
        }
      />
    </div>
  )
}
