// Antes de subir public/ a Pages, ejecutar con Node.js 22.
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('.', import.meta.url));
const categorias = ['Anime', 'Sanrio', 'Animales', 'Música', 'Naturaleza', 'Fantasía', 'Oscuros',
  'Pastel', 'Memes', 'Estilo', 'Cine y TV', 'Autos', 'Festivos', 'Gaming'];
const nombres = new Map(categorias.flatMap(c => [[c, c], [c.normalize('NFD').replace(/\p{M}/gu, ''), c]]));
const fondos = new Map();

// Mismos límites que el probador. Se comprueban cabeceras y dimensiones sin descomprimir la imagen.
const MAX_BYTES = 20_000_000;
function medidas(ancho, alto) {
  return ancho > 0 && alto > 0 && ancho <= 16_384 && alto <= 16_384 && ancho * alto <= 24_000_000;
}

function imagen(b, extension) {
  if (b.length < 25) return false;
  const texto = i => b.toString('latin1', i, i + 4);
  if (extension === 'png') {
    if (b.toString('hex', 0, 8) !== '89504e470d0a1a0a' || b.readUInt32BE(8) !== 13 ||
        texto(12) !== 'IHDR' || !medidas(b.readUInt32BE(16), b.readUInt32BE(20))) return false;
    let datos = false;
    for (let i = 33; i + 12 <= b.length;) {
      const largo = b.readUInt32BE(i), tipo = texto(i + 4);
      if (tipo === 'IDAT' && largo) datos = true;
      if (tipo === 'IEND') return datos && largo === 0 && i + 12 === b.length;
      i += largo + 12;
    }
    return false;
  }
  if (extension === 'webp') {
    if (texto(0) !== 'RIFF' || texto(8) !== 'WEBP' || b.readUInt32LE(4) + 8 !== b.length) return false;
    let lienzo = false;
    for (let i = 12; i + 8 <= b.length;) {
      const tipo = texto(i), largo = b.readUInt32LE(i + 4), p = i + 8;
      if (p + largo > b.length) return false;
      if (tipo === 'VP8X') {
        if (largo !== 10 || !medidas(b.readUIntLE(p + 4, 3) + 1, b.readUIntLE(p + 7, 3) + 1)) return false;
        lienzo = true;
      }
      if (tipo === 'VP8 ' && largo > 10 && b.readUIntLE(p + 3, 3) === 0x2a019d)
        return medidas(b.readUInt16LE(p + 6) & 16383, b.readUInt16LE(p + 8) & 16383);
      if (tipo === 'VP8L' && largo > 5 && b[p] === 0x2f) {
        const n = b.readUInt32LE(p + 1);
        return medidas((n & 16383) + 1, ((n >>> 14) & 16383) + 1);
      }
      if (tipo === 'ANMF' && lienzo && largo > 24)
        return medidas(b.readUIntLE(p + 6, 3) + 1, b.readUIntLE(p + 9, 3) + 1);
      i = p + largo + (largo % 2);
    }
    return false;
  }
  if (b.readUInt16BE(0) !== 0xffd8 || b.readUInt16BE(b.length - 2) !== 0xffd9) return false;
  let marco = false;
  for (let i = 2; i + 4 < b.length;) {
    if (b[i] !== 0xff) return false;
    while (b[i] === 0xff) i++;
    if (i + 3 > b.length) return false;
    const marca = b[i++], largo = b.readUInt16BE(i);
    if (largo < 2 || i + largo >= b.length - 2) return false;
    if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) {
      if (largo < 8 || !medidas(b.readUInt16BE(i + 5), b.readUInt16BE(i + 3))) return false;
      marco = true;
    }
    if (marca === 0xda) return marco && largo >= 6;
    i += largo;
  }
  return false;
}

const visible = s => s.normalize('NFC').replace(/[-_\s]+/gu, ' ').trim();
const codificar = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const aviso = (ruta, motivo) => console.warn('Catálogo: se omite', JSON.stringify(ruta), '—', motivo);

function agregar(ruta, partes, tamano) {
  const archivo = partes.at(-1), ext = /\.(jpe?g|png|webp)$/i.exec(archivo);
  if (!ext) return;
  if (!tamano || tamano > MAX_BYTES) return aviso(archivo, 'archivo vacío o mayor de 20 MB');
  const nombre = visible(archivo.slice(0, -ext[0].length));
  if (!nombre) return aviso(archivo, 'falta el nombre del fondo');
  const bytes = readFileSync(ruta);
  if (!imagen(bytes, ext[1].toLowerCase())) return aviso(archivo, 'formato o dimensiones no válidos');
  const id = 'n-' + createHash('sha256').update(bytes).digest('hex').slice(0, 32);
  if (fondos.has(id)) return aviso(archivo, 'imagen duplicada');
  const title = nombre[0].toLocaleUpperCase('es') + nombre.slice(1);
  const collection = (partes.length === 3 && visible(partes[1])) || 'Novedades';
  const categoria = nombres.get(partes[0].normalize('NFC'));
  const tags = [...new Set([categoria, collection, ...title.split(' ')])];
  const src = './nuevos/' + partes.map(codificar).join('/');
  fondos.set(id, { id, title, tags, collection, categories: [categoria], src });
}

// Solo categorías conocidas y, dentro de ellas, como máximo un nivel de colección.
function recorrer(directorio, partes = []) {
  for (const nombre of readdirSync(directorio).sort()) {
    if (/^[.\s]|[.\s]$|[\p{Cc}\p{Bidi_Control}<>:"/\\|?*\uFFFD]/u.test(nombre)) continue;
    if (!partes.length && !nombres.has(nombre.normalize('NFC'))) continue;
    const ruta = join(directorio, nombre), siguiente = [...partes, nombre];
    try {
      const info = lstatSync(ruta);
      if (info.isSymbolicLink()) continue;
      if (info.isDirectory() && partes.length < 2) recorrer(ruta, siguiente);
      else if (info.isFile() && partes.length) agregar(ruta, siguiente, info.size);
    } catch (error) {
      aviso(siguiente.join('/'), error.code || 'no se pudo leer');
    }
  }
}

function carpetaSegura(ruta, crear = false) {
  const info = lstatSync(ruta, { throwIfNoEntry: false });
  if (!info && crear) mkdirSync(ruta);
  else if (info && !info.isDirectory()) throw new Error('La ruta no es un directorio seguro: ' + ruta);
  return Boolean(info || crear);
}

try {
  const publico = join(raiz, 'public'), catalogo = join(publico, 'catalogo');
  carpetaSegura(publico, true);
  carpetaSegura(catalogo, true);
  const entrada = join(catalogo, 'nuevos');
  try {
    if (carpetaSegura(entrada)) recorrer(entrada);
  } catch (error) {
    aviso('nuevos', error.code || error.message);
  }
  // Reemplazo atómico para no seguir un enlace en nuevos.js ni dejar un archivo parcial.
  const temporal = join(catalogo, '.nuevos-' + randomUUID());
  const json = JSON.stringify([...fondos.values()], null, 2).replace(/</g, '\\u003c');
  writeFileSync(temporal, 'window.NUEVOS = ' + json + ';\n', { flag: 'wx' });
  try {
    renameSync(temporal, join(catalogo, 'nuevos.js'));
  } catch (error) {
    unlinkSync(temporal);
    throw error;
  }
  console.log('Fondos nuevos en el catálogo:', fondos.size);
} catch (error) {
  console.warn('No se pudo preparar nuevos.js. El despliegue continúa.', error.message);
}
