import { useEffect } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, Link, Outlet, RouterProvider, ScrollRestoration, useRouteError } from 'react-router-dom'
import { Toaster } from 'sonner'
import { useApp } from './store'
import { AppShell } from './components/AppShell'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { MachinePage } from './features/machine/MachinePage'
import { LiveTestPage } from './features/live-test/LiveTestPage'
import { ReportsPage } from './features/reports/ReportsPage'
import { AssistantPage } from './features/assistant/AssistantPage'
import { WorkOrdersPage } from './features/work-orders/WorkOrdersPage'
import { WelcomePage } from './features/welcome/WelcomePage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10_000, retry: 1, refetchOnWindowFocus: false },
  },
})

function PageError() {
  const err = useRouteError() as Error | undefined
  return (
    <div role="alert" className="mx-auto mt-10 max-w-lg rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
      <p className="font-semibold">Something went wrong on this page.</p>
      <p className="mt-1 font-mono text-xs">{err?.message ?? String(err)}</p>
      <Link to="/" reloadDocument className="mt-3 inline-block text-brand underline">
        Back to dashboard
      </Link>
    </div>
  )
}

// Root layout: ScrollRestoration opens each new page at the top (and restores the position on Back).
function Root() {
  return (
    <>
      <Outlet />
      <ScrollRestoration />
    </>
  )
}

// A reload always starts at the top: forget the browser's and the router's saved scroll positions.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
try {
  sessionStorage.removeItem('react-router-scroll-positions')
} catch {
  /* storage blocked */
}

const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      {
        path: '/welcome',
        element: <WelcomePage />,
        errorElement: <PageError />,
      },
      {
        element: <AppShell />,
        errorElement: <PageError />,
        children: [
          { path: '/', element: <DashboardPage /> },
          { path: '/machines/:id', element: <MachinePage /> },
          { path: '/assistant', element: <AssistantPage /> },
          { path: '/work-orders', element: <WorkOrdersPage /> },
          { path: '/reports', element: <ReportsPage /> },
          { path: '/live-test', element: <LiveTestPage /> },
          {
            path: '*',
            element: (
              <div className="mx-auto mt-12 flex max-w-md flex-col items-center gap-3 text-center">
                <p className="kpi text-7xl text-brand">404</p>
                <h1 className="font-display text-2xl font-bold text-ink">This page is off the floor plan</h1>
                <p className="text-sm text-muted">The link may be old. Head back to the plant dashboard.</p>
                <Link to="/" className="inline-flex min-h-11 items-center rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-dark">
                  Go to dashboard
                </Link>
              </div>
            ),
          },
        ],
      },
    ],
  },
])

export default function App() {
  const theme = useApp((s) => s.theme)
  // Applied here, not in AppShell, so the intro page (outside the shell) follows the theme too.
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0A1513' : '#F5F3EC')
  }, [theme])
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster theme={theme} richColors position="bottom-right" mobileOffset={{ bottom: 88 }} />
    </QueryClientProvider>
  )
}
