import { JwtService } from '@nestjs/jwt';
import { UserThrottlerGuard } from '../../src/common/user-throttler.guard';

// The guard is exercised through the tracker it chooses, which is the whole of what it changes.
const tracker = (req: any) => (new UserThrottlerGuard({} as any, {} as any, {} as any) as any).getTracker(req);

describe('the throttle bucket', () => {
    const secret = process.env.JWT_SECRET || 'dev_secret';
    const token = new JwtService({ secret }).sign({ sub: 'user-1', email: 'visitor@erp.local' });

    it('is the signed-in user, so one busy network cannot spend another visitor budget', async () => {
        const one = await tracker({ headers: { authorization: 'Bearer ' + token }, ip: '1.1.1.1' });
        const two = await tracker({ headers: { authorization: 'Bearer ' + token }, ip: '2.2.2.2' });
        expect(one).toBe('user:user-1');
        expect(two).toBe(one);
    });

    it('falls back to the address for an anonymous call', async () => {
        expect(await tracker({ headers: {}, ip: '3.3.3.3' })).toBe('ip:3.3.3.3');
    });

    it('does not let a forged token mint its own bucket', async () => {
        const forged = new JwtService({ secret: 'not-the-secret' }).sign({ sub: 'someone-else' });
        expect(await tracker({ headers: { authorization: 'Bearer ' + forged }, ip: '4.4.4.4' })).toBe('ip:4.4.4.4');
    });
});
