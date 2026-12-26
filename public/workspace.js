const $ = id => document.getElementById(id);

export function reviewFile(file) {
  $('quality').hidden = !file;
  if (!file) return;
  const { naturalWidth: width, naturalHeight: height } = file.image;
  const retained = Math.min(width / height * 9 / 16, height / width * 16 / 9);
  const cropped = retained < .99999;
  const checks = [
    ['Dimensiones de 2560 × 1440 px', width === 2560 && height === 1440 && width === file.width],
    ['Formato admitido y hasta 20 MB', file.bytes <= 20_000_000],
    ['RGB sin canal alfa', file.rgb !== false && !file.alpha],
    ['Perfil sRGB verificado', file.color === 'sRGB'],
    ['Encuadre 16:9 sin recorte', !cropped],
  ];
  $('checks').replaceChildren(...checks.map(([name, ok]) => {
    const item = document.createElement('li');
    item.textContent = (ok ? '✓ ' : 'Revisar · ') + name;
    item.dataset.ok = String(ok);
    return item;
  }));
  $('score').value = checks.filter(([, ok]) => ok).length * 20 + '/100';
  $('quality').open = cropped;
  if (cropped) {
    const item = document.createElement('li');
    item.textContent = 'El encuadre inicial conserva el ' + Math.round(retained * 100) + '% de la imagen. Ajusta la posición antes de exportar.';
    $('file-details').hidden = false;
    $('file-details').append(item);
  }
}

export function setupWorkspace() {
  const theme = $('theme');
  function choose(light) {
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    theme.setAttribute('aria-pressed', String(light));
    theme.title = light ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro';
    document.querySelector('meta[name="theme-color"]').content = light ? '#f2f4f3' : '#101415';
  }
  try { choose(localStorage.getItem('probador-theme') === 'light'); } catch { choose(false); }
  theme.onclick = () => {
    choose(document.documentElement.dataset.theme !== 'light');
    try { localStorage.setItem('probador-theme', document.documentElement.dataset.theme); } catch {}
  };
  const links = document.querySelectorAll('.work-tabs a');
  const small = matchMedia('(max-width: 800px)');
  const switches = document.querySelector('.switches');
  switches.open = !small.matches;
  small.addEventListener('change', () => { switches.open = !small.matches; });
  function go(hash) {
    const tab = [...links].find(link => link.hash === hash);
    if (!tab) return;
    const target = $(tab.hash.slice(1));
    if (target.matches('details')) target.open = true;
    target.scrollIntoView({ block: 'start' });
  }
  for (const link of document.querySelectorAll('a[href^="#"]')) {
    link.addEventListener('click', () => go(link.hash));
  }
  let frame;
  function highlight() {
    frame = null;
    let current = links[0];
    for (const link of links) {
      const section = $(link.hash.slice(1));
      if (section.open && section.getBoundingClientRect().top <= innerHeight * .45) current = link;
    }
    for (const link of links) {
      if (link === current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  window.addEventListener('scroll', () => { frame ??= requestAnimationFrame(highlight); }, { passive: true });
  window.addEventListener('hashchange', () => go(location.hash));
  go(location.hash);
  highlight();
  const menu = document.querySelector('.export-menu');
  const close = () => { menu.open = false; };
  document.addEventListener('click', e => { if (!menu.contains(e.target)) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  document.addEventListener('focusin', e => { if (!menu.contains(e.target)) close(); });
  for (const command of menu.querySelectorAll('button')) {
    command.onclick = () => {
      close();
      menu.querySelector('summary').focus({ preventScroll: true });
      $('export-' + command.dataset.export).click();
    };
  }
  let timer;
  const toast = $('toast');
  for (const status of [$('editor-status'), $('sheet-status')]) {
    new MutationObserver(() => {
      clearTimeout(timer);
      toast.textContent = status.textContent;
      toast.hidden = false;
      timer = setTimeout(() => { toast.hidden = true; }, 4000);
    }).observe(status, { childList: true });
  }
}
