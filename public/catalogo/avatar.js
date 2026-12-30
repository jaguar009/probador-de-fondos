(() => {
  'use strict';

  // El retrato se usa en el selector. El banner solo muestra el cuerpo.
  async function imagen(url, signal) {
    if (!url) return null;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const cancelar = () => img.removeAttribute('src');
    signal?.addEventListener('abort', cancelar, { once: true });
    try {
      img.src = url;
      await img.decode();
      return img;
    } catch {
      return null;
    } finally {
      signal?.removeEventListener('abort', cancelar);
    }
  }

  async function buscar(nombre, signal) {
    const username = String(nombre ?? '').trim().replace(/^@/, '');
    signal?.throwIfAborted();
    if (!/^[a-z0-9_]{1,20}$/i.test(username) || !/[a-z0-9]/i.test(username)) {
      throw new Error('Escribe tu nombre de usuario de Roblox, con o sin @.');
    }

    let datos;
    try {
      const config = await import('../api-config.js');
      const url = new URL('/api/avatar', config.avatarApiOrigin || location.origin);
      url.search = new URLSearchParams({ username });
      const respuesta = await fetch(url, { signal, cache: 'no-store', credentials: 'omit' });
      datos = await respuesta.json();
      if (!respuesta.ok) throw new Error(datos.error || 'No se pudo consultar ese usuario de Roblox.');
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof TypeError || error instanceof SyntaxError) {
        throw new Error('No se pudo conectar con el servicio de avatares. Inténtalo de nuevo.');
      }
      throw error;
    }
    signal?.throwIfAborted();
    if (datos.username?.toLowerCase() !== username.toLowerCase()) {
      throw new Error('No se encontró ese nombre exacto. Usa el @usuario de Roblox.');
    }

    const [cuerpo, cara] = await Promise.all([
      imagen(datos.fullBody, signal),
      imagen(datos.headshot || datos.framedHeadshot, signal),
    ]);
    signal?.throwIfAborted();
    if (!cuerpo) {
      throw new Error('Roblox no devolvió el avatar completo. Inténtalo de nuevo en unos segundos.');
    }

    return {
      nombre: datos.username,
      retrato: (cara || cuerpo).src,
      cuerpo: cuerpo.src,
    };
  }

  function vista(tipo, urlFondo, perfil) {
    const movil = tipo === 'movil';
    const escena = document.createElement('div');
    escena.className = movil ? 'av-perfil av-movil' : 'av-perfil';
    escena.setAttribute('role', 'img');
    const titulo = perfil ? 'Perfil de @' + perfil.nombre : 'Fondo';
    escena.setAttribute('aria-label', titulo + (movil ? ' en móvil' : ' en PC'));

    const capa = (clase, url, avatar) => {
      const img = new Image();
      img.alt = '';
      img.draggable = false;
      img.className = clase;
      if (avatar) img.crossOrigin = 'anonymous';
      img.src = url;
      return img;
    };
    escena.append(capa('av-fondo', urlFondo));
    if (perfil) escena.append(capa('av-cuerpo', perfil.cuerpo, true));
    return escena;
  }

  window.Avatares = { buscar, vista };
})();
