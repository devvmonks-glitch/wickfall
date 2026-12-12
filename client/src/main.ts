import './ui/styles.css';
import { App } from './App';
import { supportsWebGL2 } from './render/GameRenderer';
import { el } from './ui/dom';

function fatal(message: string): void {
  document.body.append(el('div', { id: 'fatal', textContent: message }));
}

if (!supportsWebGL2()) {
  fatal('Wickfall needs WebGL 2, which this browser or device does not provide. Check chrome://gpu.');
} else {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    fatal('The graphics context was lost (the GPU reset or ran out of memory). Reload the page.');
  });
  void new App(canvas).start();
}
