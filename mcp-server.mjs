import { McpServer, localhostAllowedOrigins } from '@modelcontextprotocol/server';
import { createMcpHandler } from 'agents/mcp/server';
import { z } from 'zod';
import { getAvatar, LookupError } from './avatar-api.mjs';
import {
  cardPlacement,
  circlePlacementFromHeight,
  circlePresets,
  cropWindow,
  equippedCoverage,
  estimateCirclePlacementFromScales,
  heightLevelFromCirclePlacement,
  marketplaceZoom,
  mobileProfileHeight,
  resolveCirclePlacement,
  viewHeight,
  views,
} from './public/art-layout.js';

const WEB_APP_ORIGIN = 'https://jaguar009.github.io/probador-de-fondos/';
const MAX_UPLOAD_BYTES = 20_000_000;
const REQUIRED_WIDTH = 2560;
const REQUIRED_HEIGHT = 1440;
const ACCEPTED_FORMATS = new Set(['JPG', 'JPEG', 'PNG', 'TGA', 'BMP']);

function cleanUsername(value) {
  return value.trim().replace(/^@/, '');
}

function buildPreviewHref(username, mode) {
  const url = new URL(WEB_APP_ORIGIN);
  url.searchParams.set('usuario', username);
  if (mode === 'equipped' || mode === 'actual') {
    url.searchParams.set('fondo', 'actual');
  }
  return url.href;
}

function computeAllViewCrops({ avatar, device, imageWidth, imageHeight, circleHeightLevel, previewCoverage }) {
  const ratio = imageWidth / imageHeight;
  const coverage = previewCoverage ? equippedCoverage : 1;
  const override = typeof circleHeightLevel === 'number'
    ? { mode: 'manual', level: circleHeightLevel }
    : undefined;
  const circle = resolveCirclePlacement(avatar, override);
  const resolvedLevel = heightLevelFromCirclePlacement(circle);

  const crops = {};
  for (const view of views) {
    const refWidth = imageWidth;
    const refHeight = viewHeight(view.id, device, refWidth);
    const window = cropWindow(
      view.id,
      device,
      refWidth,
      refHeight,
      ratio,
      coverage,
      undefined,
      view.id === 'circle' ? circle : undefined,
    );
    crops[view.id] = {
      name: view.name,
      normalized: {
        x: Number(window.x.toFixed(4)),
        y: Number(window.y.toFixed(4)),
        w: Number(window.w.toFixed(4)),
        h: Number(window.h.toFixed(4)),
      },
      pixels: {
        x: Math.round(window.x * imageWidth),
        y: Math.round(window.y * imageHeight),
        width: Math.round(window.w * imageWidth),
        height: Math.round(window.h * imageHeight),
      },
    };
  }

  const circleCrop = crops.circle.normalized;
  const textArcRecommendation = {
    xPercent: Math.round((circleCrop.x + circleCrop.w / 2) * 100),
    yPercent: Math.round((circleCrop.y + circleCrop.h * 0.18) * 100),
    recommendedCurveDegrees: 65,
  };

  return {
    device,
    sourceDimensions: { width: imageWidth, height: imageHeight, aspectRatio: Number(ratio.toFixed(4)) },
    circlePlacement: {
      ...circle,
      zoom: Number(circle.zoom.toFixed(3)),
      x: Number(circle.x.toFixed(3)),
      y: Number(circle.y.toFixed(3)),
      heightLevel: resolvedLevel,
    },
    textArcRecommendation,
    crops,
  };
}

function validateBackgroundSpec({ width, height, format, bytes, hasAlpha, colorProfile, isRgb }) {
  const normalizedFormat = format.toUpperCase();
  const problems = [];
  const notes = [];

  if (!ACCEPTED_FORMATS.has(normalizedFormat)) {
    problems.push('Formato no compatible con Creator Hub. Exporta el archivo como JPG, PNG, BMP o TGA.');
  }
  if (bytes <= 0) {
    problems.push('El archivo no puede estar vacío.');
  } else if (bytes > MAX_UPLOAD_BYTES) {
    problems.push('El archivo supera el límite de 20 MB.');
  }
  if (width !== REQUIRED_WIDTH || height !== REQUIRED_HEIGHT) {
    problems.push(`Roblox requiere exactamente ${REQUIRED_WIDTH} × ${REQUIRED_HEIGHT} píxeles (recibido: ${width} × ${height}).`);
  }
  if (!isRgb) {
    problems.push('La imagen debe estar en RGB de 8 bits/canal (no escala de grises, indexado ni CMYK).');
  }
  if (hasAlpha) {
    problems.push('El archivo contiene un canal alfa o transparencia. Aplana la imagen y exporta en RGB sin alfa.');
  }
  if (colorProfile === 'other') {
    problems.push('El perfil de color detectado no es sRGB. Convierte la imagen a sRGB antes de publicarla.');
  } else if (colorProfile === 'unknown') {
    notes.push('No se especificó perfil de color; asegúrate de exportar en sRGB.');
  }

  return {
    valid: problems.length === 0,
    format: normalizedFormat,
    dimensions: { width, height, requiredWidth: REQUIRED_WIDTH, requiredHeight: REQUIRED_HEIGHT },
    bytes,
    maxBytes: MAX_UPLOAD_BYTES,
    problems,
    notes,
  };
}

function createProbadorMcpServer() {
  const server = new McpServer({
    name: 'probador-de-fondos',
    version: '1.0.0',
  });

  server.registerTool(
    'lookup_roblox_avatar',
    {
      title: 'Buscar avatar y fondo en Roblox',
      description: 'Consulta un @usuario público de Roblox y devuelve sus miniaturas, tipo de avatar (R6/R15), escalas, partes del cuerpo, fondo equipado y el encuadre circular calculado.',
      inputSchema: z.object({
        username: z.string().min(1).max(50).describe('Nombre de usuario de Roblox (con o sin @).'),
        includeOfficial: z.boolean().optional().default(true).describe('Incluir miniaturas oficiales con fondo equipado y estado del fondo actual.'),
      }),
      annotations: {
        readOnlyHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ username, includeOfficial }) => {
      const cleaned = cleanUsername(username);
      try {
        const { value } = await getAvatar(cleaned, includeOfficial);
        const estimatedCircleCrop = estimateCirclePlacementFromScales(
          value.scales,
          value.avatarType,
          value.bodyParts,
        );
        const level = heightLevelFromCirclePlacement(estimatedCircleCrop);
        const result = {
          ...value,
          estimatedCircleCrop: {
            ...estimatedCircleCrop,
            zoom: Number(estimatedCircleCrop.zoom.toFixed(3)),
            x: Number(estimatedCircleCrop.x.toFixed(3)),
            y: Number(estimatedCircleCrop.y.toFixed(3)),
            heightLevel: level,
          },
          previewUrl: buildPreviewHref(value.username, value.equippedBackgroundAssetId ? 'equipped' : 'file'),
        };

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2),
            },
          ],
          structuredContent: result,
        };
      } catch (error) {
        const message = error instanceof LookupError
          ? `${error.message} (${error.code})`
          : 'No se pudo consultar el avatar en Roblox.';
        return {
          isError: true,
          content: [{ type: 'text', text: message }],
        };
      }
    },
  );

  server.registerTool(
    'compute_crop_layout',
    {
      title: 'Calcular recortes del fondo UGC',
      description: 'Calcula las zonas exactas de recorte (Perfil principal, Tarjeta de perfil, Miniatura circular y Tienda) y la posición sugerida del arco superior para un fondo UGC y un avatar de Roblox.',
      inputSchema: z.object({
        username: z.string().min(1).max(50).optional().describe('Opcional: @usuario de Roblox para calcular automáticamente la altura del recorte circular.'),
        avatarType: z.enum(['R6', 'R15']).optional().describe('Tipo de avatar si no pasas username.'),
        scales: z.object({
          height: z.number().min(0.5).max(1.5).optional(),
          width: z.number().min(0.5).max(1.5).optional(),
          head: z.number().min(0.5).max(1.5).optional(),
          depth: z.number().min(0.5).max(1.5).optional(),
          proportion: z.number().min(0).max(1).optional(),
          bodyType: z.number().min(0).max(1).optional(),
        }).optional().describe('Escalas manuales del avatar R15 si no pasas username.'),
        circleHeightLevel: z.number().min(-20).max(120).optional().describe('Ajuste manual de altura circular (-20 a 120).'),
        device: z.enum(['desktop', 'mobile']).optional().default('desktop').describe('Dispositivo de vista previa.'),
        imageWidth: z.number().int().min(1).max(16384).optional().default(REQUIRED_WIDTH).describe('Ancho de la imagen en píxeles (2560 por defecto).'),
        imageHeight: z.number().int().min(1).max(16384).optional().default(REQUIRED_HEIGHT).describe('Alto de la imagen en píxeles (1440 por defecto).'),
        previewCoverage: z.boolean().optional().default(false).describe('True si simulas el recorte central 2/3 de la miniatura pública 930×480.'),
      }),
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ username, avatarType, scales, circleHeightLevel, device, imageWidth, imageHeight, previewCoverage }) => {
      let avatar = scales || avatarType ? { avatarType: avatarType ?? 'R15', scales: scales ?? null, bodyParts: null } : null;
      let resolvedUser = null;

      if (username) {
        try {
          const { value } = await getAvatar(cleanUsername(username), false);
          avatar = value;
          resolvedUser = {
            id: value.id,
            username: value.username,
            displayName: value.displayName,
            avatarType: value.avatarType,
            scales: value.scales,
            bodyParts: value.bodyParts,
          };
        } catch (error) {
          const message = error instanceof LookupError
            ? `${error.message} (${error.code})`
            : 'No se pudo consultar el avatar en Roblox.';
          return {
            isError: true,
            content: [{ type: 'text', text: message }],
          };
        }
      }

      const layout = {
        ...(resolvedUser ? { avatar: resolvedUser } : {}),
        ...computeAllViewCrops({ avatar, device, imageWidth, imageHeight, circleHeightLevel, previewCoverage }),
      };

      return {
        content: [{ type: 'text', text: JSON.stringify(layout, null, 2) }],
        structuredContent: layout,
      };
    },
  );

  server.registerTool(
    'check_background_specs',
    {
      title: 'Validar especificaciones de fondo UGC',
      description: 'Verifica si un archivo candidato cumple los requisitos de Roblox Creator Hub para fondos de perfil (2560 × 1440 px, <= 20 MB, RGB sin alfa, sRGB, JPG/PNG/TGA/BMP).',
      inputSchema: z.object({
        width: z.number().int().positive().describe('Ancho en píxeles.'),
        height: z.number().int().positive().describe('Alto en píxeles.'),
        format: z.enum(['JPG', 'JPEG', 'PNG', 'TGA', 'BMP', 'WEBP', 'OTHER']).describe('Formato de exportación.'),
        bytes: z.number().nonnegative().describe('Tamaño del archivo en bytes.'),
        hasAlpha: z.boolean().optional().default(false).describe('True si el archivo incluye canal alfa / transparencia.'),
        colorProfile: z.enum(['sRGB', 'other', 'unknown']).optional().default('unknown').describe('Perfil de color embebido o exportado.'),
        isRgb: z.boolean().optional().default(true).describe('False si está en escala de grises, indexado o CMYK.'),
      }),
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (input) => {
      const report = validateBackgroundSpec(input);
      return {
        content: [{ type: 'text', text: JSON.stringify(report, null, 2) }],
        structuredContent: report,
      };
    },
  );

  server.registerTool(
    'build_preview_url',
    {
      title: 'Generar enlace de vista previa',
      description: 'Genera la URL directa de Probador de fondos precargada con un @usuario de Roblox y el modo de fondo.',
      inputSchema: z.object({
        username: z.string().min(1).max(50).describe('Nombre de usuario de Roblox (con o sin @).'),
        mode: z.enum(['file', 'equipped', 'archivo', 'actual']).optional().default('file').describe('Vista inicial: file/archivo o equipped/actual.'),
      }),
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ username, mode }) => {
      const cleaned = cleanUsername(username);
      if (!/^[A-Za-z0-9_. -]{1,50}$/.test(cleaned) || !/[A-Za-z0-9]/.test(cleaned)) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'Escribe un @usuario de Roblox válido.' }],
        };
      }
      const previewUrl = buildPreviewHref(cleaned, mode);
      const data = { username: cleaned, mode, previewUrl };
      return {
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        structuredContent: data,
      };
    },
  );

  server.registerResource(
    'roblox-background-specs',
    'probador://specs/roblox-background',
    {
      title: 'Especificaciones oficiales y constantes de recorte UGC',
      description: 'Dimensiones oficiales de Roblox para fondos de perfil y constantes de proyección usadas por Probador de fondos.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const specs = {
        webAppUrl: WEB_APP_ORIGIN,
        uploadRequirements: {
          width: REQUIRED_WIDTH,
          height: REQUIRED_HEIGHT,
          aspectRatio: '16:9',
          maxBytes: MAX_UPLOAD_BYTES,
          acceptedFormats: ['JPG', 'PNG', 'TGA', 'BMP'],
          colorSpace: 'sRGB',
          channels: 'RGB (sin canal alfa)',
        },
        layoutConstants: {
          circlePresets,
          cardPlacement,
          equippedCoverage,
          marketplaceZoom,
          mobileProfileHeight,
          views,
        },
      };
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(specs, null, 2),
          },
        ],
      };
    },
  );

  server.registerPrompt(
    'revisar-fondo-ugc',
    {
      title: 'Revisar fondo UGC para un avatar de Roblox',
      description: 'Prepara un análisis completo de encuadre y especificaciones técnicas para un usuario de Roblox.',
      argsSchema: z.object({
        username: z.string().describe('Usuario de Roblox a inspeccionar.'),
        width: z.string().optional().describe('Ancho actual de la imagen (opcional).'),
        height: z.string().optional().describe('Alto actual de la imagen (opcional).'),
      }),
    },
    ({ username, width, height }) => {
      const dimsNote = width && height ? ` La imagen candidata mide ${width} × ${height} px.` : '';
      return {
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Consulta el avatar de Roblox "${username}" con lookup_roblox_avatar, calcula las zonas exactas de recorte con compute_crop_layout para escritorio y móvil, revisa las especificaciones de exportación${dimsNote} y entrega recomendaciones concretas para evitar que el texto quede tapado por la cabeza o el aro dorado.`,
            },
          },
        ],
      };
    },
  );

  return server;
}

const handlerCache = new Map();

function parseOriginHostname(originValue) {
  if (typeof originValue !== 'string' || !originValue) return null;
  try {
    const parsed = new URL(originValue);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname
      ? parsed.hostname
      : null;
  } catch {
    return null;
  }
}

export function getProbadorMcpHandler(requestUrl, pagesOrigin) {
  const requestHost = new URL(requestUrl).hostname;
  const pagesHost = parseOriginHostname(pagesOrigin);
  const cacheKey = `${requestHost}|${pagesHost ?? ''}`;
  if (handlerCache.has(cacheKey)) {
    return handlerCache.get(cacheKey);
  }

  const allowedOriginHostnames = Array.from(new Set([
    ...localhostAllowedOrigins(),
    requestHost,
    ...(pagesHost ? [pagesHost] : []),
  ]));

  const handler = createMcpHandler(createProbadorMcpServer, {
    route: '/mcp',
    allowedOriginHostnames,
    corsOptions: { origin: '*' },
    onerror(error) {
      console.error(JSON.stringify({
        message: 'mcp request error',
        error: error instanceof Error ? error.message : String(error),
      }));
    },
  });

  if (handlerCache.size >= 8) handlerCache.clear();
  handlerCache.set(cacheKey, handler);
  return handler;
}
