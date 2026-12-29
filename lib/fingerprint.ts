/**
 * lib/fingerprint.ts - Utilitários de fingerprinting e enriquecimento geoip.
 *
 * Tipo compartilhado entre frontend e backend para manter o formato
 * consistente dos dados coletados.
 */

export interface FingerprintData {
  userAgent: string;
  canvasHash: string;
  localIPs: string[];
  webglRenderer: string;
  webglVendor: string;
  hardwareConcurrency: number;
  deviceMemory: number | null;
  screenResolution: string;
  colorDepth: number;
  pixelRatio: number;
  platform: string;
  languages: string[];
  timezone: string;
  utcOffset: number;
  referrer: string;
  localStorageKeys: string[];
  cookieNames: string[];
  detectedFonts: string[];

  // Preenchidos no backend via geoip-lite
  country?: string | null;
  city?: string | null;
  isp?: string | null;

  // IP público enviado pelo frontend
  publicIp?: string | null;
}

/* ---------- Canvas hash ---------- */

/**
 * Gera um hash estável a partir do dataURL do canvas.
 * Muda quando GPU/driver mudam, mas é relativamente estável
 * entre sessões no mesmo dispositivo/navegador.
 */
export function generateCanvasHash(dataURL: string): string {
  if (!dataURL || dataURL.length === 0) return "0".repeat(32);

  let hash = 0;
  for (let i = 0; i < dataURL.length; i++) {
    hash = (hash << 5) - hash + dataURL.charCodeAt(i);
    hash |= 0; // 32-bit signed
  }
  return Math.abs(hash).toString(16).padStart(32, "0");
}

/* ---------- Detecção de fontes ---------- */

/**
 * Verifica se uma fonte específica está disponível medindo a largura
 * do texto renderizado e comparando com a fonte de fallback.
 */
export function isFontAvailable(
  fontName: string,
  testText: string = "mmmmmmmmmmlli"
): boolean {
  if (typeof window === "undefined" || !document) return false;

  try {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return false;

    const baselines: Record<string, number> = {};
    for (const base of ["monospace", "sans-serif", "serif"]) {
      ctx.font = `72px ${base}`;
      baselines[base] = ctx.measureText(testText).width;
    }

    for (const base of ["monospace", "sans-serif", "serif"]) {
      ctx.font = `72px ${fontName}, ${base}`;
      const w = ctx.measureText(testText).width;
      if (w !== baselines[base]) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Detecta todas as fontes comuns presentes no ambiente.
 */
export function detectAvailableFonts(
  testText: string = "mmmmmmmmmmlli"
): string[] {
  if (typeof window === "undefined" || !document) return [];

  try {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) return [];

    const fontList = [
      "Arial", "Helvetica", "Times New Roman", "Georgia", "Verdana",
      "Trebuchet MS", "Tahoma", "Impact", "Arial Black", "Comic Sans MS",
      "Palatino", "Bookman", "Segoe UI", "Roboto", "Ubuntu", "Lato",
      "Open Sans", "Droid Sans", "Geneva", "Lucida Grande", "Lucida Sans",
      "Fira Sans", "Quicksand", "Oswald", "Raleway", "monospace",
    ];

    const baselines: Record<string, number> = {};
    for (const base of ["monospace", "sans-serif", "serif"]) {
      ctx.font = `72px ${base}`;
      baselines[base] = ctx.measureText(testText).width;
    }

    const detected: string[] = [];
    for (const font of fontList) {
      let found = false;
      for (const base of ["monospace", "sans-serif", "serif"]) {
        ctx.font = `72px ${font}, ${base}`;
        const w = ctx.measureText(testText).width;
        if (w !== baselines[base]) {
          found = true;
          break;
        }
      }
      if (found) detected.push(font);
    }
    return detected;
  } catch {
    return [];
  }
}

/* ---------- Enriquecimento geoip ---------- */

export interface GeoipData {
  country: string | null;
  city: string | null;
  region: string | null;
  isp: string | null;
  coordinates: [number, number] | null;
}

/**
 * Formata o resultado bruto do geoip-lite.
 * geoip-lite retorna { country, city, region, org, ll: [lon, lat] }.
 */
export function enrichGeoip(geoipResult: any): GeoipData {
  let country: string | null = null;
  let city: string | null = null;
  let region: string | null = null;
  let isp: string | null = null;
  let coordinates: [number, number] | null = null;

  if (geoipResult) {
    country = geoipResult.country || null;
    city = geoipResult.city || null;
    region = geoipResult.region || null;
    isp = geoipResult.org || null;

    if (
      geoipResult.ll &&
      Array.isArray(geoipResult.ll) &&
      geoipResult.ll.length === 2
    ) {
      coordinates = [geoipResult.ll[0], geoipResult.ll[1]];
    }
  }

  return { country, city, region, isp, coordinates };
}

/* ---------- Embed do Discord ---------- */

export interface DiscordEmbedData {
  title: string;
  color: number;
  description: string;
  fields: Array<{
    name: string;
    value: string;
    inline?: boolean;
  }>;
  timestamp: string;
  footer: string;
}

/**
 * Monta o embed do Discord a partir dos dados coletados.
 * Cor dinâmica: verde (IP público), amarelo (VPN/proxy), vermelho (local).
 */
export function formatDiscordEmbed(
  data: FingerprintData,
  publicIp: string
): DiscordEmbedData {
  const ipClassified = classifyIp(publicIp);
  let color: number;

  switch (ipClassified) {
    case "vpn":
    case "proxy":
      color = 0xffff00;
      break;
    case "local":
      color = 0xff0000;
      break;
    default:
      color = 0x00ff00;
  }

  const locationDesc = data.city
    ? `${data.city}, ${data.country || "Unknown"} via ${data.isp || "Unknown ISP"}`
    : "Unknown location";

  const embed: DiscordEmbedData = {
    title: `Sessão registrada: ${publicIp}`,
    color,
    description: `Novo acesso de ${locationDesc}.`,
    fields: [
      {
        name: "🌐 Rede",
        value: `
- **IP público:** \`${publicIp}\`
- **IPs locais:** ${
          data.localIPs.length > 0
            ? data.localIPs.map((ip) => `\`${ip}\``).join(", ")
            : "nenhum detectado"
        }
- **ISP:** ${data.isp || "desconhecido"}
- **Cidade:** ${data.city || "desconhecida"}
- **País:** ${data.country || "desconhecido"}
        `.trim(),
      },
      {
        name: "💻 Dispositivo",
        value: `
- **OS:** ${data.platform}
- **Navegador:** ${getBrowserName(data.userAgent)}
- **GPU:** ${data.webglRenderer || "desconhecida"}
- **Núcleos de CPU:** ${data.hardwareConcurrency}
- **RAM:** ${
          data.deviceMemory ? `${data.deviceMemory} GB (estimado)` : "desconhecida"
        }
        `.trim(),
      },
      {
        name: "🔍 Fingerprint",
        value: `
- **Canvas hash:** \`${data.canvasHash.substring(0, 16)}...\`
- **Fontes detectadas:** ${
          data.detectedFonts.length > 0
            ? data.detectedFonts.join(", ")
            : "nenhuma"
        }
- **WebGL vendor:** ${data.webglVendor || "desconhecido"}
        `.trim(),
      },
      {
        name: "📍 Contexto",
        value: `
- **Referrer:** ${data.referrer || "direto/nenhum"}
- **Timezone:** ${data.timezone} (UTC${
          data.utcOffset > 0 ? "-" : "+"
        }${Math.abs(data.utcOffset) / 60}:00)
- **Idioma:** ${data.languages[0] || "en-US"}
- **Resolução:** ${data.screenResolution}
- **Pixel ratio:** ${data.pixelRatio}
        `.trim(),
      },
    ],
    timestamp: new Date().toISOString(),
    footer: `Session Monitor | ${new Date().toLocaleString()}`,
  };

  return embed;
}

/* ---------- Helpers internos ---------- */

function classifyIp(ip: string): "local" | "vpn" | "proxy" | "public" {
  if (!ip) return "public";

  const privateRanges = [
    /^10\./,
    /^172\.1[6-9]\./,
    /^172\.2[0-9]\./,
    /^172\.3[0-1]\./,
    /^192\.168\./,
    /^127\./,
    /^::1$/,
    /^fe80:/,
    /^fc00:/,
  ];
  for (const r of privateRanges) if (r.test(ip)) return "local";

  if (/^(104|132|162|168|173|198|204|207|208|209|216|222|23\.77)\./.test(ip)) {
    return "vpn";
  }
  return "public";
}

function getBrowserName(userAgent: string): string {
  const ua = userAgent.toLowerCase();
  if (ua.includes("chrome") && !ua.includes("edge")) return "Chrome";
  if (ua.includes("edge")) return "Edge";
  if (ua.includes("firefox")) return "Firefox";
  if (ua.includes("safari") && !ua.includes("chrome")) return "Safari";
  if (ua.includes("opera") || ua.includes("opr")) return "Opera";
  return "Navegador desconhecido";
}