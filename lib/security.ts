/**
 * lib/security.ts - Funções de segurança para as rotas de API.
 *
 * - Validação de Origin/Referer (CSRF)
 * - Rate limiting por IP (em memória; para produção na Vercel, usar KV)
 * - Extração de IP confiável (Vercel headers)
 * - Escape de Markdown do Discord
 * - Token CSRF assinado (HMAC)
 */

import crypto from "crypto";

/* ---------- IP confiável ---------- */

/**
 * Extrai o IP do cliente de headers confiáveis.
 *
 * Na Vercel, `x-forwarded-for` é sobrescrito pela plataforma para prevenir
 * spoofing [citation:18]. `x-vercel-forwarded-for` é idêntico e específico
 * da Vercel. Usamos ele como primário.
 *
 * LIMITAÇÃO: em ambiente local (next dev), esses headers não são injetados
 * pela plataforma. O fallback para `x-forwarded-for` pode ser spoofado
 * localmente. Em produção na Vercel, é confiável.
 */
export function getTrustedIp(request: Request): string | null {
  // Header específico da Vercel (primário)
  const vercelIp = request.headers.get("x-vercel-forwarded-for");
  if (vercelIp) return vercelIp.split(",")[0].trim();

  // Fallback: x-forwarded-for (sobrescrito pela Vercel em produção)
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();

  // Fallback: x-real-ip (idêntico ao x-forwarded-for na Vercel)
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();

  // Sem header confiável (local/dev)
  return null;
}

/* ---------- Validação de Origin/Referer ---------- */

/**
 * Valida o header Origin (ou Referer como fallback) contra uma allowlist.
 * Rejeita se nenhum dos dois estiver presente (fail closed).
 */
export function validateOrigin(
  request: Request,
  allowedOrigins: string[]
): { valid: boolean; origin: string | null } {
  const origin = request.headers.get("origin");
  if (origin && allowedOrigins.includes(origin)) {
    return { valid: true, origin };
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (allowedOrigins.includes(refOrigin)) {
        return { valid: true, origin: refOrigin };
      }
    } catch {
      /* URL inválida */
    }
  }

  return { valid: false, origin: origin || referer };
}

/* ---------- Rate limiting (em memória) ---------- */

/**
 * Rate limiter simples em memória (fixed window).
 *
 * LIMITAÇÃO: em serverless (Vercel), cada invocação pode ser um processo
 * diferente, então o estado em memória NÃO é compartilhado entre invocações.
 * Para produção real, usar um store compartilhado (Upstash Redis, Vercel KV).
 * Este limiter é eficaz em local/dev e como primeira barreira.
 */
const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(
  ip: string,
  limit: number = 5,
  windowMs: number = 60_000
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const key = ip || "unknown";
  const entry = rateLimitStore.get(key);

  if (!entry || now > entry.resetAt) {
    const resetAt = now + windowMs;
    rateLimitStore.set(key, { count: 1, resetAt });
    return { allowed: true, remaining: limit - 1, resetAt };
  }

  if (entry.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: entry.resetAt };
  }

  entry.count++;
  return { allowed: true, remaining: limit - entry.count, resetAt: entry.resetAt };
}

/* ---------- Escape de Markdown do Discord ---------- */

/**
 * Escapa caracteres que o Discord interpreta como Markdown.
 * Também impede menções (@everyone, @here, <@id>) via escape de @ e <.
 *
 * Referência: caracteres que o Discord renderiza como Markdown:
 * \ * _ ~ ` | > [ ] ( ) < @ # -
 * Também escapamos ` e | para evitar code spans e spoilers.
 */
export function escapeDiscordMarkdown(input: string): string {
  if (!input) return "";

  // Limita o tamanho para evitar payloads gigantes
  const truncated = input.slice(0, 500);

  // Escapa caracteres especiais do Markdown do Discord
  return truncated.replace(/[\\*_~`|>\[\]()<@#]/g, "\\$&");
}

/**
 * Sanitiza todos os campos de texto de um FingerprintData antes de
 * inserir no embed do Discord.
 */
export function sanitizeFingerprintForDiscord(data: {
  userAgent: string;
  platform: string;
  referrer: string;
  timezone: string;
  languages: string[];
  screenResolution: string;
  webglRenderer: string;
  webglVendor: string;
  detectedFonts: string[];
  localIPs: string[];
  canvasHash: string;
  country?: string | null;
  city?: string | null;
  isp?: string | null;
}): typeof data {
  return {
    ...data,
    userAgent: escapeDiscordMarkdown(data.userAgent),
    platform: escapeDiscordMarkdown(data.platform),
    referrer: escapeDiscordMarkdown(data.referrer),
    timezone: escapeDiscordMarkdown(data.timezone),
    languages: data.languages.map((l) => escapeDiscordMarkdown(l)),
    screenResolution: escapeDiscordMarkdown(data.screenResolution),
    webglRenderer: escapeDiscordMarkdown(data.webglRenderer),
    webglVendor: escapeDiscordMarkdown(data.webglVendor),
    detectedFonts: data.detectedFonts.map((f) => escapeDiscordMarkdown(f)),
    localIPs: data.localIPs.map((ip) => escapeDiscordMarkdown(ip)),
    canvasHash: escapeDiscordMarkdown(data.canvasHash),
    country: data.country ? escapeDiscordMarkdown(data.country) : data.country,
    city: data.city ? escapeDiscordMarkdown(data.city) : data.city,
    isp: data.isp ? escapeDiscordMarkdown(data.isp) : data.isp,
  };
}

/* ---------- Token CSRF (HMAC) ---------- */

const CSRF_SECRET = process.env.CSRF_SECRET || "dev-secret-change-in-production";

/**
 * Gera um token CSRF assinado (HMAC-SHA256) com timestamp.
 * O token é válido por `maxAgeMs` (padrão: 1 hora).
 *
 * O frontend obtém o token via GET /api/csrf e envia no header
 * `x-csrf-token` no POST /api/grab.
 */
export function generateCsrfToken(): string {
  const timestamp = Date.now().toString();
  const signature = crypto
    .createHmac("sha256", CSRF_SECRET)
    .update(timestamp)
    .digest("hex");
  return `${timestamp}.${signature}`;
}

/**
 * Valida um token CSRF: verifica assinatura e expiração.
 */
export function validateCsrfToken(
  token: string | null,
  maxAgeMs: number = 3_600_000
): boolean {
  if (!token) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;

  const [timestamp, signature] = parts;
  const ts = Number(timestamp);
  if (Number.isNaN(ts) || Date.now() - ts > maxAgeMs) return false;

  const expected = crypto
    .createHmac("sha256", CSRF_SECRET)
    .update(timestamp)
    .digest("hex");

  // Comparação em tempo constante
  try {
    return crypto.timingSafeEqual(
      Buffer.from(signature, "hex"),
      Buffer.from(expected, "hex")
    );
  } catch {
    return false;
  }
}