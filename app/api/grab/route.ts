import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";

import type { FingerprintData } from "@/lib/fingerprint";
import { enrichGeoip } from "@/lib/fingerprint";
import { sendToDiscordWebhook, formatDiscordEmbed } from "@/lib/discord";
import {
  getTrustedIp,
  validateOrigin,
  checkRateLimit,
  validateCsrfToken,
  sanitizeFingerprintForDiscord,
} from "@/lib/security";

/* ---------- Schema de validação (Zod) ---------- */

const fingerprintSchema = z.object({
  userAgent: z.string().max(1000),
  canvasHash: z.string().max(100),
  localIPs: z.array(z.string().max(50)).max(20),
  webglRenderer: z.string().max(500),
  webglVendor: z.string().max(500),
  hardwareConcurrency: z.number().int().min(0).max(1024),
  deviceMemory: z.number().nullable(),
  screenResolution: z.string().max(50),
  colorDepth: z.number().int().min(0).max(100),
  pixelRatio: z.number().min(0).max(100),
  platform: z.string().max(200),
  languages: z.array(z.string().max(50)).max(20),
  timezone: z.string().max(100),
  utcOffset: z.number().int().min(-1000).max(1000),
  referrer: z.string().max(2000),
  localStorageKeys: z.array(z.string().max(200)).max(100),
  cookieNames: z.array(z.string().max(200)).max(100),
  detectedFonts: z.array(z.string().max(100)).max(100),
  publicIp: z.string().max(50).nullable().optional(),
});

/* ---------- Allowlist de origins ---------- */

/**
 * Origins permitidos para POST /api/grab.
 * Em produção na Vercel, adicione o domínio do deploy.
 * Em local, localhost:3000.
 */
function getAllowedOrigins(): string[] {
  const origins: string[] = ["http://localhost:3000", "http://127.0.0.1:3000"];
  if (process.env.VERCEL_URL) {
    origins.push(`https://${process.env.VERCEL_URL}`);
  }
  if (process.env.NEXT_PUBLIC_SITE_URL) {
    origins.push(process.env.NEXT_PUBLIC_SITE_URL);
  }
  return origins;
}

/* ---------- POST /api/grab ---------- */

export async function POST(request: NextRequest) {
  try {
    // 1. Validar Origin/Referer (CSRF layer 1)
    const originCheck = validateOrigin(request, getAllowedOrigins());
    if (!originCheck.valid) {
      return NextResponse.json(
        { success: false, error: "Origem não permitida" },
        { status: 403 }
      );
    }

    // 2. Rate limit por IP confiável (Vercel header)
    const ip = getTrustedIp(request) || "unknown";
    const rate = checkRateLimit(ip, 5, 60_000); // 5 req/min
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: "Muitas requisições. Tente novamente em instantes." },
        {
          status: 429,
          headers: {
            "Retry-After": Math.ceil((rate.resetAt - Date.now()) / 1000).toString(),
          },
        }
      );
    }

    // 3. Validar token CSRF (header x-csrf-token)
    const csrfToken = request.headers.get("x-csrf-token");
    if (!validateCsrfToken(csrfToken)) {
      return NextResponse.json(
        { success: false, error: "Token CSRF inválido ou expirado" },
        { status: 403 }
      );
    }

    // 4. Parse e validação do body com Zod
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Body JSON inválido" },
        { status: 400 }
      );
    }

    const parsed = fingerprintSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Payload fora do schema",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const body = parsed.data as FingerprintData;

    // 5. IP público: usar o IP confiável do header (NÃO confiar no body.publicIp)
    //    O body.publicIp é apenas informativo; o IP real vem do header da Vercel.
    const publicIp = ip !== "unknown" ? ip : (body.publicIp || "UNKNOWN");

    // 6. Enriquecimento geoip-lite (corrigido: usar lookup direto)
    let geo: { country: string | null; city: string | null; isp: string | null } = {
      country: null,
      city: null,
      isp: null,
    };
    try {
      const geoip: any = await import("geoip-lite");
      // geoip-lite exporta `lookup` como função no módulo (não em .default)
      const lookupFn = geoip.lookup ?? geoip.default?.lookup ?? geoip.default;
      const lookup = typeof lookupFn === "function" ? lookupFn(publicIp) : null;
      const enriched = enrichGeoip(lookup);
      geo = {
        country: enriched.country,
        city: enriched.city,
        isp: enriched.isp,
      };
    } catch (e) {
      console.warn("geoip-lite indisponível:", e instanceof Error ? e.message : e);
    }

    // 7. Sanitizar dados para o Discord (escape de Markdown)
    const sanitized = sanitizeFingerprintForDiscord({
      userAgent: body.userAgent,
      platform: body.platform,
      referrer: body.referrer,
      timezone: body.timezone,
      languages: body.languages,
      screenResolution: body.screenResolution,
      webglRenderer: body.webglRenderer,
      webglVendor: body.webglVendor,
      detectedFonts: body.detectedFonts,
      localIPs: body.localIPs,
      canvasHash: body.canvasHash,
      country: geo.country,
      city: geo.city,
      isp: geo.isp,
    });

    // 8. Montar embed
    const embed = formatDiscordEmbed(
      { ...sanitized, country: geo.country, city: geo.city, isp: geo.isp } as FingerprintData,
      publicIp
    );
    embed.description = `Visitante de ${sanitized.city || "cidade desconhecida"}, ${
      sanitized.country || "país desconhecido"
    } via ${sanitized.isp || "ISP desconhecido"}.`;

    // 9. Enviar ao Discord (variável server-side, SEM NEXT_PUBLIC_)
    const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
    if (!webhookUrl) {
      console.error("DISCORD_WEBHOOK_URL não configurada");
      return NextResponse.json(
        { success: false, error: "webhook não configurado" },
        { status: 500 }
      );
    }

    const res = await sendToDiscordWebhook(webhookUrl, embed);
    return NextResponse.json({ success: true, status: res.status });
  } catch (err) {
    console.error("Erro em /api/grab:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { success: false, error: "request inválido" },
      { status: 400 }
    );
  }
}

/* ---------- GET /api/grab (health check) ---------- */

export async function GET() {
  return NextResponse.json({ status: "ok" });
}