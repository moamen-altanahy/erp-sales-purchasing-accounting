import { randomUUID } from 'crypto';

/**
 * Gives every request an id that the response, the logs and any error body share, and sets the
 * security headers once here so no controller has to remember them.
 */
export function requestContext(req: any, res: any, next: () => void) {
    const incoming = req.headers['x-request-id'];
    const id = typeof incoming === 'string' && incoming.length > 0 && incoming.length <= 128 ? incoming : randomUUID();
    req.requestId = id;
    res.setHeader('X-Request-ID', id);

    const started = Date.now();
    res.on('finish', () => {
        res.setHeader('X-Response-Time-ms', String(Date.now() - started));
    });

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (process.env.NODE_ENV === 'production') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
}
