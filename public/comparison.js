import { views } from './art-layout.js';

function buildSwipe(container) {
  container.innerHTML = `
    <div class="swipe-toolbar">
      <label>Comparar en <select></select></label>
      <span class="swipe-values" aria-hidden="true"></span>
    </div>
    <div class="swipe-stage">
      <canvas aria-hidden="true"></canvas>
      <canvas aria-hidden="true"></canvas>
      <span class="swipe-divider" aria-hidden="true"></span>
      <input type="range" min="0" max="100" value="50" aria-label="Porcentaje visible del fondo A">
    </div>`;
  const select = container.querySelector('select');
  for (const view of views) select.add(new Option(view.name, view.id));
  const slider = container.querySelector('input');
  const values = container.querySelector('.swipe-values');
  const setPosition = () => {
    const a = slider.valueAsNumber;
    container.style.setProperty('--split', `${a}%`);
    values.textContent = `A ${a}% · B ${100 - a}%`;
    slider.setAttribute('aria-valuetext', `Fondo A ${a}%, fondo B ${100 - a}%`);
  };
  slider.addEventListener('input', setPosition);
  setPosition();
}

// Reuse the rendered tiles so dragging the divider never redraws a scene.
export function renderSwipe(container, columns) {
  if (!container.firstElementChild) buildSwipe(container);
  const select = container.querySelector('select');
  select.onchange = () => renderSwipe(container, columns);

  const sources = columns.querySelectorAll(`.design-tile-${select.value} canvas`);
  container.hidden = sources.length !== 2;
  if (container.hidden) return;

  const stage = container.querySelector('.swipe-stage');
  stage.dataset.view = select.value;
  stage.querySelectorAll('canvas').forEach((canvas, index) => {
    const source = sources[index];
    canvas.width = source.width;
    canvas.height = source.height;
    canvas.getContext('2d').drawImage(source, 0, 0);
  });
}
