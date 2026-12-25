import React from 'react';
import ReactDOM from 'react-dom/client';
import { fontReady } from './render/font';
import { CrashScreen } from './components/CrashScreen';
import { Root } from './Root';
import './index.css';

// Map labels are drawn and measured on a canvas, which would not redraw itself once the font arrives
void fontReady.then(() =>
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <CrashScreen>
        <Root />
      </CrashScreen>
    </React.StrictMode>
  )
);
