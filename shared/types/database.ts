import { UUID, BaseEntity, TenantEntity } from './index';
import { UserRole, MembershipStatus, EntityStatus, PreferredLanguage } from '../constants/roles';

export interface Institute extends BaseEntity {
  name: string;
  slug: string;
  logo_url: string | null;
  status: EntityStatus;
  settings: Record<string, unknown>;
}

export interface Branch extends TenantEntity {
  name: string;
  slug: string;
  address: string | null;
  status: EntityStatus;
}

export interface Profile extends BaseEntity {
  auth_user_id: UUID;
  full_name: string;
  email: string | null;
  phone: string | null;
  avatar_url: string | null;
  preferred_language: PreferredLanguage;
}

export interface InstituteMembership extends TenantEntity {
  profile_id: UUID;
  role: UserRole;
  status: MembershipStatus;
}

export interface BranchMembership extends BaseEntity {
  institute_membership_id: UUID;
  branch_id: UUID;
  status: EntityStatus;
}
