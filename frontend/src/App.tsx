import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, Link, RouterProvider } from 'react-router-dom'
import { Toaster } from 'sonner'
import { AppShell } from './components/AppShell'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { MachinePage } from './features/machine/MachinePage'
import { LiveTestPage } from './features/live-test/LiveTestPage'
import { ReportsPage } from './features/reports/ReportsPage'
import { AssistantPage } from './features/assistant/AssistantPage'
import { WorkOrdersPage } from './features/work-orders/WorkOrdersPage'

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, retry: 1, refetchOnWindowFocus: false } } })

const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { path: '/', element: <DashboardPage /> },
      { path: '/machines/:id', element: <MachinePage /> },
      { path: '/assistant', element: <AssistantPage /> },
      { path: '/work-orders', element: <WorkOrdersPage /> },
      { path: '/reports', element: <ReportsPage /> },
      { path: '/live-test', element: <LiveTestPage /> },
      { path: '*', element: <p>Page not found. <Link to="/" className="text-brand underline">Go to dashboard</Link></p> },
    ],
  },
])

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster richColors position="top-center" />
    </QueryClientProvider>
  )
}
