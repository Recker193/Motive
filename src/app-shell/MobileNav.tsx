import { X } from 'lucide-react'
import { useDialogElement } from '@/lib/useDialogElement'
import { Button } from '@/components/ui'
import { BrandMark } from './BrandMark'
import { SidebarNav } from './SidebarNav'

export function MobileNav({ open, onClose }: { open: boolean, onClose: () => void }) {
  const dialogRef = useDialogElement(open, onClose)

  return (
    <dialog ref={dialogRef} className="bg-transparent p-0 m-0 w-full h-full max-w-none max-h-none">
      <div className="fixed inset-0 bg-page flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-line bg-panel">
          <BrandMark className="text-lg" />
          <Button
            variant="ghost"
            size="md"
            iconOnly
            onClick={onClose}
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>
        <div className="flex-1 p-4 overflow-y-auto">
          <SidebarNav />
        </div>
      </div>
    </dialog>
  )
}
