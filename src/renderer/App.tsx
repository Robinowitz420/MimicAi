import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import WhoAmI from './pages/WhoAmI'
import WriteLikeMe from './pages/WriteLikeMe.tsx'
import Tools from './pages/Tools'
import Insights from './pages/Insights'
import Settings from './pages/Settings'
import Recommendations from './pages/Recommendations'

export default function App() {
  const tabBase =
    'rounded-lg px-3 py-2 text-sm transition-colors '
  const tabInactive = 'text-white/70 hover:text-white hover:bg-white/5'
  const tabActive = 'text-white bg-white/10'

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#070A12] via-[#070A12] to-[#0A1020] text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col p-6">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="./images/MimicAiLogo.jpg" alt="MimicAi" className="h-13 w-13 rounded-lg object-cover" />
          </div>

          <nav className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-1">
            <NavLink
              to="/"
              end
              className={({ isActive }) => tabBase + (isActive ? tabActive : tabInactive)}
            >
              Data
            </NavLink>
            <NavLink
              to="/write"
              className={({ isActive }) => tabBase + (isActive ? tabActive : tabInactive)}
            >
              Write Like Me
            </NavLink>
            <NavLink
              to="/tools"
              className={({ isActive }) => tabBase + (isActive ? tabActive : tabInactive)}
            >
              Tools
            </NavLink>
            <NavLink
              to="/insights"
              className={({ isActive }) => tabBase + (isActive ? tabActive : tabInactive)}
            >
              Insights
            </NavLink>
            <NavLink
              to="/settings"
              className={({ isActive }) => tabBase + (isActive ? tabActive : tabInactive)}
            >
              Settings
            </NavLink>
            <NavLink
              to="/recommendations"
              className={({ isActive }) => tabBase + (isActive ? tabActive : tabInactive)}
            >
              Recommendations
            </NavLink>
          </nav>
        </header>

        <main className="mt-6 flex-1">
          <Routes>
            <Route path="/" element={<WhoAmI />} />
            <Route path="/write" element={<WriteLikeMe />} />
            <Route path="/tools" element={<Tools />} />
            <Route path="/insights" element={<Insights />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/recommendations" element={<Recommendations />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        <footer className="mt-6 rounded-xl border border-white/10 bg-white/5 p-3">
          <div className="text-xs font-medium text-white/80">Privacy</div>
          <div className="mt-1 text-xs text-white/60">Your data stays on this machine.</div>
        </footer>
      </div>
    </div>
  )
}
