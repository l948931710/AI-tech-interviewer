import type { IncomingMessage } from 'node:http';

// Used only by the dedicated loopback Vite process. Never trust a request
// header to turn off auth on a deployed endpoint.
export function localPracticeOrigin(req: IncomingMessage) {
  const { host, origin, forwarded } = req.headers;
  return req.socket.remoteAddress === '127.0.0.1' && !!host &&
    /^(127\.0\.0\.1|localhost):\d+$/.test(host) && origin === 'http://' + host &&
    !forwarded && !req.headers['x-forwarded-for'] && !req.headers['x-real-ip'];
}

export function localPracticeAllowed(req: IncomingMessage) {
  return localPracticeOrigin(req) && req.headers['content-type'] === 'application/json';
}
