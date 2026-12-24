/** Astryx neutral theme carrying the colours of look/tokens.css: ink, slate, bone and one amber. */
import {defineTheme} from '@astryxdesign/core/theme';
import {neutralTheme} from '@astryxdesign/theme-neutral';

export const falconerTheme = defineTheme({
  name: 'falconer',
  extends: neutralTheme,
  tokens: {
    '--font-family-body': 'var(--fc-font)',
    '--font-family-heading': 'var(--fc-font)',
    '--color-accent': ['#8a5300', '#f5a524'],
    '--color-on-accent': ['#ffffff', '#14100a'],
    '--color-accent-muted': ['#f7ecd8', '#2e2414'],
    '--color-background-body': ['#f4f3f0', '#0d1117'],
    '--color-background-surface': ['#ffffff', '#161c25'],
    '--color-background-card': ['#ffffff', '#161c25'],
    '--color-background-popover': ['#ffffff', '#1d2430'],
    '--color-background-muted': ['#ebeae6', '#1d2430'],
  },
});
