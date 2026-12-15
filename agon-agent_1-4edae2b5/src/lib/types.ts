export type Role = 'student' | 'organizer' | 'staff' | 'admin';
export type EventStatus = 'draft' | 'published' | 'cancelled' | 'completed';
export type RegistrationStatus = 'confirmed' | 'waitlisted' | 'cancelled' | 'pending';

export interface Profile {
  id: string; email: string; full_name: string; role: Role;
  status: string; organization: string | null; created_at: string;
}
export interface Category { id: string; name: string; slug: string; color: string; }
export interface EventItem {
  id: string; organizer_id: string; organization: string | null;
  name: string; description: string; category: string; cover_url: string | null;
  venue: string; starts_at: string; ends_at: string; capacity: number;
  registration_opens_at: string; registration_closes_at: string;
  eligibility: string | null; eligibility_domain: string | null;
  instructions: string | null; contact_email: string;
  visibility: 'public' | 'unlisted'; status: EventStatus;
  waitlist_enabled: boolean; checkin_enabled: boolean;
  checkin_opens_at: string | null; checkin_closes_at: string | null;
  created_at: string; updated_at: string;
  confirmed_count?: number; waitlist_count?: number; cancelled_count?: number;
  attendance_count?: number; remaining_seats?: number;
  staff?: { user_id: string; role: string }[];
}
export interface Registration {
  id: string; reg_code: string; event_id: string; student_id: string;
  student_name: string; student_email: string; status: RegistrationStatus;
  seat_no: number | null; pass_version: number; created_at: string;
  cancelled_at: string | null; cancellation_reason: string | null; waitlisted_at: string | null;
  event?: EventItem | null; attendance?: AttendanceRecord | null; event_name?: string;
}
export interface AttendanceRecord {
  id: string; event_id: string; registration_id: string; student_id: string;
  student_name: string; registration_code: string; checked_in_at: string;
  scanner_id: string; scanner_name: string; device_label: string;
  method: string; correction_reason: string | null;
  corrected_by: string | null; corrected_at: string | null;
}
export interface PassInfo { version: number; created_at: string; status: string; revoked_at?: string | null; }
export interface PassBundle {
  registration: Registration; event: EventItem | null; token: string | null; pass: PassInfo | null;
}
export interface AppNotification {
  id: string; user_id: string; title: string; body: string; type: string;
  event_id: string | null; is_read: boolean; created_at: string;
}
export interface MeResponse {
  user: { id: string; email: string; emailVerified: boolean };
  profile: Profile;
  organizerRequest: { id: string; status: string; organization: string | null } | null;
  membership: { status: string; organization: string | null } | null;
  counts: { registrations: number; confirmedPasses: number; attended: number; unreadNotifications: number };
}
export interface ScanResult {
  outcome: string; code: string; message: string; participant?: string;
  registrationCode?: string; eventName?: string; venue?: string;
  timestamp?: string; originalTimestamp?: string; originalScanner?: string;
  method?: string; scanner?: string;
}
export interface ScanLog {
  id: string; event_id: string; scanner_id: string; outcome: string;
  detail: string; registration_id: string | null; created_at: string;
}
export interface AnalyticsResponse {
  totals: {
    events: number; published: number; capacity: number; confirmed: number;
    waitlisted: number; cancelled: number; checkedIn: number; absent: number;
    attendanceRate: number; utilization: number; seatsHeld: number;
  };
  perEvent: {
    id: string; name: string; category: string; startsAt: string; status: string;
    capacity: number; confirmed: number; waitlisted: number; cancelled: number;
    attended: number; absent: number; attendanceRate: number; utilization: number;
  }[];
  registrationTrend: { date: string; registrations: number }[];
  attendanceTrend: { date: string; checkIns: number }[];
  capacityTrend: { name: string; capacity: number; confirmed: number; attended: number }[];
  statusBreakdown: { name: string; value: number }[];
  generatedAt: string;
}
export interface ReportResponse { columns: string[]; rows: (string | number)[][]; meta: Record<string, unknown>; }
export interface SystemConfig {
  app: string; version: string; serverTime: string; supabaseUrl: string | null; anonKey: string | null;
  credentials: {
    serviceRoleKey: boolean; dedicatedQrSecret: boolean; googleClientId: boolean;
    googleAuthProxy: boolean; storageBucket: string; smtpEmailDelivery: boolean;
  };
}
