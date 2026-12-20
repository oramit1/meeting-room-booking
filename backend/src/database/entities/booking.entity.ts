import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Exclusion,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
} from 'typeorm';
import { Room } from './room.entity.js';
import { User } from './user.entity.js';

export type BookingStatus = 'active' | 'cancelled';

// Declared on the entity (not only in the migration) so a future migration:generate doesn't try to drop it.
@Entity('bookings')
@Check('bookings_status_check', `status IN ('active', 'cancelled')`)
@Check('end_after_start', `end_time > start_time`)
@Check('max_four_hours', `end_time - start_time <= INTERVAL '4 hours'`)
@Unique('unique_idempotency', ['userId', 'idempotencyKey'])
@Exclusion(
  'no_overlap',
  `USING gist (room_id WITH =, tstzrange(start_time, end_time, '[)') WITH &&) WHERE (status = 'active')`,
)
@Index('idx_bookings_user_start', ['userId', 'startTime'])
@Index('idx_bookings_start', ['startTime'])
export class Booking {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'bookings_pkey' })
  id: number;

  @Column({ name: 'room_id', type: 'int' })
  roomId: number;

  @ManyToOne(() => Room)
  @JoinColumn({ name: 'room_id', foreignKeyConstraintName: 'bookings_room_id_fkey' })
  room: Relation<Room>;

  @Column({ name: 'user_id', type: 'int' })
  userId: number;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'bookings_user_id_fkey' })
  user: Relation<User>;

  @Column({ name: 'start_time', type: 'timestamptz' })
  startTime: Date;

  @Column({ name: 'end_time', type: 'timestamptz' })
  endTime: Date;

  @Column({ type: 'text', default: 'active' })
  status: BookingStatus;

  @Column({ name: 'cancelled_by', type: 'int', nullable: true })
  cancelledById: number | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'cancelled_by', foreignKeyConstraintName: 'bookings_cancelled_by_fkey' })
  cancelledBy: Relation<User> | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @Column({ name: 'idempotency_key', type: 'uuid' })
  idempotencyKey: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
