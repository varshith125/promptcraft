import { lazy, Suspense } from 'react'
import { Route, BrowserRouter, Routes, useLocation } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AnimatePresence, motion, MotionConfig } from 'framer-motion'

// Each page is its own bundle, loaded only when visited (smaller first load)
const LandingPage = lazy(() => import('./pages/LandingPage'))
const AuthPage = lazy(() => import('./pages/AuthPage'))
const Dashboard = lazy(() => import('./pages/dashboard/Dashboard'))

// Smooth fade between pages
const Page = ({ children }) => (
  <motion.div
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -8 }}
    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
  >
    {children}
  </motion.div>
)

const AnimatedRoutes = () => {
  const location = useLocation()
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={<Page><LandingPage /></Page>} />
        <Route path="/auth" element={<Page><AuthPage /></Page>} />
        <Route path="/dashboard" element={<Page><Dashboard /></Page>} />
      </Routes>
    </AnimatePresence>
    </Suspense>
  )
}

const App = () => (
  // reducedMotion="user" respects the OS "reduce motion" setting for every animation
  <MotionConfig reducedMotion="user">
    <BrowserRouter>
      <AnimatedRoutes />
      <Toaster
        position="bottom-right"
        toastOptions={{
          duration: 2600,
          style: {
            fontSize: '0.875rem',
            borderRadius: '0.65rem',
            border: '1px solid #e4e4e7',
            boxShadow: '0 12px 32px -12px rgba(9,9,11,0.22)',
            color: '#09090b',
          },
        }}
      />
    </BrowserRouter>
  </MotionConfig>
)

export default App
