// Antes de subir public/ a Pages, ejecutar con Node.js 22.
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('.', import.meta.url));
const categorias = ['Anime', 'Sanrio', 'Animales', 'Música', 'Naturaleza', 'Fantasía', 'Oscuros',
  'Pastel', 'Memes', 'Estilo', 'Cine y TV', 'Autos', 'Festivos', 'Gaming', 'Retro'];
const nombres = new Map(categorias.flatMap(c => [[c, c], [c.normalize('NFD').replace(/\p{M}/gu, ''), c]]));
const fondos = new Map();

// Solo se sirven recortes ya preparados localmente. No se aceptan fotos completas.
const MAX_BYTES = 500000
function imagen(b) {
  if (b.length < 46 || b.length>MAX_BYTES) return false;
  return b.toString('ascii',0,4)==='RIFF' && b.readUInt32LE(4)+8===b.length &&
    b.toString('ascii',8,16)==='WEBPVP8 ' && b.readUIntLE(23,3)===0x2a019d &&
    (b.readUInt16LE(26)&16383)===776 && (b.readUInt16LE(28)&16383)===240 &&
    b.toString('ascii',b.length-16,b.length-12)==='FCVP' && b.toString('ascii',b.length-8)==='FC-ver01'
}
const visible = s => s.normalize('NFC').replace(/[-_\s]+/gu, ' ').trim();
const codificar = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const aviso = (ruta, motivo) => console.warn('Catálogo: se omite', JSON.stringify(ruta), '—', motivo);

function agregar(ruta, partes, tamano) {
  const archivo = partes.at(-1), ext = /\.(webp)$/i.exec(archivo);
  if (!ext) return;
  if (!tamano || tamano > MAX_BYTES) return aviso(archivo, 'archivo vacío o mayor de 500 kB');
  const nombre = visible(archivo.slice(0, -ext[0].length));
  if (!nombre) return aviso(archivo, 'falta el nombre del fondo');
  const bytes = readFileSync(ruta);
  if (!imagen(bytes)) return aviso(archivo, 'formato o dimensiones no válidos');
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
  // El sitio empaqueta public/ completo. Detener la publicación si se intenta servir material sin preparar.
  for (const dir of ['nuevos','imagenes/perfil']){
    const root=join(catalogo,dir)
    if(!carpetaSegura(root))continue
    for(const file of readdirSync(root,{recursive:true})){
      const route=join(root,file), stat=lstatSync(route)
      if(stat.isDirectory() || (stat.isFile()&&file.endsWith('.gitkeep')&&stat.size===0))continue
      if(!stat.isFile() || !/\.webp$/i.test(file) || stat.size>MAX_BYTES || !imagen(readFileSync(route)))
        throw Error('Imagen sin protección en '+dir+'. Preparar una vista protegida en el equipo antes de subirla.')
    }
  }
  for(const name of readdirSync(join(catalogo,'imagenes'))) if(!['pc','movil','perfil'].includes(name))throw Error('Carpeta no prevista en imagenes')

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
  console.error('Publicación detenida.', error.message);process.exitCode=1;
}