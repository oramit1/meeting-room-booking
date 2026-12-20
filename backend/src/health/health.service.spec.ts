import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { HealthService } from './health.service.js';

describe('HealthService', () => {
  const query = vi.fn();
  let service: HealthService;

  beforeEach(async () => {
    query.mockReset();
    const moduleRef = await Test.createTestingModule({
      providers: [HealthService, { provide: DataSource, useValue: { query } }],
    }).compile();
    service = moduleRef.get(HealthService);
  });

  it('reports ok when SELECT 1 succeeds', async () => {
    query.mockResolvedValue([{ '?column?': 1 }]);

    const result = await service.check();

    expect(query).toHaveBeenCalledWith('SELECT 1');
    expect(result).toMatchObject({ status: 'ok', db: 'up' });
    expect(Number.isNaN(Date.parse(result.serverTime))).toBe(false);
  });

  it('throws 503 with db "down" when the query fails', async () => {
    query.mockRejectedValue(new Error('connect ECONNREFUSED'));

    const error: unknown = await service.check().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    const exception = error as ServiceUnavailableException;
    expect(exception.getStatus()).toBe(503);
    expect(exception.getResponse()).toMatchObject({ status: 'error', db: 'down' });
  });
});
