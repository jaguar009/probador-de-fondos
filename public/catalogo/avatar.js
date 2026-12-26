(() => {
  'use strict';

  // El probador y el catálogo comparten el Worker y la calibración de las miniaturas.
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

    let datos, layout;
    try {
      const [config, arte] = await Promise.all([import('../api-config.js'), import('../art-layout.js')]);
      layout = arte;
      const url = new URL('/api/avatar', config.avatarApiOrigin || location.origin);
      url.search = new URLSearchParams({ username, includeOfficial: '1' });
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

    const [cuerpo, cara, marco, equipado, oficial] = await Promise.all([
      imagen(datos.fullBody, signal),
      imagen(datos.headshot, signal),
      imagen(datos.framedHeadshot, signal),
      imagen(datos.equippedBackground, signal),
      imagen(datos.equippedBackground && (datos.officialHeadshotNoFrame || datos.officialHeadshot), signal),
    ]);
    signal?.throwIfAborted();
    if (!cuerpo || !(cara || marco)) {
      throw new Error('Roblox no devolvió el avatar completo. Inténtalo de nuevo en unos segundos.');
    }

    // Solo se usa el fondo equipado para inferir el recorte del aro, nunca como fondo del catálogo.
    const cobertura = datos.equippedBackgroundVariant === 'preview' ? layout.equippedCoverage : 1;
    const calibracion = oficial && cara && equipado
      ? layout.calibrateCirclePlacement(oficial, cara, equipado, cobertura, !datos.officialHeadshotNoFrame)
      : null;
    return {
      nombre: datos.username,
      retrato: (cara || marco).src,
      cuerpo: cuerpo.src,
      aro: (marco || cara).src,
      recorte: calibracion || layout.resolveCirclePlacement(datos),
    };
  }

  function vista(tipo, urlFondo, perfil) {
    const movil = tipo === 'movil';
    const escena = document.createElement('div');
    escena.className = movil ? 'av-perfil av-movil' : 'av-perfil';
    escena.setAttribute('role', 'img');
    escena.setAttribute('aria-label', `Perfil de @${perfil.nombre} en ${movil ? 'móvil' : 'PC'}`);

    const capa = (clase, url, avatar) => {
      const img = new Image();
      img.alt = '';
      img.draggable = false;
      img.className = clase;
      if (avatar) img.crossOrigin = 'anonymous';
      img.src = url;
      return img;
    };
    const fondo = capa('av-fondo', urlFondo);
    const ajustar = () => {
      if (fondo.naturalHeight) {
        escena.style.setProperty('--av-proporcion', fondo.naturalWidth / fondo.naturalHeight);
      }
    };
    if (fondo.complete) ajustar();
    else fondo.addEventListener('load', ajustar, { once: true });

    const aro = document.createElement('div');
    aro.className = 'av-aro';
    const { x, y, zoom } = perfil.recorte;
    aro.style.setProperty('--av-x', x);
    aro.style.setProperty('--av-y', y);
    aro.style.setProperty('--av-zoom', zoom);
    aro.append(fondo.cloneNode(), capa('av-cara', perfil.aro, true));
    escena.append(fondo, capa('av-cuerpo', perfil.cuerpo, true), aro);
    return escena;
  }

  window.Avatares = { buscar, vista };
})();
