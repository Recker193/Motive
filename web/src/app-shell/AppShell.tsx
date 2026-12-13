import { Suspense, useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { motion } from 'motion/react'
import { PageLoading } from '@/components/ui'
import { ParallaxLayer, ScrollProgressBar } from '@/components/spatial'
import { createPageVariants, useMotionEnabled } from '@/lib/motion'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { MobileNav } from './MobileNav'

export function AppShell() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const location = useLocation()
  const motionEnabled = useMotionEnabled()
  const pageVariants = createPageVariants(motionEnabled)

  useEffect(() => {
    const main = document.getElementById('main')
    if (main) {
      main.focus({ preventScroll: true })
    }
  }, [location.pathname])

  return (
    <div className="relative min-h-screen bg-page flex flex-col lg:flex-row overflow-x-clip">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-contrast"
      >
        Skip to main content
      </a>
      <ScrollProgressBar />

      {/* Atmospheric layered studio depth behind the workspace */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <ParallaxLayer
          offset={[0, -32]}
          className="absolute inset-0 opacity-45 studio-grid [mask-image:radial-gradient(ellipse_at_60%_10%,#000_20%,transparent_75%)]"
        />
        <ParallaxLayer
          offset={[0, 48]}
          className="absolute -top-32 right-[6%] h-96 w-96 rounded-full bg-accent/10 blur-3xl"
        />
      </div>

      <Sidebar />
      <div className="relative z-10 flex-1 flex flex-col min-w-0 min-h-0">
        <Topbar onMenuClick={() => setMobileNavOpen(true)} />
        <main
          id="main"
          tabIndex={-1}
          className="flex-1 p-4 sm:p-6 lg:p-10 focus:outline-none"
        >
          <Suspense fallback={<PageLoading label="Loading page..." />}>
            <motion.div
              key={location.pathname}
              variants={pageVariants}
              initial="initial"
              animate="animate"
            >
              <Outlet />
            </motion.div>
          </Suspense>
        </main>
      </div>
      <MobileNav open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} />
    </div>
  )
}
