import type { IncomingMessage, ServerResponse } from 'http';
import { createExpressApp } from '../server';

let cachedAppPromise: Promise<any> | null = null;

async function getExpressApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = createExpressApp({ attachVite: false }).then(({ app }) => app);
  }
  return cachedAppPromise;
}

export default async function handler(req: IncomingMessage & { body?: any; _body?: boolean }, res: ServerResponse) {
  try {
    // If Vercel's runtime already parsed req.body before invoking the handler, tell body-parser not to re-read the stream
    if (req.body !== undefined) {
      if (typeof req.body === 'string' && req.body.trim().startsWith('{')) {
        try {
          req.body = JSON.parse(req.body);
        } catch {
          // Leave as-is if not valid JSON
        }
      }
      req._body = true;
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
