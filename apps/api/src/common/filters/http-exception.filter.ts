import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { logJson } from '../logger';

/** Postgres error codes that are really the caller's fault, mapped to a status instead of a 500. */
const PG_STATUS: Record<string, { status: number; message: string }> = {
    '23505': { status: HttpStatus.CONFLICT, message: 'القيمة موجودة بالفعل' },
    '23503': { status: HttpStatus.BAD_REQUEST, message: 'مرجع غير موجود أو مستخدم في مكان آخر' },
    '23502': { status: HttpStatus.BAD_REQUEST, message: 'حقل مطلوب ناقص' },
    '22P02': { status: HttpStatus.BAD_REQUEST, message: 'قيمة غير صالحة في الطلب' },
    '22003': { status: HttpStatus.BAD_REQUEST, message: 'قيمة خارج النطاق المسموح' },
};

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {

    catch(exception: any, host: ArgumentsHost) {
        const ctx = host.switchToHttp();
        const res = ctx.getResponse();
        const req = ctx.getRequest();
        const requestId = req?.requestId;

        let status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
        const payload = exception instanceof HttpException ? exception.getResponse() : null;
        let message =
            typeof payload === 'string'
                ? payload
                : (payload as any)?.message || exception?.message || 'خطأ غير متوقع';

        const pgCode = exception?.code || exception?.driverError?.code;
        if (!(exception instanceof HttpException) && pgCode && PG_STATUS[pgCode]) {
            status = PG_STATUS[pgCode].status;
            message = PG_STATUS[pgCode].message;
        }
        if (Array.isArray(message)) message = message.join(', ');
        // never let a driver message reach the client
        if (status >= 500) message = 'خطأ غير متوقع، حاول مرة أخرى';

        if (status >= 500) {
            logJson('error', 'unhandled', {
                requestId,
                method: req?.method,
                path: req?.url,
                status,
                stack: (exception?.stack || exception?.message || '').split('\n').slice(0, 6).join(' | '),
            });
        }

        res.status(status).json({
            success: false,
            statusCode: status,
            message,
            requestId,
            path: req?.url,
            timestamp: new Date().toISOString(),
        });
    }
}
