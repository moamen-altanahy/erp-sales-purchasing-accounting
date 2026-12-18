import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { runSeed } from './seed/seed';
import { requestContext } from './common/middleware/request-context.middleware';

export async function createApp() {
    const app = await NestFactory.create(AppModule, { cors: true });
    // Behind the Vercel proxy and Nginx, so req.ip and the rate limiter see the real client.
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
    app.use(requestContext);
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
         new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: false }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());

    const config = new DocumentBuilder()
         .setTitle('ERP API')
         .setDescription('Sales, Accounting and Reporting API')
         .setVersion('1.0')
         .addBearerAuth()
         .build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, config), {
         customCssUrl: 'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css',
         customJs: [
             'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js',
             'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-standalone-preset.js',
         ],
    });

    return app;
}

async function bootstrap() {
    const app = await createApp();
    if (process.env.SEED_ON_BOOT === 'true') {
         try {
             await runSeed(app);
         } catch (e) {
             new Logger('Seed').error(e.message);
         }
    }

    await app.listen(process.env.PORT || 3000, '0.0.0.0');
    new Logger('Bootstrap').log(`API ready on port ${process.env.PORT || 3000}`);
}
if (require.main === module) bootstrap();
