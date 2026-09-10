import { z } from 'zod';
import { USER_ROLES, MEMBERSHIP_STATUS, ENTITY_STATUS, PREFERRED_LANGUAGES } from '../constants/roles';

export const uuidSchema = z.string().uuid();

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  per_page: z.coerce.number().int().min(1).max(100).default(20),
  sort_by: z.string().optional(),
  sort_order: z.enum(['asc', 'desc']).default('asc'),
});

export const idParamSchema = z.object({
  id: uuidSchema,
});

// Roles & Status Schemas
export const userRoleSchema = z.nativeEnum(USER_ROLES);
export const membershipStatusSchema = z.nativeEnum(MEMBERSHIP_STATUS);
export const entityStatusSchema = z.nativeEnum(ENTITY_STATUS);
export const preferredLanguageSchema = z.nativeEnum(PREFERRED_LANGUAGES);

// Institute Schema
export const instituteSchema = z.object({
  id: uuidSchema,
  name: z.string().min(1, 'Name is required').max(200),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Invalid slug format'),
  logo_url: z.string().url().nullable().optional(),
  status: entityStatusSchema.default(ENTITY_STATUS.ACTIVE),
  settings: z.record(z.unknown()).default({}),
  created_at: z.string().datetime().optional(),
  updated_at: z.string().datetime().optional(),
});

// Branch Schema
export const branchSchema = z.object({
  id: uuidSchema,
  institute_id: uuidSchema,
  name: z.string().min(1, 'Branch name is required').max(200),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Invalid slug format'),
  address: z.string().nullable().optional(),
  status: entityStatusSchema.default(ENTITY_STATUS.ACTIVE),
  created_at: z.string().datetime().optional(),
  updated_at: z.string().datetime().optional(),
});

// Profile Schema
export const profileSchema = z.object({
  id: uuidSchema,
  auth_user_id: uuidSchema,
  full_name: z.string().min(1, 'Full name is required').max(150),
  email: z.string().email().nullable().optional(),
  phone: z.string().regex(/^[0-9+ -]{7,20}$/, 'Invalid phone number').nullable().optional(),
  avatar_url: z.string().url().nullable().optional(),
  preferred_language: preferredLanguageSchema.default(PREFERRED_LANGUAGES.EN),
  created_at: z.string().datetime().optional(),
  updated_at: z.string().datetime().optional(),
});

// Institute Membership Schema
export const instituteMembershipSchema = z.object({
  id: uuidSchema,
  profile_id: uuidSchema,
  institute_id: uuidSchema,
  role: userRoleSchema,
  status: membershipStatusSchema.default(MEMBERSHIP_STATUS.ACTIVE),
  created_at: z.string().datetime().optional(),
  updated_at: z.string().datetime().optional(),
});

// Branch Membership Schema
export const branchMembershipSchema = z.object({
  id: uuidSchema,
  institute_membership_id: uuidSchema,
  branch_id: uuidSchema,
  status: entityStatusSchema.default(ENTITY_STATUS.ACTIVE),
  created_at: z.string().datetime().optional(),
  updated_at: z.string().datetime().optional(),
});
