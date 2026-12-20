import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from './auth/auth.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { CommonModule } from './common/common.module.js';
import { buildDataSourceOptions } from './database/database.config.js';
import { HealthModule } from './health/health.module.js';
import { RoomsModule } from './rooms/rooms.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Factory runs after ConfigModule has loaded .env into process.env.
    TypeOrmModule.forRootAsync({ useFactory: () => buildDataSourceOptions() }),
    CommonModule,
    AuthModule,
    HealthModule,
    RoomsModule,
    BookingsModule,
  ],
})
export class AppModule {}
