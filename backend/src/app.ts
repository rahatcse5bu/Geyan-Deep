import { Module, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { AdminAuthController, AdminGuard, Auth } from './auth.js';
import { BatchesController } from './batches.js';
import { env } from './env.js';
import { ExamsController } from './exams.js';
import { ExamsService } from './exams.service.js';
import { PortalController } from './portal.js';
import {
  Attempt, AttemptSchema, Batch, BatchSchema, Exam, ExamSchema, Session, SessionSchema, Student, StudentSchema,
} from './schemas.js';
import { SessionsController } from './sessions.js';
import { StudentsController } from './students.js';

@Module({
  imports: [
    MongooseModule.forRoot(env.mongoUrl),
    MongooseModule.forFeature([
      { name: Batch.name, schema: BatchSchema },
      { name: Student.name, schema: StudentSchema },
      { name: Session.name, schema: SessionSchema },
      { name: Exam.name, schema: ExamSchema },
      { name: Attempt.name, schema: AttemptSchema },
    ]),
    JwtModule.register({ secret: env.jwtSecret }),
  ],
  controllers: [
    AdminAuthController, BatchesController, StudentsController, SessionsController, ExamsController, PortalController,
  ],
  providers: [Auth, ExamsService, { provide: APP_GUARD, useClass: AdminGuard }],
})
class AppModule {}

async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { abortOnError: false });
  app.setGlobalPrefix('api');
  // Long written exams go past the 100 kB default.
  app.useBodyParser('json', { limit: '2mb' });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  app.enableShutdownHooks();
  return app;
}

// Concurrent requests on a cold instance share one Nest app and MongoDB pool.
let ready: Promise<NestExpressApplication> | undefined;
export function getApp() {
  return ready ??= createApp().catch((error) => {
    ready = undefined;
    throw error;
  });
}

// Vercel owns the listening socket. Only the standalone main.ts opens a port.
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const app = await getApp();
  const handle: RequestListener = app.getHttpAdapter().getInstance();
  handle(req, res);
}
