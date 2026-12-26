import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createHashRouter, Navigate, RouterProvider } from 'react-router-dom'
import { Layout } from './components/Layout'
import './index.css'
import { BoatPage } from './pages/Boat'
import { CatchPage } from './pages/Catch'
import { CostPage } from './pages/Cost'
import { LimitsPage } from './pages/Limits'
import { SeaPage } from './pages/Sea'
import { ShorePage } from './pages/Shore'

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, refetchOnWindowFocus: false, retry: 1 } } })
const router = createHashRouter([{
  element: <Layout />,
  children: [
    { path: '/catch', element: <CatchPage /> }, { path: '/sea', element: <SeaPage /> }, { path: '/boat', element: <BoatPage /> },
    { path: '/shore', element: <ShorePage /> }, { path: '/cost', element: <CostPage /> }, { path: '/limits', element: <LimitsPage /> },
    { path: '*', element: <Navigate to="/catch" replace /> },
  ],
}])
createRoot(document.getElementById('root')!).render(<StrictMode><QueryClientProvider client={qc}><RouterProvider router={router} /></QueryClientProvider></StrictMode>)
