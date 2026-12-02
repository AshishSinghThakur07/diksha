// client/src/main.jsx
// React application entry point

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { AppearanceProvider } from './context/AppearanceContext';
import '@fontsource-variable/geist';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppearanceProvider><App /></AppearanceProvider>
  </React.StrictMode>
);
