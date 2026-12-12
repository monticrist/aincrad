import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '@fontsource/noto-serif-kr/korean-600.css';
import '@fontsource/noto-serif-kr/latin-600.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';
import './styles/game.css';
import './styles/shell.css';
import { App } from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
