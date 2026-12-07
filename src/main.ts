import './style.css';
import { ROOM } from './config/room';
import { Game } from './core/Game';
import { loadCharacter, loadModels } from './rendering/models';
import { GUARD_CHARACTER } from './rendering/views';

const root = document.getElementById('app');
if (!root) throw new Error('#app not found');

const loading = document.createElement('div');
loading.className = 'loading';
loading.textContent = '加载中…';
document.body.appendChild(loading);

const names = new Set<string>();
for (const f of ROOM.furniture) if (f.model) names.add(f.model);
for (const d of ROOM.decor) if (d.model) names.add(d.model);

Promise.all([loadModels([...names]), loadCharacter(GUARD_CHARACTER.file)]).finally(() => {
  loading.remove();
  new Game(root);
});
