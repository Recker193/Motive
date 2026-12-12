import { useState } from 'react'
import { Field, Input, Textarea } from '@/components/ui'
import { TEMPLATES } from './templates'
import type { ProjectTemplate } from './types'

interface CreateProjectFormProps {
  initialTemplate?: ProjectTemplate
  onSubmit: (data: { name: string, description: string, template: ProjectTemplate }) => void
  onCancel: () => void
  submitLabel?: string
}

export function CreateProjectForm({
  initialTemplate = 'blank',
  onSubmit,
  onCancel,
  submitLabel = 'Create project',
}: CreateProjectFormProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [template, setTemplate] = useState<ProjectTemplate>(initialTemplate)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName || trimmedName.length > 80) return
    onSubmit({
      name: trimmedName,
      description: description.trim(),
      template,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Field
        id="project-name"
        label="Project name"
        hint="Required, max 80 characters"
        optional={false}
      >
        {({ describedBy, invalid }) => (
          <Input
            id="project-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="My awesome project"
            aria-describedby={describedBy}
            invalid={invalid}
            maxLength={80}
            required
          />
        )}
      </Field>

      <Field
        id="project-description"
        label="Description"
        hint="Optional"
        optional
      >
        {({ describedBy }) => (
          <Textarea
            id="project-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What's this project about?"
            aria-describedby={describedBy}
            rows={3}
          />
        )}
      </Field>

      <fieldset>
        <legend className="text-ink-strong font-medium mb-3">Template</legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {TEMPLATES.map((t) => {
            const Icon = t.icon
            const isSelected = template === t.value
            return (
              <label
                key={t.value}
                className={`
                  relative flex items-start gap-3 p-4 rounded-card border cursor-pointer transition-colors
                  ${isSelected
                    ? 'border-accent bg-accent/5'
                    : 'border-line bg-card hover:border-line-strong'
                  }
                `}
              >
                <input
                  type="radio"
                  name="template"
                  value={t.value}
                  checked={isSelected}
                  onChange={(e) => setTemplate(e.target.value as ProjectTemplate)}
                  className="sr-only"
                />
                <div className={`
                  w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5
                  ${isSelected ? 'border-accent' : 'border-line'}
                `}>
                  {isSelected && (
                    <div className="w-2.5 h-2.5 rounded-full bg-accent" />
                  )}
                </div>
                <Icon className={`w-5 h-5 ${isSelected ? 'text-accent-ink' : 'text-ink-muted'}`} />
                <div>
                  <p className={`font-medium ${isSelected ? 'text-accent-ink' : 'text-ink'}`}>
                    {t.label}
                  </p>
                  <p className="text-sm text-ink-muted">{t.description}</p>
                </div>
              </label>
            )
          })}
        </div>
      </fieldset>

      <div className="flex items-center justify-end gap-3 pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 text-ink hover:text-ink-strong transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!name.trim()}
          className="px-4 py-2 bg-accent text-accent-contrast rounded-md hover:bg-accent-strong disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
