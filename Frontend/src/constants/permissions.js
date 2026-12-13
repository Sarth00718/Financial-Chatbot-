export const ROLES = {
  USER: 'user',
  ANALYST: 'analyst',
  ADMIN: 'admin',
}

export const PERMISSIONS = {
  CHAT: 'chat',
  DOCUMENTS: 'documents',
  SETTINGS: 'settings',
  ANALYTICS: 'analytics',
  COMPARE: 'compare',
  REPORTS: 'reports',
  EXECUTIVE: 'executive',
  ADMIN_USERS: 'admin:users',
  ADMIN_SYSTEM: 'admin:system',
}

export const ROLE_PERMISSIONS = {
  [ROLES.USER]: [PERMISSIONS.CHAT, PERMISSIONS.DOCUMENTS, PERMISSIONS.SETTINGS],
  [ROLES.ANALYST]: [
    PERMISSIONS.CHAT,
    PERMISSIONS.DOCUMENTS,
    PERMISSIONS.SETTINGS,
    PERMISSIONS.ANALYTICS,
    PERMISSIONS.COMPARE,
    PERMISSIONS.REPORTS,
    PERMISSIONS.EXECUTIVE,
  ],
  [ROLES.ADMIN]: Object.values(PERMISSIONS),
}

export function hasPermission(role, permission) {
  return Boolean(ROLE_PERMISSIONS[role]?.includes(permission))
}

export function canAccessAnalytics(role) {
  return hasPermission(role, PERMISSIONS.ANALYTICS)
}

export function canAccessAdmin(role) {
  return hasPermission(role, PERMISSIONS.ADMIN_SYSTEM)
}
