import type { IncomingMessage, RequestListener, Server, ServerResponse } from 'node:http';

export function createRequestListener(
  distDir?: string
): (req: IncomingMessage, res: ServerResponse) => Promise<void>;

export function createAppServer(distDir?: string): Server;
export type AppRequestListener = RequestListener;

