import {Feather, History, Info, Moon, ShieldCheck, Sun} from 'lucide-react';
import {type ReactNode, useState} from 'react';
import {Link, usePath} from '../lib/router';
import {Mark} from './Mark';

const PAGES = [
  {href: '/', label: 'Falcons', icon: Feather, match: (p: string) => p === '/' || p.startsWith('/falcon') || p.startsWith('/hire')},
  {href: '/glove', label: 'My glove', icon: ShieldCheck, match: (p: string) => p === '/glove'},
  {href: '/replay', label: 'Replay', icon: History, match: (p: string) => p === '/replay'},
  {href: '/about', label: 'Truths', icon: Info, match: (p: string) => p === '/about'},
];

function ThemeToggle() {
  const [mode, setMode] = useState(document.documentElement.dataset.mode ?? 'dark');
  const next = mode === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="tool"
      aria-label={`Use ${next} colours`}
      onClick={() => {
        document.documentElement.dataset.mode = next;
        localStorage.setItem('falconer.theme', next);
        window.dispatchEvent(new Event('falconer:theme'));
        setMode(next);
      }}>
      {mode === 'dark' ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
    </button>
  );
}

export function Shell({children}: {children: ReactNode}) {
  const path = usePath();
  const links = (size: number) =>
    PAGES.map(({href, label, icon: Icon, match}) => (
      <Link key={href} href={href} aria-current={match(path) ? 'page' : undefined}>
        <Icon size={size} aria-hidden />
        <span>{label}</span>
      </Link>
    ));
  return (
    <>
      <div className="strip">Test network, test money. Software, not advice.</div>
      <header className="bar">
        <div className="bar-in">
          <Link href="/" className="brand">
            <Mark />
            Falconer
          </Link>
          <nav className="nav" aria-label="Main">{links(16)}</nav>
          <ThemeToggle />
        </div>
      </header>
      <main className="page">{children}</main>
      <footer className="foot">
        <div className="foot-in faint">
          <span>The pools, the test tokens and the market maker are ours. The pair contracts and the price oracles are real testnet contracts.</span>
          <span>A stop acts only when somebody trades or calls it. The record says nothing about the future.</span>
        </div>
      </footer>
      <nav className="tabbar" aria-label="Main">{links(21)}</nav>
    </>
  );
}
