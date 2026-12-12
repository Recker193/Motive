import {
  Bold,
  Clapperboard,
  Heading2,
  Italic,
  List,
  Redo2,
  Save,
  Undo2,
} from 'lucide-react'
import { Button } from '@/components/ui'

export type ScriptFormatAction = 'heading' | 'bold' | 'italic' | 'list' | 'cue'

interface ScriptToolbarProps {
  canUndo: boolean
  canRedo: boolean
  isDirty: boolean
  onUndo: () => void
  onRedo: () => void
  onFormat: (action: ScriptFormatAction) => void
  onSave: () => void
}

export function ScriptToolbar({
  canUndo,
  canRedo,
  isDirty,
  onUndo,
  onRedo,
  onFormat,
  onSave,
}: ScriptToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Script formatting controls"
      className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel/70 px-3 py-2 rounded-t-card"
    >
      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
        >
          <Undo2 className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo (Ctrl+Y)"
        >
          <Redo2 className="size-4" aria-hidden="true" />
        </Button>

        <span className="mx-1 h-4 w-px bg-line" aria-hidden="true" />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onFormat('heading')}
          aria-label="Insert section heading"
          title="Section heading"
        >
          <Heading2 className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline ml-1 text-xs">Section</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onFormat('bold')}
          aria-label="Bold"
          title="Bold"
        >
          <Bold className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onFormat('italic')}
          aria-label="Italic"
          title="Italic"
        >
          <Italic className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onFormat('list')}
          aria-label="Bullet list"
          title="Bullet list"
        >
          <List className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onFormat('cue')}
          aria-label="Insert production cue"
          title="Insert visual/audio cue"
        >
          <Clapperboard className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline ml-1 text-xs">Cue</span>
        </Button>
      </div>

      <div className="flex items-center gap-2">
        <span className="font-mono text-[0.6875rem] text-ink-muted">
          {isDirty ? 'Unsaved local edits' : 'Saved locally'}
        </span>
        <Button
          type="button"
          variant={isDirty ? 'primary' : 'secondary'}
          size="sm"
          onClick={onSave}
          disabled={!isDirty}
        >
          <Save className="size-3.5" aria-hidden="true" />
          Save
        </Button>
      </div>
    </div>
  )
}
