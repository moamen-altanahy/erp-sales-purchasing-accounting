import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from

'@nestjs/common';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
    private logger = new Logger('Exception');

    catch(exception: any, host: ArgumentsHost) {

        const ctx = host.switchToHttp();
        const res = ctx.getResponse();
        const status = exception instanceof HttpException ? exception.getStatus() :
HttpStatus.INTERNAL_SERVER_ERROR;

        const payload = exception instanceof HttpException ? exception.getResponse() : null;
        const message =
            typeof payload === 'string'
                ? payload

                : (payload as any)?.message || exception.message || 'خطأ غير متوقع';

        if (status >= 500) this.logger.error(exception.stack || exception.message);

        res.status(status).json({
            success: false,
            statusCode: status,
            message: Array.isArray(message) ? message.join(', ') : message,
            timestamp: new Date().toISOString(),

        });
    }
}
