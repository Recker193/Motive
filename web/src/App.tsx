import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import { PreferencesProvider, usePreferences } from '@/providers/PreferencesProvider'
import { ToastProvider } from '@/providers/ToastProvider'
import { ProjectProvider } from '@/features/projects/ProjectProvider'
import { ErrorBoundary, AppShell, NotFoundPage } from '@/app-shell'
import { PageLoading } from '@/components/ui'

const LandingPage = lazy(() =>
  import('@/features/landing/LandingPage').then((m) => ({ default: m.LandingPage })),
)
const AuthPage = lazy(() => import('@/features/auth/AuthPage').then((m) => ({ default: m.AuthPage })))
const DashboardPage = lazy(() =>
  import('@/features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const ProjectsPage = lazy(() =>
  import('@/features/projects/ProjectsPage').then((m) => ({ default: m.ProjectsPage })),
)
const CreateProjectPage = lazy(() =>
  import('@/features/projects/CreateProjectPage').then((m) => ({ default: m.CreateProjectPage })),
)
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const PricingPage = lazy(() =>
  import('@/features/subscription/PricingPage').then((m) => ({ default: m.PricingPage })),
)
const GlobalProductionPage = lazy(() =>
  import('@/features/production/GlobalProductionPage').then((m) => ({
    default: m.GlobalProductionPage,
  })),
)
const GlobalMediaPage = lazy(() =>
  import('@/features/media/GlobalMediaPage').then((m) => ({ default: m.GlobalMediaPage })),
)
const GlobalScriptsPage = lazy(() =>
  import('@/features/scripts/GlobalScriptsPage').then((m) => ({ default: m.GlobalScriptsPage })),
)
const GlobalTimelinePage = lazy(() =>
  import('@/features/timeline/GlobalTimelinePage').then((m) => ({
    default: m.GlobalTimelinePage,
  })),
)
const SuiteApp = lazy(() => import('@/SuiteApp'))
const ArchivePage = lazy(() => import('@/features/archive/ArchivePage'))
const ToolsApp = lazy(() => import('@/ToolsApp')) // kits, files, tasks, plugins, quick chat
const ProjectWorkspaceLayout = lazy(() =>
  import('@/features/workspace/ProjectWorkspaceLayout').then((m) => ({
    default: m.ProjectWorkspaceLayout,
  })),
)
const WorkspaceOverviewPage = lazy(() =>
  import('@/features/workspace/WorkspaceOverviewPage').then((m) => ({
    default: m.WorkspaceOverviewPage,
  })),
)
const MediaLibraryPage = lazy(() =>
  import('@/features/workspace/media/MediaLibraryPage').then((m) => ({
    default: m.MediaLibraryPage,
  })),
)
const ScriptEditorPage = lazy(() =>
  import('@/features/workspace/scripts/ScriptEditorPage').then((m) => ({
    default: m.ScriptEditorPage,
  })),
)
const WorkflowPage = lazy(() =>
  import('@/features/workspace/workflow/WorkflowPage').then((m) => ({
    default: m.WorkflowPage,
  })),
)
const TimelinePage = lazy(() =>
  import('@/features/workspace/timeline/TimelinePage').then((m) => ({
    default: m.TimelinePage,
  })),
)
const CollaborationPage = lazy(() =>
  import('@/features/workspace/CollaborationPage').then((m) => ({
    default: m.CollaborationPage,
  })),
)
const WorkspaceSuiteView = lazy(() =>
  import('@/features/workspace/WorkspaceSuiteView').then((m) => ({
    default: m.WorkspaceSuiteView,
  })),
)

function LegacyRedirect({ to }: { to: string }) {
  const { search } = useLocation()
  return <Navigate to={`${to}${search}`} replace />
}

function LegacyProjectRedirect() {
  const { projectId, '*': rest } = useParams()
  const { search } = useLocation()
  const suffix = rest ? `/${rest}` : ''
  return <Navigate to={`/app/projects/${projectId}${suffix}${search}`} replace />
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/signup" element={<AuthPage mode="signup" />} />
      <Route path="/login" element={<AuthPage mode="login" />} />

      <Route path="/app" element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="projects/new" element={<CreateProjectPage />} />
        <Route path="projects/:projectId" element={<ProjectWorkspaceLayout />}>
          <Route index element={<WorkspaceOverviewPage />} />
          <Route path="2d" element={<WorkspaceSuiteView initialMode="vector" />} />
          <Route path="3d" element={<WorkspaceSuiteView initialMode="scene" />} />
          <Route path="media" element={<MediaLibraryPage />} />
          <Route path="scripts" element={<ScriptEditorPage />} />
          <Route path="workflow" element={<WorkflowPage />} />
          <Route path="timeline" element={<TimelinePage />} />
          <Route path="collaborate" element={<CollaborationPage />} />
        </Route>
        <Route path="suite" element={<SuiteApp embedded />} />
        <Route path="tools" element={<ToolsApp />} />
        <Route path="archive" element={<ArchivePage />} />
        <Route path="production" element={<GlobalProductionPage />} />
        <Route path="media" element={<GlobalMediaPage />} />
        <Route path="scripts" element={<GlobalScriptsPage />} />
        <Route path="timeline" element={<GlobalTimelinePage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="pricing" element={<PricingPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Legacy deep-link compatibility */}
      <Route path="/projects" element={<LegacyRedirect to="/app/projects" />} />
      <Route path="/projects/new" element={<LegacyRedirect to="/app/projects/new" />} />
      <Route path="/projects/:projectId/*" element={<LegacyProjectRedirect />} />
      <Route path="/settings" element={<LegacyRedirect to="/app/settings" />} />

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

function MotionBoundary({ children }: { children: React.ReactNode }) {
  const { preferences } = usePreferences()
  return (
    <MotionConfig reducedMotion={preferences.reduceMotion ? 'always' : 'user'}>
      {children}
    </MotionConfig>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <PreferencesProvider>
        <MotionBoundary>
          <ToastProvider>
            <ProjectProvider>
              <BrowserRouter>
                <Suspense fallback={<PageLoading label="Loading Motive..." />}>
                  <AppRoutes />
                </Suspense>
              </BrowserRouter>
            </ProjectProvider>
          </ToastProvider>
        </MotionBoundary>
      </PreferencesProvider>
    </ErrorBoundary>
  )
}
