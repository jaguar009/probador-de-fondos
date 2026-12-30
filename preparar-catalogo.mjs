// Antes de subir public/ a Pages, ejecutar con Node.js 22.
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('.', import.meta.url));
const categorias = ['Anime', 'Sanrio', 'Animales', 'Música', 'Naturaleza', 'Fantasía', 'Oscuros',
  'Pastel', 'Memes', 'Estilo', 'Cine y TV', 'Autos', 'Festivos', 'Gaming', 'Retro'];
const nombres = new Map(categorias.flatMap(c => [[c, c], [c.normalize('NFD').replace(/\p{M}/gu, ''), c]]));
const fondos = new Map();

// El historial de GitHub ordena del commit más nuevo al más antiguo. Guardamos
// la primera aparición del contenido, aunque cambie de nombre o categoría.
function fechasDeAlta() {
  const fechas = new Map();
  if (!lstatSync(join(raiz, '.git'), { throwIfNoEntry: false })) return fechas;
  const historial = execFileSync('git', ['log', '--format=%ct', '--raw', '--no-abbrev',
    '--no-renames', '--diff-filter=AM', '--', 'public/catalogo/nuevos'],
    { cwd: raiz, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  let fecha;
  for (const linea of historial.split('\n')) {
    if (/^\d+$/.test(linea)) fecha = Number(linea);
    if (linea.startsWith(':')) fechas.set(linea.split(' ')[3], fecha);
  }
  return fechas;
}
const fechas = fechasDeAlta();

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

function agregar(ruta, partes, { size: tamano, mtimeMs }) {
  const archivo = partes.at(-1), ext = /\.(webp)$/i.exec(archivo);
  if (!ext) return;
  if (!tamano || tamano > MAX_BYTES) return aviso(archivo, 'archivo vacío o mayor de 500 kB');
  const nombre = visible(archivo.slice(0, -ext[0].length));
  if (!nombre) return aviso(archivo, 'falta el nombre del fondo');
  const bytes = readFileSync(ruta);
  if (!imagen(bytes)) return aviso(archivo, 'formato o dimensiones no válidos');
  const id = 'n-' + createHash('sha256').update(bytes).digest('hex').slice(0, 32);
  if (fondos.has(id)) return aviso(archivo, 'imagen duplicada');
  // Git identifica sus blobs con esta cabecera. La mtime solo se usa en copias locales sin historial.
  const blob = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
  const rank = fechas.get(blob) ?? Math.floor(mtimeMs / 1000);
  const title = nombre[0].toLocaleUpperCase('es') + nombre.slice(1);
  const collection = (partes.length === 3 && visible(partes[1])) || 'Novedades';
  const categoria = nombres.get(partes[0].normalize('NFC'));
  const tags = [...new Set([categoria, collection, ...title.split(' ')])];
  const src = './nuevos/' + partes.map(codificar).join('/');
  fondos.set(id, { id, title, tags, collection, categories: [categoria], src, rank });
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
      else if (info.isFile() && partes.length) agregar(ruta, siguiente, info);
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

// Reemplazo atómico para no seguir enlaces ni dejar archivos parciales.
function publicar(catalogo, nombre, contenido) {
  const temporal = join(catalogo, '.catalogo-' + randomUUID());
  writeFileSync(temporal, contenido, { flag: 'wx' });
  try {
    renameSync(temporal, join(catalogo, nombre));
  } catch (error) {
    unlinkSync(temporal);
    throw error;
  }
}

try {
  const publico = join(raiz, 'public'), catalogo = join(publico, 'catalogo');
  carpetaSegura(publico, true);
  carpetaSegura(catalogo, true);
  const entrada = join(catalogo, 'nuevos');
  // El sitio empaqueta public/ completo. Detener la publicación si se intenta servir material sin preparar.
  for (const dir of ['nuevos','imagenes/perfil','panoramicas']){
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
  // La variante de escritorio comparte la ficha, los votos y la fecha del fondo base.
  const panoramicas = join(catalogo, 'panoramicas');
  if (carpetaSegura(panoramicas)) {
    for (const archivo of readdirSync(panoramicas)) {
      const fondo = fondos.get(archivo.slice(0, -5));
      if (!fondo || archivo !== fondo.id + '.webp') {
        throw new Error('Panorámica sin fondo asociado: ' + archivo);
      }
      fondo.srcPC = './panoramicas/' + archivo;
    }
  }
  // El Worker solo admite los identificadores del catálogo publicado.
  const datos = readFileSync(join(catalogo, 'datos.js'), 'utf8');
  const base = JSON.parse(datos.replace(/^\s*window\.FONDOS\s*=\s*/, '').replace(/;\s*$/, ''));
  const ids = [...base.map(v => v.id), ...fondos.keys()];
  if (!ids.length || ids.some(id => typeof id !== 'string' || !/^(?:[a-f0-9]{10}|n-[a-f0-9]{32})$/.test(id))
      || new Set(ids).size !== ids.length) {
    throw new Error('Identificadores del catálogo inválidos o repetidos.');
  }
  const json = JSON.stringify([...fondos.values()], null, 2).replace(/</g, '\\u003c');
  publicar(catalogo, 'nuevos.js', 'window.NUEVOS = ' + json + ';\n');
  publicar(catalogo, 'ids.json', JSON.stringify(ids) + '\n');
  console.log('Fondos nuevos en el catálogo:', fondos.size);
} catch (error) {
  console.error('Publicación detenida.', error.message);process.exitCode=1;
}
