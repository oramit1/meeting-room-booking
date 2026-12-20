import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

// Constraint names match the Postgres defaults the migration produces, so a future generated diff stays empty.
@Entity('companies')
@Unique('companies_name_key', ['name'])
export class Company {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'companies_pkey' })
  id: number;

  @Column({ type: 'text' })
  name: string;
}
