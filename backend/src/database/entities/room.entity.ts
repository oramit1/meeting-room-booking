import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('rooms')
@Unique('rooms_name_key', ['name'])
export class Room {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'rooms_pkey' })
  id: number;

  @Column({ type: 'text' })
  name: string;
}
