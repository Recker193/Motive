import { Suspense, useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { PageLoading } from '@/components/ui'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { MobileNav } from './MobileNav'

export function AppShell() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const location = useLocation()

  useEffect(() => {
    const main = document.getElementById('main')
    if (main) {
      main.focus()
    }
  }, [location.pathname])

  return (
    <div className="min-h-screen bg-page flex flex-col lg:flex-row">
      <Sidebar />
      <div className="flex-1 flex flex-col min-h-0">
        <Topbar onMenuClick={() => setMobileNavOpen(true)} />
        <main
          id="main"
          tabIndex={-1}
          className="flex-1 p-4 sm:p-6 lg:p-8 overflow-auto"
        >
          <Suspense fallback={<PageLoading label="Loading page..." />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <MobileNav open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />
    </div>
  )
}
