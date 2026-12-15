import type { Role } from './types';

export type Portal = 'student' | 'organizer' | 'admin';

const ORGANIZER_ROLES: Role[] = ['organizer', 'staff', 'admin'];

export function canAccessPortal(role: Role | undefined, portal: Portal): boolean {
  if (!role) return false;
  if (portal === 'admin') return role === 'admin';
  if (portal === 'organizer') return ORGANIZER_ROLES.includes(role);
  return true; // every authenticated profile may use the student portal
}

export function homeForRole(role: Role | undefined): string {
  if (role === 'admin') return '/admin';
  if (role && ORGANIZER_ROLES.includes(role)) return '/organizer';
  return '/student';
}

export function canCorrectAttendance(role: Role | undefined): boolean {
  return role === 'organizer' || role === 'admin';
}
