/**
 * Admin Validation Schemas
 * Validates admin operations (Zod v4 compatible)
 */

import { z } from "zod";

/**
 * Update User Role Schema
 */
export const updateUserRoleSchema = z.object({
  body: z.object({
    role: z.enum(["user", "admin", "analyst"]),
  }),
});

/**
 * Toggle User Status Schema
 */
export const toggleUserStatusSchema = z.object({
  body: z.object({
    isActive: z.boolean(),
  }),
});

/**
 * Get Users Query Schema
 */
export const getUsersQuerySchema = z.object({
  query: z.object({
    page: z
      .string()
      .regex(/^[1-9]\d{0,5}$/)
      .optional(),
    limit: z
      .string()
      .regex(/^(?:[1-9]\d?|100)$/)
      .optional(),
    search: z.string().max(128).optional(),
    role: z.enum(["user", "admin", "analyst"]).optional(),
    isActive: z.enum(["true", "false"]).optional(),
  }),
});
