import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Room } from '../database/entities/room.entity.js';

@Injectable()
export class RoomsService {
  constructor(@InjectRepository(Room) private readonly roomRepository: Repository<Room>) {}

  findAll(): Promise<Room[]> {
    return this.roomRepository.find({ order: { name: 'ASC' } });
  }
}
