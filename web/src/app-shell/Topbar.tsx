import { BrandMark } from './BrandMark'
import { Button } from '@/components/ui'
import { Menu } from 'lucide-react'
import { useI18n } from '@/lib/i18n'

interface TopbarProps {
  onMenuClick: () => void
}

export function Topbar({ onMenuClick }: TopbarProps) {
  const { t } = useI18n()

  return (
    <header className="lg:hidden flex items-center justify-between p-4 bg-panel border-b border-line">
      <BrandMark className="text-lg" />
      <Button
        variant="ghost"
        size="md"
        iconOnly
        onClick={onMenuClick}
        aria-label={t('openMenu')}
      >
        <Menu className="w-5 h-5" />
      </Button>
    </header>
  )
}
