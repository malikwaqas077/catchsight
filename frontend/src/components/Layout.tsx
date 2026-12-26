import clsx from 'clsx'
import { Anchor, Cpu, Fish, PoundSterling, Satellite, Waves } from 'lucide-react'
import { NavLink, Outlet, ScrollRestoration } from 'react-router-dom'

const NAV = [
  { to: '/catch', label: 'The catch', icon: Fish }, { to: '/sea', label: 'Rough seas', icon: Waves }, { to: '/boat', label: 'On the boat', icon: Cpu },
  { to: '/shore', label: 'To shore', icon: Satellite }, { to: '/cost', label: 'Business case', icon: PoundSterling }, { to: '/limits', label: 'Limits', icon: Anchor },
]
export function Layout() {
  return (
    <div className="min-h-full flex flex-col">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }} className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-2">Skip to content</a>
      <header className="bg-road text-white">
        <div className="mx-auto max-w-[1440px] px-5 pt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
          <img src="./favicon.svg" alt="" className="h-9 w-9" />
          <div><div className="font-display font-semibold text-lg leading-none">CatchSight</div><div className="text-xs text-white/80 mt-1">Names, counts and measures the catch on the boat</div></div>
        </div>
        <nav className="mx-auto max-w-[1440px] px-4 pt-2 flex gap-1 overflow-x-auto" aria-label="Main">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => clsx('flex items-center gap-1.5 rounded-t-md px-3 py-2 text-sm whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-truck focus-visible:-outline-offset-2',
              isActive ? 'bg-floor text-ink font-medium' : 'text-white/85 hover:bg-white/10')}><Icon size={15} aria-hidden /> {label}</NavLink>
          ))}
        </nav>
      </header>
      <main id="main" tabIndex={-1} className="flex-1 mx-auto w-full max-w-[1440px] px-5 py-6 outline-none"><Outlet /></main>
      <footer className="border-t border-line text-xs text-ink-soft">
        <div className="mx-auto max-w-[1440px] px-5 py-3 flex flex-wrap gap-x-4 gap-y-1">
          <span>CatchSight 0.1.0 by Waqas Ahmad. A self-initiated demo, not affiliated with Succorfish or Newcastle University. Not for enforcement.</span>
          <span>Fish photos: <a className="underline" href="https://huggingface.co/datasets/vapaau/autofish">AutoFish</a>, Bengtson and others 2025, Aalborg University, CC BY 4.0, joined and changed.</span>
          <a className="underline" href="https://github.com/malikwaqas077/catchsight">Source on GitHub</a>
        </div>
      </footer>
      <ScrollRestoration />
    </div>
  )
}
