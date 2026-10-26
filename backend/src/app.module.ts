import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './database/database.module.js';
import { AdminModule } from './services/admin/admin.module.js';
import { AuthModule } from './services/auth/auth.module.js';
import { SummaryModule } from './services/summary/summary.module.js'; // Importing Summary Service

@Module({
  imports: [DatabaseModule, SummaryModule, AuthModule, AdminModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
