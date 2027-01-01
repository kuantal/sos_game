import 'dotenv/config';
import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { Server } from 'socket.io';
import { ZodError } from 'zod';
import { GameService, hashSecret } from './game-service.js';
import { GameStore } from './store.js';
import { parsePayload, sessionRequestSchema } from './validation.js';
import type { SessionProfile } from '../src/online-types.js';

const port = Number(process.env.PORT ?? 3001);
const cookieName = 'sos_session';
const sessionLifetimeMs = 30 * 24 * 60 * 60 * 1000;
const isProduction = process.env.NODE_ENV === 'production';
const configuredOrigins = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',').map((origin) => origin.trim()).filter(Boolean);
if (isProduction && configuredOrigins.length === 0) throw new Error('Production ortamında ALLOWED_ORIGINS zorunludur.');
const allowedOrigins = new Set(isProduction ? configuredOrigins : [
  'http://localhost:5173', 'http://127.0.0.1:5173', ...configuredOrigins,
]);
const sameSite = (process.env.SESSION_COOKIE_SAMESITE ?? 'lax').toLowerCase();
if (!['strict', 'lax', 'none'].includes(sameSite)) throw new Error('SESSION_COOKIE_SAMESITE lax, strict veya none olmalı.');

function parseCookies(header: string | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const part of (header ?? '').split(';')) {
    const separator = part.indexOf('=');
    if (separator <= 0) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    try { cookies.set(key, decodeURIComponent(value)); } catch { /* Bozuk cookie yok sayılır. */ }
  }
  return cookies;
}

function writeSessionCookie(response: Response, token: string, expiresAt: number): void {
  const secure = isProduction || sameSite === 'none';
  response.append('Set-Cookie', `${cookieName}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=${sameSite[0]!.toUpperCase()}${sameSite.slice(1)}; Max-Age=${Math.max(0, Math.floor((expiresAt - Date.now()) / 1000))}${secure ? '; Secure' : ''}`);
}

function clearSessionCookie(response: Response): void {
  const secure = isProduction || sameSite === 'none';
  response.append('Set-Cookie', `${cookieName}=; Path=/; HttpOnly; SameSite=${sameSite[0]!.toUpperCase()}${sameSite.slice(1)}; Max-Age=0${secure ? '; Secure' : ''}`);
}

function getToken(request: Request): string | null {
  return parseCookies(request.headers.cookie).get(cookieName) ?? null;
}

function corsOrigin(origin: string | undefined, callback: (error: Error | null, origin?: boolean | string) => void): void {
  if (!origin) return callback(null, false);
  if (allowedOrigins.has(origin)) return callback(null, origin);
  callback(new Error('Origin izinli değil.'));
}

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: { connectSrc: ["'self'", 'https:', 'wss:'] } } }));
app.use(cors({ origin: corsOrigin, credentials: true, methods: ['GET', 'POST', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type'] }));
app.use(express.json({ limit: '16kb', strict: true }));
app.use((request: Request, response: Response, next: NextFunction) => {
  const origin = request.get('origin');
  const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
  if (origin && !allowedOrigins.has(origin)) {
    response.status(403).json({ error: 'İstek kaynağına izin verilmiyor.' });
    return;
  }
  if (isProduction && mutating && !origin) {
    response.status(403).json({ error: 'Origin başlığı gerekli.' });
    return;
  }
  next();
});

const apiLimiter = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false });
const sessionLimiter = rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false });
app.use('/api', apiLimiter);
app.get('/healthz', (_request, response) => response.json({ status: 'ok' }));

const store = new GameStore();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  path: '/socket.io',
  maxHttpBufferSize: 64 * 1024,
  pingInterval: 25_000,
  pingTimeout: 20_000,
  cors: { origin: corsOrigin, credentials: true, methods: ['GET', 'POST'] },
  allowRequest: (request, callback) => {
    const origin = request.headers.origin;
    callback(null, origin === undefined || allowedOrigins.has(origin));
  },
});
const gameService = new GameService(io, store);
const handshakeWindows = new Map<string, { startedAt: number; count: number }>();

async function getSession(request: Request): Promise<SessionProfile | null> {
  const token = getToken(request);
  if (!token || token.length > 128) return null;
  return store.getSession(hashSecret(token));
}

app.get('/api/session', async (request, response, next) => {
  try {
    const session = await getSession(request);
    if (!session) return response.status(401).json({ error: 'Oturum bulunamadı.' });
    return response.json({ id: session.id, name: session.name });
  } catch (error) { return next(error); }
});

app.get('/api/lobby-stats', (_request, response) => response.json(gameService.getLobbyStats()));

app.post('/api/session', sessionLimiter, async (request, response, next) => {
  try {
    const { name } = parsePayload(sessionRequestSchema, request.body);
    const current = await getSession(request);
    const id = current?.id ?? randomUUID();
    if (current) {
      gameService.revokePlayer(current.id);
      await store.deleteSession(current.tokenHash);
    }
    const token = randomBytes(32).toString('base64url');
    const expiresAt = Date.now() + sessionLifetimeMs;
    const session: SessionProfile = { id, name, tokenHash: hashSecret(token), expiresAt };
    await store.saveSession(session);
    writeSessionCookie(response, token, expiresAt);
    return response.status(201).json({ id, name });
  } catch (error) { return next(error); }
});

app.delete('/api/session', async (request, response, next) => {
  try {
    const current = await getSession(request);
    if (current) {
      gameService.revokePlayer(current.id);
      await store.deleteSession(current.tokenHash);
    }
    clearSessionCookie(response);
    return response.status(204).end();
  } catch (error) { return next(error); }
});

io.use(async (socket, next) => {
  try {
    const address = socket.handshake.address;
    const now = Date.now();
    const window = handshakeWindows.get(address);
    if (!window || now - window.startedAt >= 60_000) handshakeWindows.set(address, { startedAt: now, count: 1 });
    else {
      window.count += 1;
      if (window.count > 30) return next(new Error('Bağlantı deneme sınırı aşıldı.'));
    }
    if (handshakeWindows.size > 2000) {
      for (const [key, value] of handshakeWindows) if (now - value.startedAt >= 60_000) handshakeWindows.delete(key);
    }
    const origin = socket.handshake.headers.origin;
    if (origin && !allowedOrigins.has(origin)) return next(new Error('Origin izinli değil.'));
    const token = parseCookies(socket.handshake.headers.cookie).get(cookieName);
    if (!token || token.length > 128) return next(new Error('Oturum gerekli.'));
    const session = await store.getSession(createHash('sha256').update(token).digest('hex'));
    if (!session) return next(new Error('Oturum geçersiz veya süresi dolmuş.'));
    socket.data.profile = session;
    return next();
  } catch { return next(new Error('Oturum doğrulanamadı.')); }
});

io.on('connection', (socket) => gameService.attach(socket));

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  const status = error && typeof error === 'object' && 'status' in error && typeof error.status === 'number'
    ? error.status : error instanceof ZodError ? 400 : 500;
  const message = error instanceof ZodError ? 'İstek biçimi geçersiz.' : error instanceof Error ? error.message : 'İstek tamamlanamadı.';
  if (status >= 500) console.error('HTTP request failed:', error instanceof Error ? error.name : 'unknown');
  response.status(status).json({ error: status >= 500 ? 'Sunucu hatası.' : message });
});

await store.initialize();
await store.cleanupExpired();
await gameService.initialize();
httpServer.listen(port, '0.0.0.0', () => {
  console.log(`SOS realtime API listening on http://localhost:${port}`);
});
const cleanupTimer = setInterval(() => {
  void store.cleanupExpired().catch((error: unknown) => {
    console.error('Scheduled cleanup failed:', error instanceof Error ? error.name : 'unknown');
  });
}, 24 * 60 * 60 * 1000);
cleanupTimer.unref();

async function shutdown(): Promise<void> {
  clearInterval(cleanupTimer);
  io.close();
  await store.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());