import { BookOpen, Clapperboard, FileText, Mic, Radio } from 'lucide-react'
import type { ProjectTemplate } from './types'

export interface TemplateMetadata {
  value: ProjectTemplate
  label: string
  icon: React.ComponentType<{ className?: string }>
  description: string
}

export const TEMPLATES: readonly TemplateMetadata[] = [
  {
    value: 'blank',
    label: 'Blank',
    icon: FileText,
    description: 'Start from scratch',
  },
  {
    value: 'video',
    label: 'Video',
    icon: Clapperboard,
    description: 'YouTube, Vimeo, or social video',
  },
  {
    value: 'podcast',
    label: 'Podcast',
    icon: Mic,
    description: 'Audio series or episodes',
  },
  {
    value: 'article',
    label: 'Article',
    icon: BookOpen,
    description: 'Blog posts, essays, documentation',
  },
  {
    value: 'social',
    label: 'Social',
    icon: Radio,
    description: 'Twitter threads, LinkedIn posts',
  },
] as const

export function getTemplate(value: ProjectTemplate): TemplateMetadata {
  return TEMPLATES.find((t) => t.value === value) ?? TEMPLATES[0]
}
