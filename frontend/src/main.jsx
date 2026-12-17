import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/fraunces/400.css';
import '@fontsource/fraunces/400-italic.css';
import '@fontsource/fraunces/600.css';
import '@fontsource/fraunces/600-italic.css';
import '@fontsource/hanken-grotesk/400.css';
import '@fontsource/hanken-grotesk/500.css';
import '@fontsource/hanken-grotesk/600.css';
import '@fontsource/hanken-grotesk/700.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/pages.css';
import './styles/vibrant.css'; // the vivid layer: remove this one line to return to the quieter paper look
import App from './App.jsx';
import { initPointerGlow } from './lib/pointerGlow.js';
import { AuthProvider } from './lib/auth.jsx';
import { DraftProvider } from './lib/draft.jsx';
import { ToastProvider } from './lib/toast.jsx';

initPointerGlow();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <DraftProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </DraftProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
