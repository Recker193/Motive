import { useState } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { usePreferences } from '@/providers/PreferencesProvider'
import { useProjects } from '@/features/projects/ProjectProvider'
import { PageHeader, SectionHeading } from '@/app-shell'
import { Field, Input, SegmentedControl, Switch, Button, Card, Dialog } from '@/components/ui'
import { useToast } from '@/providers/ToastProvider'
import { Trash, RefreshCw, User } from 'lucide-react'

const THEME_OPTIONS = [
  { value: 'light' as const, label: 'Light' },
  { value: 'dark' as const, label: 'Dark' },
  { value: 'system' as const, label: 'System' },
]

const ACCENT_OPTIONS = [
  { value: 'tangerine' as const, label: 'Tangerine' },
  { value: 'wood' as const, label: 'Wood' },
  { value: 'sage' as const, label: 'Sage' },
]

const VIEW_OPTIONS = [
  { value: 'grid' as const, label: 'Grid' },
  { value: 'list' as const, label: 'List' },
]

export function SettingsPage() {
  usePageTitle('Settings')
  const { preferences, setTheme, setAccent, setReduceMotion, setDisplayName, setDefaultProjectView } = usePreferences()
  const { projects, deleteProject } = useProjects()
  const { toast } = useToast()

  const [displayNameInput, setDisplayNameInput] = useState(preferences.displayName)
  const [resetDialogOpen, setResetDialogOpen] = useState(false)

  const handleDisplayNameSave = () => {
    setDisplayName(displayNameInput)
    toast('Display name updated', { tone: 'success' })
  }

  const handleResetData = () => {
    // Delete all projects
    [...projects].forEach((p) => deleteProject(p.id))
    // This will trigger reseeding in ProjectProvider
    localStorage.removeItem('motive:projects:v1')
    // Reload to reseed
    window.location.reload()
  }

  return (
    <div className="max-w-2xl mx-auto">
      <PageHeader
        title="Settings"
        description="Customize your Motive experience."
      />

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

      <SectionHeading label="Appearance" title="Theme" />
      <Card tone="card" className="p-6 mb-8 space-y-6">
        <SegmentedControl
          label="Color scheme"
          value={preferences.theme}
          options={THEME_OPTIONS}
          onChange={setTheme}
        />

        <SegmentedControl
          label="Accent color"
          value={preferences.accent}
          options={ACCENT_OPTIONS}
          onChange={setAccent}
        />

        <Switch
          checked={preferences.reduceMotion}
          onChange={setReduceMotion}
          label="Reduce motion"
          description="Disable animations and transitions"
        />
      </Card>

      <SectionHeading label="Projects" title="Default view" />
      <Card tone="card" className="p-6 mb-8">
        <SegmentedControl
          label="Project list layout"
          value={preferences.defaultProjectView}
          options={VIEW_OPTIONS}
          onChange={setDefaultProjectView}
        />
      </Card>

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
            <RefreshCw className="w-4 h-4 mr-2" />
            Reset
          </Button>
        </div>
      </Card>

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
              <Trash className="w-4 h-4 mr-2" />
              Reset data
            </Button>
          </div>
        }
      />
    </div>
  )
}
