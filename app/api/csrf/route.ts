import { NextResponse } from "next/server";
import { generateCsrfToken } from "@/lib/security";

/**
 * GET /api/csrf - Retorna um token CSRF assinado (HMAC) válido por 1 hora.
 * O frontend deve buscar este token antes de chamar POST /api/grab.
 */
export async function GET() {
  const token = generateCsrfToken();
  return NextResponse.json({ token });
}