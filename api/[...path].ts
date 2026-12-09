import type { IncomingMessage, ServerResponse } from 'http';
import { createExpressApp } from '../server';

let cachedAppPromise: Promise<any> | null = null;

async function getExpressApp() {
  if (!cachedAppPromise) {
    cachedAppPromise = createExpressApp({ attachVite: false }).then(({ app }) => app);
  }
  return cachedAppPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const app = await getExpressApp();
  return app(req, res);
}
