import { drawScene, viewHeight } from './art-layout.js';

const MAX_ZOOM = 5;
const STEP = 1.25;

export function setupViewer(getView) {
  const element = id => document.getElementById(id);
  const dialog = element('viewer');
  const stage = element('view-stage');
  const canvas = element('big-preview');
  const select = element('view-select');
  const reset = element('zoom-reset');
  const zoomIn = element('zoom-in');
  const zoomOut = element('zoom-out');
  const pointers = new Map();
  let ownsFullscreen = false;
  let zoom = 1;
  let x = 0;
  let y = 0;
  let fit = 1;

  function apply() {
    const constrain = (value, size, limit) => {
      const max = Math.max(0, (size * fit * zoom - limit) / 2);
      return Math.min(max, Math.max(-max, value));
    };
    x = constrain(x, canvas.width, stage.clientWidth);
    y = constrain(y, canvas.height, stage.clientHeight);
    canvas.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    stage.style.cursor = zoom === 1 ? 'zoom-in' : pointers.size ? 'grabbing' : 'grab';
    zoomIn.disabled = zoom >= MAX_ZOOM;
    zoomOut.disabled = zoom <= 1;
    reset.textContent = Math.round(zoom * 100) + '%';
    reset.setAttribute('aria-label', `Zoom ${reset.textContent}. Restablecer zoom`);
  }

  function fitCanvas() {
    if (!dialog.open) return;
    fit = Math.min(stage.clientWidth / canvas.width, stage.clientHeight / canvas.height);
    canvas.style.width = canvas.width * fit + 'px';
    canvas.style.height = canvas.height * fit + 'px';
    apply();
  }

  function draw() {
    const { state, source } = getView();
    const view = select.value;
    canvas.width = view === 'profile' ? 2560 : 1440;
    canvas.height = Math.round(viewHeight(view, state.device, canvas.width));
    canvas.setAttribute('aria-label', select.selectedOptions[0].textContent);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    drawScene(ctx, view, state.device, 0, 0, canvas.width, canvas.height, source, state.avatar, state, null);
    zoom = 1;
    x = y = 0;
    fitCanvas();
  }

  // Coordinates are relative to the stage center. Keep the pixel beneath the
  // wheel cursor or pinch midpoint fixed while also allowing two-finger panning.
  function move(scale, from = { x: 0, y: 0 }, to = from) {
    const next = Math.max(1, Math.min(MAX_ZOOM, scale));
    x = to.x + (x - from.x) * next / zoom;
    y = to.y + (y - from.y) * next / zoom;
    zoom = next;
    apply();
  }

  function point(event) {
    const rect = stage.getBoundingClientRect();
    return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
  }

  function gesture() {
    const [a, b] = pointers.values();
    if (!b) return { ...a, distance: 1 };
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      distance: Math.max(4, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }

  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, point(event));
    apply();
  });
  stage.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    const before = gesture();
    pointers.set(event.pointerId, point(event));
    const after = gesture();
    move(zoom * after.distance / before.distance, before, after);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stage.addEventListener(type, event => {
      if (pointers.delete(event.pointerId)) apply();
    });
  }
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
    move(zoom * Math.exp(-event.deltaY * unit * .002), point(event));
  }, { passive: false });
  stage.addEventListener('dblclick', event => move(zoom === 1 ? 2 : 1, point(event)));
  stage.tabIndex = 0;
  stage.setAttribute('role', 'group');
  stage.setAttribute('aria-label', 'Usa + y − para cambiar el zoom, las flechas para desplazarte y 0 para restablecer.');
  stage.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    switch (event.key) {
      case '+': case '=': move(zoom * STEP); break;
      case '-': move(zoom / STEP); break;
      case '0': move(1); break;
      case 'ArrowLeft': x += 48; apply(); break;
      case 'ArrowRight': x -= 48; apply(); break;
      case 'ArrowUp': y += 48; apply(); break;
      case 'ArrowDown': y -= 48; apply(); break;
      default: return;
    }
    event.preventDefault();
  });
  zoomIn.addEventListener('click', () => move(zoom * STEP));
  zoomOut.addEventListener('click', () => move(zoom / STEP));
  reset.addEventListener('click', () => move(1));
  select.addEventListener('change', draw);
  new ResizeObserver(fitCanvas).observe(stage);

  // A dialog cannot itself request fullscreen. The modal also works when
  // fullscreen isn't available or the enclosing page blocks the request.
  element('expand').addEventListener('click', () => {
    dialog.showModal();
    draw();
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => {
        if (dialog.open) ownsFullscreen = true;
        else if (document.fullscreenElement === document.documentElement) document.exitFullscreen().catch(() => {});
      }).catch(() => {});
    }
  });
  element('exit-viewer').addEventListener('click', () => dialog.close());
  document.addEventListener('fullscreenchange', () => {
    if (ownsFullscreen && !document.fullscreenElement && dialog.open) dialog.close();
  });
  // The browser's native Escape action closes the modal as well.
  dialog.addEventListener('close', () => {
    pointers.clear();
    canvas.width = canvas.height = 1;
    if (ownsFullscreen && document.fullscreenElement === document.documentElement) {
      document.exitFullscreen().catch(() => {});
    }
    ownsFullscreen = false;
  });
}
