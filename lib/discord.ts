/**
 * lib/discord.ts - Formatação e envio do webhook do Discord.
 *
 * Variável de ambiente obrigatória (server-side apenas):
 *   DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...
 *
 * NUNCA usar NEXT_PUBLIC_* para esta URL.
 */

import type { FingerprintData } from "@/lib/fingerprint";
import { formatDiscordEmbed as buildEmbed } from "@/lib/fingerprint";
import { sanitizeFingerprintForDiscord } from "@/lib/security";

const DEFAULT_COLOR = 0x00ff00;

export interface DiscordEmbed {
  title?: string;
  type?: string;
  description?: string;
  color?: number;
  fields?: DiscordEmbedField[];
  timestamp?: string;
  footer?: { text: string };
}

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface WebhookPayload {
  embeds: DiscordEmbed[];
  allowed_mentions?: { parse: string[] };
}

/**
 * Envia um embed para o webhook do Discord.
 * Inclui `allowed_mentions` vazio para impedir menções (@everyone, @here, etc.).
 */
export async function sendToDiscordWebhook(
  webhookUrl: string,
  embed: DiscordEmbed
): Promise<Response> {
  if (!webhookUrl || webhookUrl.length < 20) {
    throw new Error("Webhook do Discord não configurado corretamente");
  }

  const payload: WebhookPayload = {
    embeds: [embed],
    // Desabilita TODAS as menções no payload
    allowed_mentions: { parse: [] },
  };

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    keepalive: true,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Falha no webhook do Discord: ${response.status} - ${errorText}`
    );
  }

  return response;
}

/**
 * Conveniência: formata o embed a partir dos dados e envia.
 * Aplica sanitização de Markdown antes de enviar.
 */
export async function sendVisitorCaptured(
  data: FingerprintData,
  publicIp: string,
  webhookUrl: string
): Promise<Response> {
  const sanitized = sanitizeFingerprintForDiscord({
    userAgent: data.userAgent,
    platform: data.platform,
    referrer: data.referrer,
    timezone: data.timezone,
    languages: data.languages,
    screenResolution: data.screenResolution,
    webglRenderer: data.webglRenderer,
    webglVendor: data.webglVendor,
    detectedFonts: data.detectedFonts,
    localIPs: data.localIPs,
    canvasHash: data.canvasHash,
    country: data.country,
    city: data.city,
    isp: data.isp,
  });

  const embed = formatDiscordEmbed(sanitized as FingerprintData, publicIp);
  return sendToDiscordWebhook(webhookUrl, embed);
}

/**
 * Wrapper que delega a formatação para lib/fingerprint.ts
 * e converte o resultado para o formato esperado pelo Discord.
 * Aplica escape de Markdown no título e descrição também.
 */
export function formatDiscordEmbed(
  data: FingerprintData,
  publicIp: string
): DiscordEmbed {
  const base = buildEmbed(data, publicIp);
  return {
    title: base.title,
    color: base.color ?? DEFAULT_COLOR,
    description: base.description,
    fields: base.fields,
    timestamp: base.timestamp,
    footer: { text: base.footer },
  };
}