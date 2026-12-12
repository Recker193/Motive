import { BrandMark } from './BrandMark'
import { SidebarNav } from './SidebarNav'

export function Sidebar() {
  return (
    <aside className="hidden lg:flex flex-col w-64 bg-panel border-r border-line h-full">
      <div className="p-6 border-b border-line">
        <BrandMark className="text-xl" />
      </div>
      <div className="flex-1 p-4 overflow-y-auto">
        <SidebarNav />
      </div>
    </aside>
  )
}
