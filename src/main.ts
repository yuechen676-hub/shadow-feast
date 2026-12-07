import './style.css';
import { ROOM } from './config/room';
import { Game } from './core/Game';
import { loadModels } from './rendering/models';

const root = document.getElementById('app');
if (!root) throw new Error('#app not found');

const loading = document.createElement('div');
loading.className = 'loading';
loading.textContent = '加载中…';
document.body.appendChild(loading);

const names = new Set<string>();
for (const f of ROOM.furniture) if (f.model) names.add(f.model);
for (const d of ROOM.decor) if (d.model) names.add(d.model);

loadModels([...names]).finally(() => {
  loading.remove();
  new Game(root);
});
