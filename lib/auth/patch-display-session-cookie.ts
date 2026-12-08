import { decode } from "@auth/core/jwt";
import type { Role } from "@prisma/client";

import { DISPLAY_SESSION_MAX_AGE_SECONDS } from "@/lib/auth/display-session";

function getSetCookieLines(headers: Headers): string[] {
  const headersWithGetSetCookie = headers as Headers & {
    getSetCookie?: () => string[];
  };
  if (typeof headersWithGetSetCookie.getSetCookie === "function") {
    return headersWithGetSetCookie.getSetCookie();
  }
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

function sessionCookieNameFromLine(line: string): string | null {
  const name = line.split("=", 1)[0]?.trim();
  if (!name?.includes("authjs.session-token")) return null;
  return name;
}

function extractCookieValue(line: string): string | null {
  const eq = line.indexOf("=");
  if (eq === -1) return null;
  const semi = line.indexOf(";");
  const raw = semi === -1 ? line.slice(eq + 1) : line.slice(eq + 1, semi);
  const value = raw.trim();
  return value.length > 0 ? value : null;
}

function patchMaxAge(line: string, maxAgeSeconds: number): string {
  const withoutMaxAge = line.replace(/;\s*Max-Age=[^;]*/gi, "");
  const withoutExpires = withoutMaxAge.replace(/;\s*Expires=[^;]*/gi, "");
  const expires = new Date(Date.now() + maxAgeSeconds * 1000).toUTCString();
  return `${withoutExpires}; Max-Age=${maxAgeSeconds}; Expires=${expires}`;
}

function assembleSessionCookieChunks(
  lines: string[]
): { salt: string; value: string } | null {
  const chunks: Array<{ index: number; value: string; name: string }> = [];
  for (const line of lines) {
    const name = sessionCookieNameFromLine(line);
    if (!name) continue;
    const value = extractCookieValue(line);
    if (!value) continue;
    const indexMatch = name.match(/\.(\d+)$/);
    const index = indexMatch ? Number(indexMatch[1]) : 0;
    chunks.push({ index, value, name });
  }
  if (chunks.length === 0) return null;
  chunks.sort((a, b) => a.index - b.index);
  const salt = chunks[0]!.name.replace(/\.\d+$/, "");
  return { salt, value: chunks.map((chunk) => chunk.value).join("") };
}

export async function sessionCookieRoleFromRequestCookies(
  cookies: Array<{ name: string; value: string }>,
  secret: string
): Promise<Role | undefined> {
  const lines = cookies
    .filter((entry) => entry.name.includes("authjs.session-token"))
    .map((entry) => `${entry.name}=${entry.value}`);
  const assembled = assembleSessionCookieChunks(lines);
  if (!assembled) return undefined;
  return tokenRoleFromSessionValue(assembled.value, assembled.salt, secret);
}

async function tokenRoleFromSessionValue(
  value: string,
  salt: string,
  secret: string
): Promise<Role | undefined> {
  try {
    const payload = await decode({
      token: value,
      secret,
      salt,
    });
    return payload?.role as Role | undefined;
  } catch {
    return undefined;
  }
}

/** Extends Set-Cookie Max-Age/Expires for DISPLAY JWT sessions (Auth.js defaults to 8h). */
export async function patchDisplaySessionCookiesOnResponse(
  response: Response,
  secret: string | undefined
): Promise<Response> {
  if (!secret) return response;

  const lines = getSetCookieLines(response.headers);
  if (lines.length === 0) return response;

  const sessionLines = lines.filter((line) => sessionCookieNameFromLine(line));
  const assembled = assembleSessionCookieChunks(sessionLines);
  const role = assembled
    ? await tokenRoleFromSessionValue(assembled.value, assembled.salt, secret)
    : undefined;

  if (role !== "DISPLAY") return response;

  const patched = lines.map((line) => {
    if (!sessionCookieNameFromLine(line)) return line;
    return patchMaxAge(line, DISPLAY_SESSION_MAX_AGE_SECONDS);
  });

  const headers = new Headers(response.headers);
  headers.delete("set-cookie");
  for (const line of patched) {
    headers.append("set-cookie", line);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}