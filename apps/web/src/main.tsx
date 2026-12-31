import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '@fontsource/noto-serif-kr/600.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';
import './styles/game.css';
import './styles/shell.css';
import './styles/hunting.css';
import './styles/knowledge.css';
import './styles/battle.css';
import './styles/stories.css';
import './styles/layout.css';
import { App } from './App.tsx';
import { rememberInvite } from './lib/invite.ts';

rememberInvite();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
