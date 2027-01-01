import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource-variable/hanken-grotesk/wght.css';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './ui/style.css';

createRoot(document.getElementById('root')!).render(<App />);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* the game works without offline support */ }); });
}
