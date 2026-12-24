import {Theme} from '@astryxdesign/core/theme';
import {useEffect, useState} from 'react';
import {useResource} from './api/hooks';
import type {World} from './api/types';
import {WorldContext} from './api/world';
import {Shell} from './components/Shell';
import {usePath} from './lib/router';
import {About} from './pages/About';
import {Arena} from './pages/Arena';
import {FalconPage} from './pages/Falcon';
import {GlovePage} from './pages/Glove';
import {Hire} from './pages/Hire';
import {ProofPage} from './pages/Proof';
import {ReplayPage} from './pages/Replay';
import {falconerTheme} from './theme';

function Route() {
  const [, head, arg] = usePath().split('/');
  if (!head) return <Arena />;
  if (head === 'falcon' && arg) return <FalconPage slug={arg} />;
  if (head === 'hire' && arg) return <Hire slug={arg} />;
  if (head === 'glove') return <GlovePage />;
  if (head === 'replay') return <ReplayPage />;
  if (head === 'proof' && arg) return <ProofPage tx={arg} />;
  if (head === 'about') return <About />;
  return <Arena />;
}

const readMode = (): 'light' | 'dark' => (document.documentElement.dataset.mode === 'light' ? 'light' : 'dark');

export function App() {
  const world = useResource<World>('/api/world', 60_000);
  const [mode, setMode] = useState(readMode);
  useEffect(() => {
    const change = () => setMode(readMode());
    window.addEventListener('falconer:theme', change);
    return () => window.removeEventListener('falconer:theme', change);
  }, []);
  return (
    <Theme theme={falconerTheme} mode={mode}>
      <WorldContext.Provider value={world}>
        <Shell>
          <Route />
        </Shell>
      </WorldContext.Provider>
    </Theme>
  );
}
