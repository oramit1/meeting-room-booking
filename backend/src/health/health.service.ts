import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface HealthStatus {
  status: 'ok' | 'error';
  db: 'up' | 'down';
  serverTime: string;
}

@Injectable()
export class HealthService {
  constructor(private readonly dataSource: DataSource) {}

  async check(): Promise<HealthStatus> {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      const body: HealthStatus = { status: 'error', db: 'down', serverTime: new Date().toISOString() };
      throw new ServiceUnavailableException(body);
    }
    return { status: 'ok', db: 'up', serverTime: new Date().toISOString() };
  }
}
