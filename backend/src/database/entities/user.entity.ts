import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
} from 'typeorm';
import { Company } from './company.entity.js';

export type UserRole = 'member' | 'manager';

@Entity('users')
@Unique('users_email_key', ['email'])
@Check('users_email_check', `email = lower(email)`)
@Check('users_role_check', `role IN ('member', 'manager')`)
@Check('member_has_company', `role = 'manager' OR company_id IS NOT NULL`)
export class User {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'users_pkey' })
  id: number;

  @Column({ type: 'text' })
  email: string;

  // NULL only for the space manager.
  @Column({ name: 'company_id', type: 'int', nullable: true })
  companyId: number | null;

  @ManyToOne(() => Company, { nullable: true })
  @JoinColumn({ name: 'company_id', foreignKeyConstraintName: 'users_company_id_fkey' })
  company: Relation<Company> | null;

  @Column({ type: 'text' })
  role: UserRole;
}
