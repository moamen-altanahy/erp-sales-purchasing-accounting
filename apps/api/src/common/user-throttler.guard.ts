import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { JwtService } from '@nestjs/jwt';

/**
 * The throttler's default tracker is the caller's address, which is the wrong bucket for a demo
 * people open on a phone: a mobile carrier puts thousands of subscribers behind one address, so a
 * busy network spends another visitor's budget and the dashboard answers 429 while the shell around
 * it still looks healthy. Bucket by the signed-in user instead, and fall back to the address for
 * anonymous calls. The token is verified here, so a forged one cannot mint itself a fresh bucket.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
    // The same secret the strategy and the signer read, so the check agrees with theirs.
    private readonly jwt = new JwtService({ secret: process.env.JWT_SECRET || 'dev_secret' });

    protected async getTracker(req: Record<string, any>): Promise<string> {
        const header = String(req.headers?.authorization || '');
        const token = header.startsWith('Bearer ') ? header.slice(7) : '';
        if (token) {
            try {
                const payload: any = this.jwt.verify(token);
                if (payload?.sub) return `user:${payload.sub}`;
            } catch {
                // An invalid token gets the anonymous bucket; the auth guard refuses it next.
            }
        }
        return `ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
    }
}
