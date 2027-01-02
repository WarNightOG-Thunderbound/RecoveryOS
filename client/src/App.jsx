import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Home, FolderOpen, LineChart, Activity, Menu as MenuIcon, ClipboardCheck, ScanFace, Salad, BookOpen, Newspaper, X, LayoutGrid, Bot, Database } from 'lucide-react';
import { useStore, setState, mutate, push, cloudUser, localMode, today } from './store';
import { auth, FB_ENABLED } from './firebase';
import { signOut } from 'firebase/auth';
import { SYMPTOMS } from './knowledge';
import { Card, Pill, Stat, Skeleton, Empty, sevIcon, sevCls } from './components/ui';
import { allFindings, analyzeDoc, rebuildAutoAlerts } from './analyze';
import HomePage from './pages/HomePage';
import TodayPage from './pages/TodayPage';
import ScanPage from './pages/ScanPage';
import DocsPage from './pages/DocsPage';
import InsightsPage from './pages/InsightsPage';
import SurgeryPage from './pages/SurgeryPage';
import MenuPage from './pages/MenuPage';
import FuelPage from './pages/FuelPage';
import GuidePage from './pages/GuidePage';
import LearnPage from './pages/LearnPage';
import AssistantPage from './pages/AssistantPage';
import ResultsPage from './pages/ResultsPage';

const TABS = [
  { id: 'assistant', label: 'Assistant', icon: Bot },
  { id: 'home', label: 'Home', icon: Home },
  { id: 'today', label: 'Today', icon: ClipboardCheck },
  { id: 'fuel', label: 'Fuel', icon: Salad },
  { id: 'docs', label: 'Documents', icon: FolderOpen },
  { id: 'insights', label: 'Insights', icon: LineChart },
  { id: 'learn', label: 'Learn', icon: Newspaper },
  { id: 'scan', label: 'Scan', icon: ScanFace },
  { id: 'surgery', label: 'Surgery', icon: Activity },
  { id: 'menu', label: 'Menu', icon: MenuIcon },
  { id: 'guide', label: 'Guide', icon: BookOpen },
  { id: 'results', label: 'Results', icon: Database },
];

const GROUPS = [
  { label: 'Everyday', tabs: ['assistant', 'home', 'fuel'] },
  { label: 'Check', tabs: ['today', 'scan', 'insights', 'learn'] },
  { label: 'Records', tabs: ['docs', 'surgery', 'results'] },
  { label: 'Account', tabs: ['menu', 'guide'] },
];

const BOTTOM_TABS = ['home', 'today', 'fuel', 'scan', 'insights'];

export default function App() {
  const S = useStore();
  const [tab, setTab] = useState('home');
  const [menuOpen, setMenuOpen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => { setMenuOpen(false); }, [tab]);

  // auth gate handled in main.jsx; here we just render
  const user = S.user;

  const go = id => { setTab(id); setMenuOpen(false); };

  const pages = {
    assistant: <AssistantPage go={setTab} />,
    home: <HomePage go={setTab} />,
    today: <TodayPage go={setTab} />,
    docs: <DocsPage />,
    insights: <InsightsPage />,
    learn: <LearnPage />,
    scan: <ScanPage />,
    fuel: <FuelPage />,
    surgery: <SurgeryPage />,
    menu: <MenuPage go={setTab} />,
    guide: <GuidePage />,
    results: <ResultsPage />,
  };

  const menuSheet = (
    <AnimatePresence>
      {menuOpen && (
        <motion.div className="menu-sheet" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenuOpen(false)}>
          <motion.div className="menu-sheet-box" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: 'spring', damping: 28, stiffness: 320 }} onClick={e => e.stopPropagation()}>
            <div className="menu-sheet-head">
              <b>All sections</b>
              <button className="icon-btn" onClick={() => setMenuOpen(false)}><X size={18} /></button>
            </div>
            {GROUPS.map(g => (
              <div key={g.label} className="menu-sheet-group">
                <div className="nav-group-label">{g.label}</div>
                {g.tabs.map(id => {
                  const t = TABS.find(x => x.id === id);
                  return (
                    <button key={id} className={'nav-i' + (tab === id ? ' on' : '')} onClick={() => go(id)}>
                      <t.icon size={18} /> <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><span className="brand-mark">MH</span> MaHaHealthHub</div>
        <nav>
          {GROUPS.map(g => (
            <div key={g.label} className="nav-group">
              <div className="nav-group-label">{g.label}</div>
              {g.tabs.map(id => {
                const t = TABS.find(x => x.id === id);
                return (
                  <button key={id} className={'nav-i' + (tab === id ? ' on' : '')} onClick={() => setTab(id)}>
                    <t.icon size={18} /> <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          <div className="user-chip"><b>{user?.username ? '@' + user.username : user?.name || 'Guest'}</b><small>{user?.isLocal ? 'local mode' : user?.email}</small></div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-title">{TABS.find(t => t.id === tab)?.label}</div>
          <div className="topbar-right">
            <span className="pill warn">Not a medical device</span>
            <button className="icon-btn" title="All sections" onClick={() => setMenuOpen(true)}><LayoutGrid size={18} /></button>
          </div>
        </header>
        <main className="content">
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}>
              {pages[tab]}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <nav className="bottomnav">
        {BOTTOM_TABS.map(id => {
          const t = TABS.find(x => x.id === id);
          return (
            <button key={id} className={'bn' + (tab === id ? ' on' : '')} onClick={() => setTab(id)}>
              <t.icon size={20} /><span>{t.label}</span>
            </button>
          );
        })}
        <button className={'bn' + (menuOpen ? ' on' : '')} onClick={() => setMenuOpen(true)}>
          <LayoutGrid size={20} /><span>More</span>
        </button>
      </nav>
      {menuSheet}
    </div>
  );
}
