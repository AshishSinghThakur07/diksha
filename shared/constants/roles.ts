export const USER_ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  INSTITUTE_ADMIN: 'INSTITUTE_ADMIN',
  BRANCH_ADMIN: 'BRANCH_ADMIN',
  TUTOR: 'TUTOR',
  STUDENT: 'STUDENT',
  PARENT: 'PARENT',
} as const;

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES];

export const ROLE_HIERARCHY: Record<UserRole, number> = {
  SUPER_ADMIN: 100,
  INSTITUTE_ADMIN: 80,
  BRANCH_ADMIN: 60,
  TUTOR: 40,
  STUDENT: 20,
  PARENT: 10,
};

export const MEMBERSHIP_STATUS = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  SUSPENDED: 'suspended',
  INVITED: 'invited',
} as const;

export type MembershipStatus = (typeof MEMBERSHIP_STATUS)[keyof typeof MEMBERSHIP_STATUS];

export const ENTITY_STATUS = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
  SUSPENDED: 'suspended',
} as const;

export type EntityStatus = (typeof ENTITY_STATUS)[keyof typeof ENTITY_STATUS];

export const PREFERRED_LANGUAGES = {
  EN: 'en',
  HI: 'hi',
} as const;

export type PreferredLanguage = (typeof PREFERRED_LANGUAGES)[keyof typeof PREFERRED_LANGUAGES];
