import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { bootSync } from './sync/boot';
import '@fontsource-variable/inter/opsz.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/nav.css';
import './styles/workspace.css';
import './styles/groceries.css';

// Retour de la connexion Google, ou renouvellement silencieux (la page part alors chez Google).
if (bootSync()) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
