/**
 * OWNER: Common (shared by all members)
 * PURPOSE: Entry point — loads i18n before rendering, then mounts the app.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import './common/i18n/index.js';
import App from './app/App.jsx';
import './index.css';






// ============================================================================
// START THE REACT APP
// ============================================================================
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
