import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { BrowserRouter, Routes, Route, Navigate, NavLink, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  Book,
  Bot,
  Boxes,
  BrainCircuit,
  GitCompareArrows,
  KeyRound,
  LayoutDashboard,
  ListTree,
  Network,
  Settings2,
  Sheet,
  TerminalSquare,
  X,
  Menu,
  Zap,
} from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'
import { Button } from '@/components/ui/button'
import OverviewPage from '@/pages/OverviewPage'
import ProvidersPage from '@/pages/ProvidersPage'
import KeysPage from '@/pages/KeysPage'
import ModelsPage from '@/pages/ModelsPage'
import LogsPage from '@/pages/LogsPage'
import SettingsPage from '@/pages/SettingsPage'
import PlaygroundPage from '@/pages/PlaygroundPage'
import FallbackPage from '@/pages/FallbackPage'
import AnalyticsPage from '@/pages/AnalyticsPage'
import SkillsPage from '@/pages/SkillsPage'
import SkillDetailPage from '@/pages/SkillDetailPage'
import ComparePage from '@/pages/ComparePage'
import DocsPage from '@/pages/DocsPage'

const queryClient = new QueryClient()

type NavItemDef = {
  to: string
  label: string
  icon: ComponentType<{ className?: string }>
  group?: string
}

const navItems: NavItemDef[] = [
  { to: '/overview',    label: 'Overview',       icon: LayoutDashboard, group: 'core' },
  { to: '/providers',  label: 'Providers',       icon: Network,         group: 'core' },
  { to: '/keys',       label: 'API Keys',        icon: KeyRound,        group: 'core' },
  { to: '/models',     label: 'Models',          icon: Boxes,           group: 'core' },
  { to: '/fallback',   label: 'Fallback Chain',  icon: ListTree,        group: 'routing' },
  { to: '/analytics',  label: 'Analytics',       icon: Activity,        group: 'routing' },
  { to: '/playground', label: 'Playground',      icon: Bot,             group: 'tools' },
  { to: '/skills',     label: 'Skills',          icon: BrainCircuit,    group: 'tools' },
  { to: '/compare',    label: 'Compare',         icon: GitCompareArrows, group: 'tools' },
  { to: '/logs',       label: 'Logs',            icon: Sheet,           group: 'tools' },
  { to: '/docs',       label: 'Docs',            icon: Book,            group: 'help' },
  { to: '/settings',   label: 'Settings',        icon: Settings2,       group: 'help' },
]

const groupLabels: Record<string, string> = {
  core: 'Infrastructure',
  routing: 'Routing',
  tools: 'Tools',
  help: 'Help',
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const groups = ['core', 'routing', 'tools', 'help']
  return (
    <nav className="space-y-5">
      {groups.map(group => {
        const items = navItems.filter(i => i.group === group)
        return (
          <div key={group}>
            <p className="mb-1.5 px-2 text-[9px] font-semibold uppercase tracking-[0.22em] text-slate-500">
              {groupLabels[group]}
            </p>
            <div className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      `group flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition-all duration-150 ${
                        isActive
                          ? 'nav-active'
                          : 'border-transparent text-slate-400 hover:border-white/8 hover:bg-white/4 hover:text-slate-200'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon className={`size-4 shrink-0 transition-colors ${isActive ? 'text-cyan-300' : 'text-slate-500 group-hover:text-slate-300'}`} />
                        <span className="font-medium">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                )
              })}
            </div>
          </div>
        )
      })}
    </nav>
  )
}

function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()

  useEffect(() => {
    document.documentElement.classList.add('dark')
  }, [])

  useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  const currentLabel = useMemo(() => {
    const exact = navItems.find(item => item.to === location.pathname)?.label
    if (exact) return exact
    if (location.pathname.startsWith('/skills/')) return 'LLMSkills'
    return 'ConnectLLM'
  }, [location.pathname])

  return (
    <div className="min-h-screen text-foreground">
      {/* Ambient background orbs */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-64 -top-48 h-[600px] w-[600px] rounded-full bg-blue-600/14 blur-[140px]" />
        <div className="absolute -right-48 top-[8%] h-[700px] w-[700px] rounded-full bg-cyan-400/12 blur-[160px]" />
        <div className="absolute -bottom-64 left-[30%] h-[550px] w-[550px] rounded-full bg-violet-600/12 blur-[130px]" />
        <div className="absolute left-[60%] top-[60%] h-[400px] w-[400px] rounded-full bg-blue-900/18 blur-[110px]" />
      </div>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[268px] p-4 md:block">
        <div className="glass flex h-full flex-col rounded-2xl p-4">
          {/* Logo */}
          <div className="mb-6">
            <BrandLogo />
          </div>

          {/* Nav */}
          <div className="flex-1 overflow-y-auto">
            <SidebarNav />
          </div>

          {/* Footer info card */}
          <div className="mt-4 rounded-xl border border-cyan-400/15 bg-gradient-to-br from-cyan-400/8 to-blue-600/5 p-3.5">
            <div className="flex items-center gap-2 mb-1.5">
              <Zap className="size-3.5 text-cyan-400" />
              <p className="text-xs font-semibold text-cyan-200/90 tracking-wide">OpenAI-Compatible</p>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Unified routing, smart fallback, streaming and analytics in one control plane.
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile overlay + sidebar */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm md:hidden"
            />
            <motion.aside
              initial={{ x: -290 }}
              animate={{ x: 0 }}
              exit={{ x: -290 }}
              transition={{ type: 'spring', stiffness: 280, damping: 28 }}
              className="fixed inset-y-0 left-0 z-50 w-[268px] p-4 md:hidden"
            >
              <div className="glass flex h-full flex-col rounded-2xl p-4">
                <div className="mb-6 flex items-center justify-between">
                  <BrandLogo />
                  <Button variant="ghost" size="icon-sm" onClick={() => setMobileOpen(false)} aria-label="Close menu">
                    <X className="size-4" />
                  </Button>
                </div>
                <div className="flex-1 overflow-y-auto">
                  <SidebarNav onNavigate={() => setMobileOpen(false)} />
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main content */}
      <div className="md:pl-[284px]">
        {/* Top header */}
        <header className="sticky top-0 z-20 px-4 pt-4 pb-3 md:px-5">
          <div className="glass flex items-center justify-between rounded-xl px-4 py-3">
            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setMobileOpen(true)}
                className="md:hidden"
                aria-label="Open menu"
              >
                <Menu className="size-4" />
              </Button>
              <div>
                <p className="text-[9px] uppercase tracking-[0.32em] text-slate-500">ConnectLLM Console</p>
                <h1 className="text-base font-semibold tracking-tight">{currentLabel}</h1>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {/* Live indicator */}
              <div className="hidden items-center gap-2 sm:flex">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-emerald-400" />
                </span>
                <span className="text-[11px] text-slate-400">Live</span>
              </div>
              <div className="hidden h-4 w-px bg-white/10 sm:block" />
              <div className="hidden items-center gap-1.5 text-[11px] text-slate-500 sm:flex">
                <TerminalSquare className="size-3" />
                <span className="font-mono">:{__SERVER_PORT__}</span>
              </div>
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="px-4 pb-8 md:px-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.20, ease: [0.25, 0.46, 0.45, 0.94] }}
            >
              <Routes>
                <Route path="/" element={<Navigate to="/overview" replace />} />
                <Route path="/overview" element={<OverviewPage />} />
                <Route path="/providers" element={<ProvidersPage />} />
                <Route path="/keys" element={<KeysPage />} />
                <Route path="/models" element={<ModelsPage />} />
                <Route path="/fallback" element={<FallbackPage />} />
                <Route path="/analytics" element={<AnalyticsPage />} />
                <Route path="/playground" element={<PlaygroundPage />} />
                <Route path="/skills" element={<SkillsPage />} />
                <Route path="/skills/:id" element={<SkillDetailPage />} />
                <Route path="/compare" element={<ComparePage />} />
                <Route path="/docs" element={<DocsPage />} />
                <Route path="/logs" element={<LogsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/test" element={<Navigate to="/playground" replace />} />
                <Route path="/health" element={<Navigate to="/providers" replace />} />
              </Routes>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  )
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <AppShell />
      </BrowserRouter>
    </QueryClientProvider>
  )
}

export default App
