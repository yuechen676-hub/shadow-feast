import './style.css';
import { Game } from './core/Game';

const root = document.getElementById('app');
if (!root) throw new Error('#app not found');
new Game(root);
