import { Controller, Get } from '@nestjs/common';
import { ClockService } from '../common/clock.service.js';
import { RoomsService } from './rooms.service.js';

@Controller('rooms')
export class RoomsController {
  constructor(
    private readonly roomsService: RoomsService,
    private readonly clock: ClockService,
  ) {}

  @Get()
  async findAll() {
    const rooms = await this.roomsService.findAll();
    return {
      serverTime: this.clock.now().toISOString(),
      rooms: rooms.map((room) => ({ id: room.id, name: room.name })),
    };
  }
}
