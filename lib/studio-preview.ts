import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const previewCookie = 'manikunj_studio_preview';
export const previewSeconds = 8 * 60 * 60;

function credentials() {
  const [password, secret] = (process.env.STUDIO_PREVIEW_CREDENTIAL ?? '').split(':');
  return password && secret?.length >= 32 ? { password, secret } : undefined;
}

function matches(left: string, right: string) {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(left), hash(right));
}

function sign(expires: string, secret: string) {
  return createHmac('sha256', secret).update('manikunj-studio-preview.' + expires).digest('base64url');
}

export function openPreview(password: string) {
  const config = credentials();
  if (!config || !matches(config.password, password)) return undefined;
  const expires = String(Math.floor(Date.now() / 1000) + previewSeconds);
  return expires + '.' + sign(expires, config.secret);
}

export function previewAllowed(token?: string) {
  const config = credentials();
  if (!config || !token) return false;
  const [expires, signature, extra] = token.split('.');
  return Boolean(!extra && signature && /^\d{10}$/.test(expires) && Number(expires) > Date.now() / 1000 &&
    matches(signature, sign(expires, config.secret)));
}
