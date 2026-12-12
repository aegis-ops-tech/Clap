import { StrictMode, useEffect, useState, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { registerServiceWorker, type UpdateHandle } from './app/serviceWorker.ts';
import { applyInitialTheme } from './app/useTheme.ts';
import './styles.css';

applyInitialTheme();

let pendingUpdate: UpdateHandle | null = null;
const listeners = new Set<(u: UpdateHandle) => void>();
registerServiceWorker((handle) => {
  pendingUpdate = handle;
  for (const l of listeners) l(handle);
});

function Root(): ReactElement {
  const [update, setUpdate] = useState<UpdateHandle | null>(pendingUpdate);
  useEffect(() => {
    listeners.add(setUpdate);
    return () => {
      listeners.delete(setUpdate);
    };
  }, []);
  return <App update={update} />;
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
