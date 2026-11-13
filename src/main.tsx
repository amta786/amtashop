import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { AppProvider } from './context/AppContext.tsx';
import './index.css';

// Guard against cross-origin iframe security errors and React scheduler re-entrancy conflicts
if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    const msg = String(event.message || event.error?.message || '');
    if (
      msg.includes("Failed to read a named property '$$typeof' from 'Window'") ||
      msg.includes('Blocked a frame with origin') ||
      msg.includes('cross-origin frame') ||
      msg.includes('Should not already be working')
    ) {
      event.preventDefault();
      event.stopPropagation();
      return true;
    }
  }, true);

  window.addEventListener('unhandledrejection', (event) => {
    const reasonMsg = String(event.reason?.message || event.reason || '');
    if (
      reasonMsg.includes("Failed to read a named property '$$typeof' from 'Window'") ||
      reasonMsg.includes('Blocked a frame with origin') ||
      reasonMsg.includes('cross-origin frame') ||
      reasonMsg.includes('Should not already be working')
    ) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
);

