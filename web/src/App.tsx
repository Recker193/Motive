import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { PreferencesProvider } from '@/providers/PreferencesProvider'
import { ToastProvider } from '@/providers/ToastProvider'
import { ProjectProvider } from '@/features/projects/ProjectProvider'
import { ErrorBoundary, AppShell, NotFoundPage } from '@/app-shell'
import { PageLoading } from '@/components/ui'

const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage }))
)
const ProjectsPage = lazy(() =>
  import('@/features/projects/ProjectsPage').then((m) => ({ default: m.ProjectsPage }))
)
const CreateProjectPage = lazy(() =>
  import('@/features/projects/CreateProjectPage').then((m) => ({ default: m.CreateProjectPage }))
)
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
)


function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="projects/new" element={<CreateProjectPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <PreferencesProvider>
        <ToastProvider>
          <ProjectProvider>
            <BrowserRouter>
              <Suspense fallback={<PageLoading label="Loading Motive..." />}>
                <AppRoutes />
              </Suspense>
            </BrowserRouter>
          </ProjectProvider>
        </ToastProvider>
      </PreferencesProvider>
    </ErrorBoundary>
  )
}
