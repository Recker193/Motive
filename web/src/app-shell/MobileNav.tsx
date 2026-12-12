import { X } from 'lucide-react'
import { useDialogElement } from '@/lib/useDialogElement'
import { Button } from '@/components/ui'
import { useI18n } from '@/lib/i18n'
import { BrandMark } from './BrandMark'
import { SidebarNav } from './SidebarNav'

export function MobileNav({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialogRef = useDialogElement(open, onClose)
  const { t } = useI18n()

  return (
    <dialog
      ref={dialogRef}
      aria-label={t('mobileNavigation')}
      className="bg-transparent p-0 m-0 w-full h-full max-w-none max-h-none"
    >
      <div className="fixed inset-0 bg-page/95 backdrop-blur-sm flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-line bg-panel">
          <BrandMark className="text-lg" />
          <Button
            variant="ghost"
            size="md"
            iconOnly
            onClick={onClose}
            aria-label={t('closeMenu')}
          >
            <X className="w-5 h-5" />
          </Button>
        </div>
        <div className="flex-1 p-4 overflow-y-auto">
          <SidebarNav
            layoutId="mobile-sidebar-pill"
            ariaLabel={t('mobileNavigation')}
            onNavigate={onClose}
          />
        </div>
      </div>
    </dialog>
  )
}
