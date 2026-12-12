import type { IncomingMessage, ServerResponse } from 'http';
import { createExpressApp } from '../server';

let cachedAppPromise: Promise<any> | null = null;

async function getExpressApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = createExpressApp({ attachVite: false }).then(({ app }) => app);
  }
  return cachedAppPromise;
}

function normalizeVercelRequestUrl(req: IncomingMessage) {
  try {
    const rawUrl = req.url || '/';
    const parsed = new URL(rawUrl, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__vercel_path');
    if (rewrittenPath !== null && rewrittenPath !== '$1' && !rewrittenPath.startsWith(':')) {
      parsed.searchParams.delete('__vercel_path');
      const cleanSubpath = rewrittenPath.replace(/^\/+/, '');
      const remainingQuery = parsed.searchParams.toString();
      req.url = cleanSubpath
        ? `/api/${cleanSubpath}${remainingQuery ? `?${remainingQuery}` : ''}`
        : `/api${remainingQuery ? `?${remainingQuery}` : ''}`;
    }
  } catch {
    // Keep original req.url if URL parsing fails
  }
}

export default async function handler(req: IncomingMessage & { body?: any; _body?: boolean }, res: ServerResponse) {
  try {
    normalizeVercelRequestUrl(req);

    // Only bypass Express body-parser when Vercel actually populated a non-empty parsed body
    if (req.body !== undefined && req.body !== null && req.body !== '') {
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (Buffer.isBuffer(req.body) && contentType.includes('application/json')) {
        try {
          req.body = JSON.parse(req.body.toString('utf-8'));
        } catch {
          // Leave as Buffer if invalid JSON
        }
      } else if (typeof req.body === 'string') {
        const trimmedBody = req.body.trim();
        if (trimmedBody.startsWith('{') || trimmedBody.startsWith('[')) {
          try {
            req.body = JSON.parse(trimmedBody);
          } catch {
            // Leave as-is if not valid JSON
          }
        }
      }
      req._body = true;
    } else if (req.body === '' || req.body === null) {
      delete req.body;
    }

    const app = await getExpressApp();
    await new Promise<void>((resolve) => {
      if (res.writableEnded) {
        resolve();
        return;
      }
      const done = () => {
        res.removeListener('finish', done);
        res.removeListener('close', done);
        resolve();
      };
      res.once('finish', done);
      res.once('close', done);
      app(req, res);
    });
  } catch (err: any) {
    console.error('[Vercel API Handler] Initialization or request error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ message: err?.message || 'Serverless API error' }));
    }
  }
}
