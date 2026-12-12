import { BrandMark } from './BrandMark'
import { Button } from '@/components/ui'
import { Menu } from 'lucide-react'

interface TopbarProps {
  onMenuClick: () => void
}

export function Topbar({ onMenuClick }: TopbarProps) {
  return (
    <header className="lg:hidden flex items-center justify-between p-4 bg-panel border-b border-line">
      <BrandMark className="text-lg" />
      <Button
        variant="ghost"
        size="md"
        iconOnly
        onClick={onMenuClick}
        aria-label="Open menu"
      >
        <Menu className="w-5 h-5" />
      </Button>
    </header>
  )
}
