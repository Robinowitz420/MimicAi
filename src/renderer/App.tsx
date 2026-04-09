import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import WhoAmI from './pages/WhoAmI'
import WriteLikeMe from './pages/WriteLikeMe.tsx'
import Tools from './pages/Tools'
import Insights from './pages/Insights'
import Settings from './pages/Settings'
import Recommendations from './pages/Recommendations'

export default function App() {
  const navItemBase = 'flex items-center gap-3 p-4 font-headline text-xs tracking-widest uppercase transition-colors duration-200'
  const navItemInactive = 'text-slate-500 hover:bg-cyan-500/10 hover:text-cyan-300'
  const navItemActive = 'bg-cyan-500/20 text-cyan-200 border-r-4 border-cyan-400'

  return (
    <div className="min-h-screen bg-background text-on-surface font-body selection:bg-primary/30 overflow-hidden">
      {/* Background with gradient overlay */}
      <div className="fixed inset-0 z-0 opacity-30">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-tertiary/5" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_transparent_0%,_#0f1418_90%)]" />
      </div>

      {/* Layout Container */}
      <div className="relative z-10 flex h-screen overflow-hidden scan-effect">
        {/* Side Navigation Bar */}
        <aside className="hidden md:flex flex-col h-full bg-slate-900/40 backdrop-blur-2xl border-r border-cyan-500/10 w-64 shadow-[20px_0_40px_rgba(0,212,255,0.05)] transition-all duration-300">
          {/* Logo Section */}
          <div className="p-6 border-b border-white/5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full border border-primary/30 flex items-center justify-center bg-primary/10">
                <span className="material-symbols-outlined text-primary" style={{ fontVariationSettings: "'FILL' 1" }}>
                  rocket
                </span>
              </div>
              <div>
                <h2 className="text-cyan-400 font-bold font-headline tracking-tighter">STRATOS-1</h2>
                <p className="font-headline text-[10px] tracking-widest uppercase text-slate-500">Digital Twin Core</p>
              </div>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 py-4">
            <NavLink
              to="/"
              end
              className={({ isActive }) => `${navItemBase} ${isActive ? navItemActive : navItemInactive}`}
            >
              <span className="material-symbols-outlined">space_dashboard</span>
              <span>Bridge</span>
            </NavLink>
            <NavLink
              to="/write"
              className={({ isActive }) => `${navItemBase} ${isActive ? navItemActive : navItemInactive}`}
            >
              <span className="material-symbols-outlined">edit_note</span>
              <span>Write Like Me</span>
            </NavLink>
            <NavLink
              to="/tools"
              className={({ isActive }) => `${navItemBase} ${isActive ? navItemActive : navItemInactive}`}
            >
              <span className="material-symbols-outlined">construction</span>
              <span>Tools</span>
            </NavLink>
            <NavLink
              to="/insights"
              className={({ isActive }) => `${navItemBase} ${isActive ? navItemActive : navItemInactive}`}
            >
              <span className="material-symbols-outlined">insights</span>
              <span>Insights</span>
            </NavLink>
            <NavLink
              to="/recommendations"
              className={({ isActive }) => `${navItemBase} ${isActive ? navItemActive : navItemInactive}`}
            >
              <span className="material-symbols-outlined">recommend</span>
              <span>Recommendations</span>
            </NavLink>
          </nav>

          {/* Bottom Section */}
          <div className="p-4 space-y-2">
            <NavLink
              to="/settings"
              className={({ isActive }) => `${navItemBase} ${isActive ? navItemActive : navItemInactive}`}
            >
              <span className="material-symbols-outlined">settings</span>
              <span>Settings</span>
            </NavLink>
          </div>

          {/* Footer Info */}
          <div className="mt-auto border-t border-white/5 py-4 px-6">
            <div className="flex items-center gap-2 text-slate-500">
              <span className="material-symbols-outlined text-sm">shield</span>
              <span className="font-headline text-[10px] tracking-widest">LOCAL DATA</span>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 flex flex-col relative overflow-hidden">
          {/* Top Navigation Bar */}
          <header className="flex justify-between items-center w-full px-6 h-16 bg-slate-900/60 backdrop-blur-xl border-b border-cyan-500/20 shadow-[0_0_15px_rgba(168,232,255,0.1)] z-20">
            <div className="text-2xl font-black text-cyan-300 tracking-tighter font-headline uppercase">
              DIGITAL TWIN
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 bg-surface-container-low px-4 py-2 rounded-full border border-outline-variant/30">
                <span className="material-symbols-outlined text-primary text-sm">search</span>
                <input
                  className="bg-transparent border-none focus:ring-0 text-[10px] font-headline tracking-widest p-0 w-32 placeholder:text-slate-600"
                  placeholder="QUERY..."
                  type="text"
                />
              </div>
              <span className="material-symbols-outlined text-slate-400 hover:text-primary cursor-pointer">
                notifications
              </span>
            </div>
          </header>

          {/* Page Content */}
          <div className="flex-1 p-6 overflow-y-auto">
            <Routes>
              <Route path="/" element={<WhoAmI />} />
              <Route path="/write" element={<WriteLikeMe />} />
              <Route path="/tools" element={<Tools />} />
              <Route path="/insights" element={<Insights />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/recommendations" element={<Recommendations />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>

          {/* Footer Status Bar */}
          <footer className="h-8 glass-panel border-t border-primary/10 flex items-center px-6 justify-between overflow-hidden">
            <div className="flex gap-4">
              <div className="h-1 w-24 bg-primary/20 rounded-full overflow-hidden">
                <div className="h-full bg-primary w-2/3" />
              </div>
              <span className="font-label text-[8px] text-primary tracking-widest">SYSTEM ACTIVE</span>
            </div>
            <div className="flex items-center gap-6">
              <span className="font-label text-[8px] text-slate-500">DATA: LOCAL</span>
              <div className="flex gap-1">
                <div className="w-1 h-2 bg-tertiary" />
                <div className="w-1 h-2 bg-tertiary" />
                <div className="w-1 h-2 bg-slate-700" />
              </div>
            </div>
          </footer>
        </main>
      </div>

      {/* Corner Decorations */}
      <div className="fixed top-20 right-4 pointer-events-none opacity-20">
        <div className="border-t border-r border-primary/40 w-16 h-16 rounded-tr-lg" />
        <p className="font-label text-[8px] text-primary absolute top-2 right-2 rotate-90 origin-right">STRATOS_V1.0</p>
      </div>
    </div>
  )
}
