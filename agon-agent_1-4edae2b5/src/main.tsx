import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { handleGoogleRedirect } from './lib/googleAuth';

// Must run synchronously before any awaits so the OAuth popup fallback closes correctly.
handleGoogleRedirect();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
