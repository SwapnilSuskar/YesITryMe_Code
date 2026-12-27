export interface JwtPayload {
  exp?: number;
  userId?: string;
  role?: string;
}

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64ToBytes(input: string): number[] | null {
  const sanitized = input.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (sanitized.length === 0) {
    return [];
  }
  if (sanitized.length % 4 === 1) {
    return null;
  }

  const bytes: number[] = [];
  let buffer = 0;
  let bitsCollected = 0;

  for (let i = 0; i < sanitized.length; i += 1) {
    const idx = BASE64_CHARS.indexOf(sanitized.charAt(i));
    if (idx === -1) {
      return null;
    }

    buffer = (buffer << 6) | idx;
    bitsCollected += 6;

    if (bitsCollected >= 8) {
      bitsCollected -= 8;
      bytes.push((buffer >> bitsCollected) & 0xff);
    }
  }

  return bytes;
}

function decodeUtf8Bytes(bytes: number[]): string {
  let out = '';
  let i = 0;

  while (i < bytes.length) {
    const byte1 = bytes[i++];
    if (byte1 < 0x80) {
      out += String.fromCharCode(byte1);
    } else if (byte1 >= 0xc0 && byte1 < 0xe0 && i < bytes.length) {
      const byte2 = bytes[i++];
      out += String.fromCharCode(((byte1 & 0x1f) << 6) | (byte2 & 0x3f));
    } else if (byte1 >= 0xe0 && byte1 < 0xf0 && i + 1 < bytes.length) {
      const byte2 = bytes[i++];
      const byte3 = bytes[i++];
      out += String.fromCharCode(
        ((byte1 & 0x0f) << 12) | ((byte2 & 0x3f) << 6) | (byte3 & 0x3f)
      );
    } else if (byte1 >= 0xf0 && i + 2 < bytes.length) {
      const byte2 = bytes[i++];
      const byte3 = bytes[i++];
      const byte4 = bytes[i++];
      const codePoint =
        ((byte1 & 0x07) << 18) |
        ((byte2 & 0x3f) << 12) |
        ((byte3 & 0x3f) << 6) |
        (byte4 & 0x3f);
      const offset = codePoint - 0x10000;
      out += String.fromCharCode(
        0xd800 + (offset >> 10),
        0xdc00 + (offset & 0x3ff)
      );
    } else {
      out += String.fromCharCode(byte1);
    }
  }

  return out;
}

export function parseJwtPayload(token: string): JwtPayload | null {
  if (!token || typeof token !== 'string') {
    return null;
  }

  const parts = token.split('.');
  if (parts.length < 2) {
    return null;
  }

  const bytes = decodeBase64ToBytes(parts[1]);
  if (!bytes) {
    return null;
  }

  try {
    const json = decodeUtf8Bytes(bytes);
    const parsed: unknown = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }

    const record = parsed as Record<string, unknown>;
    return {
      exp: typeof record.exp === 'number' ? record.exp : undefined,
      userId: typeof record.userId === 'string' ? record.userId : undefined,
      role: typeof record.role === 'string' ? record.role : undefined,
    };
  } catch {
    return null;
  }
}

export function isTokenExpired(
  token: string | null | undefined,
  leewaySeconds = 10
): boolean {
  if (!token) {
    return true;
  }

  const payload = parseJwtPayload(token);
  if (!payload) {
    return true;
  }

  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return false;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  return payload.exp <= nowSeconds + leewaySeconds;
}
