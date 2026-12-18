import { randomUUID } from 'crypto';
import { logJson } from '../logger';
import { requestStore } from '../request-store';

/**
 * One id shared by the response, the logs and any error body; the security headers in one place;
 * one structured access-log line per request.
 *
 * The response time header is added by wrapping writeHead. Setting it in the 'finish' handler
 * throws ERR_HTTP_HEADERS_SENT on Node 22 and kills the process.
 */
export function requestContext(req: any, res: any, next: () => void) {
    const incoming = req.headers['x-request-id'];
    const id = typeof incoming === 'string' && incoming.length > 0 && incoming.length <= 128 ? incoming : randomUUID();
    req.requestId = id;
    const started = process.hrtime.bigint();

    res.setHeader('X-Request-ID', id);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (process.env.NODE_ENV === 'production') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    const writeHead = res.writeHead;
    res.writeHead = function (statusCode: number, ...rest: any[]) {
        if (!res.headersSent) {
            const ms = Number(process.hrtime.bigint() - started) / 1e6;
            res.setHeader('X-Response-Time-ms', ms.toFixed(1));
        }
        return writeHead.call(this, statusCode, ...rest);
    };

    res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - started) / 1e6;
        logJson('info', 'request', {
            requestId: id,
            method: req.method,
            path: req.originalUrl || req.url,
            status: res.statusCode,
            ms: Math.round(ms * 10) / 10,
            ip: req.ip,
        });
    });

    requestStore.run({ requestId: id, ip: req.ip }, next);
}
