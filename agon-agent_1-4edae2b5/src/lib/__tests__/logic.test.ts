import { describe, it, expect } from 'vitest';
import { deriveEventState } from '../eventState';
import { csvEscape, toCsv } from '../reports';
import { canAccessPortal, homeForRole } from '../access';

const NOW = Date.parse('2026-06-01T12:00:00Z');
const base = {
  status: 'published' as const,
  capacity: 100,
  starts_at: '2026-07-01T10:00:00Z',
  ends_at: '2026-07-01T18:00:00Z',
  registration_opens_at: '2026-05-01T00:00:00Z',
  registration_closes_at: '2026-06-30T00:00:00Z',
  waitlist_enabled: true,
};

describe('event state derivation', () => {
  it('allows registration inside the window with free seats', () => {
    const s = deriveEventState({ ...base, confirmed_count: 0 }, NOW);
    expect(s.key).toBe('registration_open');
    expect(s.canRegister).toBe(true);
  });
  it('reports full at capacity and exposes waitlist availability', () => {
    const s = deriveEventState({ ...base, confirmed_count: 100 }, NOW);
    expect(s.isFull).toBe(true);
    expect(s.canRegister).toBe(true);
    expect(s.label).toContain('Waitlist');
  });
  it('never offers registration after the deadline', () => {
    const s = deriveEventState({ ...base }, Date.parse('2026-06-30T12:00:00Z'));
    expect(s.registrationOpen).toBe(false);
    expect(s.canRegister).toBe(false);
  });
  it('blocks cancelled and draft events', () => {
    expect(deriveEventState({ ...base, status: 'cancelled' }, NOW).canRegister).toBe(false);
    expect(deriveEventState({ ...base, status: 'draft' }, NOW).canRegister).toBe(false);
  });
  it('derives remaining seats from DB counts, never from client input', () => {
    const s = deriveEventState({ ...base, confirmed_count: 99, remaining_seats: 1 }, NOW);
    expect(s.isFull).toBe(false);
  });
});

describe('CSV export', () => {
  it('escapes commas, quotes and newlines', () => {
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape('line\nbreak')).toBe('"line\nbreak"');
    expect(csvEscape(null)).toBe('');
  });
  it('builds a header row plus all data rows', () => {
    const csv = toCsv(['A', 'B'], [[1, 'x'], [2, 'y']]);
    expect(csv.split('\r\n')).toHaveLength(3);
    expect(csv.startsWith('A,B')).toBe(true);
  });
});

describe('role gates', () => {
  it('blocks students from the organizer portal', () => {
    expect(canAccessPortal('student', 'organizer')).toBe(false);
    expect(canAccessPortal('organizer', 'organizer')).toBe(true);
    expect(canAccessPortal('staff', 'organizer')).toBe(true);
  });
  it('only admins reach the admin console', () => {
    expect(canAccessPortal('organizer', 'admin')).toBe(false);
    expect(canAccessPortal('admin', 'admin')).toBe(true);
  });
  it('routes each role to its own home', () => {
    expect(homeForRole('student')).toBe('/student');
    expect(homeForRole('organizer')).toBe('/organizer');
    expect(homeForRole('admin')).toBe('/admin');
    expect(homeForRole(undefined)).toBe('/student');
  });
});
