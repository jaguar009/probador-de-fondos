const storageKey = 'probador-de-fondos:avatar-favorites';

function readFavorites() {
  const favorites = new Map();
  try {
    const names = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(names)) {
      for (const name of names) {
        if (typeof name === 'string' && /^[A-Za-z0-9_]{1,20}$/.test(name)) {
          favorites.set(name.toLowerCase(), name);
        }
      }
    }
  } catch {
    // In private browsing the list can still be used in this tab.
  }
  return favorites;
}

export function setupAvatarActions(container, { getState, select, refresh, notify }) {
  container.innerHTML = `
    <button type="button" class="avatar-action" id="avatar-favorite">
      <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 2 15.1 8.5 22.3 9.5 17.1 14.5 18.3 21.6 12 18.2 5.7 21.6 6.9 14.5 1.7 9.5 8.9 8.5Z"/>
      </svg>
      Favorito
    </button>
    <button type="button" class="avatar-action" id="avatar-refresh">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M20 10a8 8 0 1 0 0 5M20 4v6h-6"/>
      </svg>
      Actualizar
    </button>
    <select id="avatar-favorites" class="avatar-favorites" aria-label="Elegir avatar favorito"></select>`;
  const favorite = container.querySelector('#avatar-favorite');
  const refreshButton = container.querySelector('#avatar-refresh');
  const picker = container.querySelector('#avatar-favorites');
  const favorites = readFavorites();

  function renderChoices() {
    picker.hidden = !favorites.size;
    picker.replaceChildren(new Option('Elegir favorito…', ''));
    for (const name of favorites.values()) picker.add(new Option(`@${name}`, name));
  }

  function update() {
    const { requested, loaded, busy } = getState();
    const key = requested.toLowerCase();
    const saved = favorites.get(key);
    const current = loaded?.toLowerCase() === key;
    favorite.disabled = busy || (!saved && !current);
    favorite.setAttribute('aria-pressed', String(Boolean(saved)));
    favorite.querySelector('svg').setAttribute('fill', saved ? 'currentColor' : 'none');
    favorite.title = saved ? `Quitar @${saved} de favoritos`
      : current ? `Añadir @${loaded} a favoritos` : 'Busca un avatar para añadirlo a favoritos';
    favorite.setAttribute('aria-label', favorite.title);
    refreshButton.disabled = busy || !current;
    refreshButton.title = current ? `Actualizar @${loaded} desde Roblox` : 'Actualizar avatar desde Roblox';
    refreshButton.setAttribute('aria-label', refreshButton.title);
  }

  favorite.addEventListener('click', () => {
    const { requested, loaded } = getState();
    const key = requested.toLowerCase();
    const saved = favorites.get(key);
    if (saved) favorites.delete(key);
    else favorites.set(key, loaded);
    renderChoices();
    update();
    try {
      localStorage.setItem(storageKey, JSON.stringify([...favorites.values()]));
      notify(saved ? `@${saved} eliminado de favoritos.` : `@${loaded} añadido a favoritos.`, 'success');
    } catch {
      notify('El cambio en favoritos solo se guardará en esta pestaña.', 'warning');
    }
  });
  refreshButton.addEventListener('click', refresh);
  picker.addEventListener('change', () => {
    const name = picker.value;
    picker.value = '';
    if (name) select(name);
  });
  renderChoices();
  update();
  return update;
}
