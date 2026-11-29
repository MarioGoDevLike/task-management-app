/** True when the user is an admin or holds `permission` (or the blanket admin.access). */
export function hasPermission(user, permission) {
  if (!user) return false;
  if (isClient(user)) return false;
  if (user.roles?.includes('admin')) return true;
  const perms = user.permissions || [];
  return perms.includes(permission) || perms.includes('admin.access');
}

/** Client accounts only file support tickets; they get no workspace access. */
export function isClient(user) {
  return !!user?.roles?.includes('client');
}
