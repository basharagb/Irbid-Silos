import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// Remove storage left by older builds of this app or by the previous site running on the same
// address. Only this app's own namespace ("irbid-silos:") is kept.
try {
  for (const store of [localStorage, sessionStorage]) {
    Object.keys(store)
      .filter(k => !k.startsWith('irbid-silos:'))
      .forEach(k => store.removeItem(k));
  }
} catch {
  /* storage disabled */
}

// Drop the ?fresh= marker added by "Clear all caches".
if (location.search.includes('fresh=')) history.replaceState(null, '', location.pathname);

createRoot(document.getElementById('root')!).render(<App />);
