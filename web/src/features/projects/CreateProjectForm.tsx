import { useState } from 'react'
import { motion } from 'motion/react'
import { Button, Field, Input, Textarea } from '@/components/ui'
import { MOTION_SPRING_SNAPPY, useMotionEnabled } from '@/lib/motion'
import { TEMPLATES } from './templates'
import type { ProjectTemplate } from './types'

interface CreateProjectFormProps {
  initialTemplate?: ProjectTemplate
  onSubmit: (data: { name: string; description: string; template: ProjectTemplate }) => void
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
  const motionEnabled = useMotionEnabled()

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
                  relative flex items-start gap-3 p-4 rounded-card border cursor-pointer transition duration-200
                  focus-within:ring-2 focus-within:ring-accent-ink/70
                  ${isSelected
                    ? 'border-accent bg-accent/6 shadow-soft'
                    : 'border-line bg-card hover:-translate-y-px hover:border-line-strong hover:shadow-soft'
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
                <div
                  className={`
                    w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 transition-colors
                    ${isSelected ? 'border-accent' : 'border-line-strong'}
                  `}
                >
                  {isSelected && (
                    <motion.div
                      initial={motionEnabled ? { scale: 0 } : false}
                      animate={{ scale: 1 }}
                      transition={MOTION_SPRING_SNAPPY}
                      className="w-2.5 h-2.5 rounded-full bg-accent"
                    />
                  )}
                </div>
                <Icon className={`w-5 h-5 transition-colors ${isSelected ? 'text-accent-ink' : 'text-ink-muted'}`} />
                <div>
                  <p className={`font-medium ${isSelected ? 'text-accent-ink' : 'text-ink-strong'}`}>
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
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" disabled={!name.trim()}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}
