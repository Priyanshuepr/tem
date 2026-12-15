import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Upload, Trash2, UserPlus, Pencil, XCircle, PlayCircle, Shield, CalendarCheck2 } from 'lucide-react';
import { get, post, put, del, qs, ApiError } from '../../lib/api';
import type { EventItem, Category, Profile } from '../../lib/types';
import { toLocalInput, toIso, fmtDateTime } from '../../lib/utils';
import { useToast, Button, Badge, Card, ErrorState, PageHeader, Field, Input, Select, Textarea } from '../../components/ui';
import { eventFormSchema, defaultEventForm, type EventForm } from './shared';

type StaffRow = { user_id: string; role: string; profile?: Profile | null };

export default function EventEditor() {
  const { id } = useParams();
  const editing = Boolean(id);
  const toast = useToast();
  const navigate = useNavigate();
  const [categories, setCategories] = useState<Category[]>([]);
  const [cover, setCover] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState<EventItem | null>(null);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [staffEmail, setStaffEmail] = useState('');
  const { register, handleSubmit, reset, setError, watch, setValue, formState: { errors } } = useForm<EventForm>({ defaultValues: defaultEventForm() });
  const status = watch('status');

  const load = useCallback(async () => {
    try {
      const cats = await get<Category[]>('/api/categories');
      setCategories(cats);
      if (!editing && cats.length) setValue('category', cats[0].name);
      if (editing) {
        const e = await get<EventItem>(`/api/events${qs({ scope: 'single', id })}`);
        setCurrent(e); setCover(e.cover_url);
        reset({
          name: e.name, description: e.description, category: e.category, venue: e.venue,
          starts_at: toLocalInput(e.starts_at), ends_at: toLocalInput(e.ends_at), capacity: e.capacity,
          registration_opens_at: toLocalInput(e.registration_opens_at), registration_closes_at: toLocalInput(e.registration_closes_at),
          contact_email: e.contact_email, eligibility: e.eligibility || '', eligibility_domain: e.eligibility_domain || '',
          instructions: e.instructions || '', visibility: e.visibility,
          status: e.status === 'cancelled' || e.status === 'completed' ? 'draft' : e.status,
          waitlist_enabled: e.waitlist_enabled, checkin_enabled: e.checkin_enabled,
          checkin_opens_at: e.checkin_opens_at ? toLocalInput(e.checkin_opens_at) : '',
          checkin_closes_at: e.checkin_closes_at ? toLocalInput(e.checkin_closes_at) : '',
        });
        setStaff(await get<StaffRow[]>(`/api/staff${qs({ eventId: id })}`));
      }
    } catch (err) { setServerError(err instanceof Error ? err.message : 'Could not load the editor.'); }
  }, [editing, id, reset, setValue]);
  useEffect(() => { load(); }, [load]);

  const uploadCover = async (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { toast.push('Only JPEG, PNG or WebP images are allowed.', 'error'); return; }
    if (file.size > 3 * 1024 * 1024) { toast.push('Image must be smaller than 3 MB.', 'error'); return; }
    setUploading(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(new Error('Could not read the file'));
        reader.readAsDataURL(file);
      });
      const res = await post<{ url: string }>('/api/uploads', { fileName: file.name, fileBase64: base64, contentType: file.type });
      setCover(res.url); toast.push('Cover uploaded and validated.', 'success');
    } catch (err) { toast.push(err instanceof ApiError ? err.message : 'Upload failed.', 'error'); }
    finally { setUploading(false); }
  };

  const submit = async (values: EventForm) => {
    const parsed = eventFormSchema.safeParse(values);
    if (!parsed.success) { parsed.error.issues.forEach((i) => setError(i.path[0] as keyof EventForm, { message: i.message })); return; }
    const d = parsed.data;
    const payload = {
      ...d, cover_url: cover,
      starts_at: toIso(d.starts_at), ends_at: toIso(d.ends_at),
      registration_opens_at: toIso(d.registration_opens_at), registration_closes_at: toIso(d.registration_closes_at),
      checkin_opens_at: d.checkin_opens_at ? toIso(d.checkin_opens_at) : null,
      checkin_closes_at: d.checkin_closes_at ? toIso(d.checkin_closes_at) : null,
      eligibility: d.eligibility || null, eligibility_domain: d.eligibility_domain || null, instructions: d.instructions || null,
    };
    setBusy(true); setServerError('');
    try {
      if (editing) { await put('/api/events', { id, ...payload }); toast.push('Event updated and participants notified.', 'success'); await load(); }
      else {
        const created = await post<EventItem>('/api/events', payload);
        toast.push(payload.status === 'published' ? 'Event published.' : 'Draft created.', 'success');
        navigate(`/organizer/events/${created.id}`, { replace: true });
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not save the event.';
      setServerError(msg); toast.push(msg, 'error');
    } finally { setBusy(false); }
  };

  const changeStatus = async (action: string) => {
    if (!current) return;
    setBusy(true);
    try { await put('/api/events', { id: current.id, action }); toast.push(`Event ${action} successful.`, 'success'); await load(); }
    catch (err) { toast.push(err instanceof Error ? err.message : 'Action failed.', 'error'); }
    finally { setBusy(false); }
  };
  const addStaff = async () => {
    if (!current || !staffEmail.trim()) return;
    try { await post('/api/staff', { eventId: current.id, email: staffEmail.trim() }); setStaffEmail(''); toast.push('Staff assigned to this event.', 'success'); await load(); }
    catch (err) { toast.push(err instanceof ApiError ? err.message : 'Could not assign staff.', 'error'); }
  };
  const removeStaff = async (userId: string) => {
    if (!current) return;
    try { await del('/api/staff', { eventId: current.id, staffUserId: userId }); toast.push('Staff assignment removed.', 'success'); await load(); }
    catch (err) { toast.push(err instanceof Error ? err.message : 'Could not remove staff.', 'error'); }
  };

  return (
    <>
      <PageHeader eyebrow={editing ? 'Manage event' : 'Create event'} title={editing ? current?.name || 'Edit event' : 'Create a new event'} description="Required fields, positive capacity and valid date windows are validated on both client and server." actions={<Link to="/organizer/events" className="btn btn-secondary btn-sm">← All events</Link>} />
      {serverError && <div className="mb-5"><ErrorState message={serverError} /></div>}
      <form onSubmit={handleSubmit(submit)} noValidate className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card className="p-6 space-y-4">
            <h2 className="font-extrabold text-base">Basics</h2>
            <Field label="Event name" error={errors.name?.message}><Input {...register('name')} placeholder="TECH FEST 2026" /></Field>
            <Field label="Description" error={errors.description?.message}><Textarea {...register('description')} placeholder="What is this event about? Who should attend?" rows={5} /></Field>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Category" error={errors.category?.message}><Select {...register('category')}><option value="">Choose…</option>{categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}</Select></Field>
              <Field label="Venue" error={errors.venue?.message}><Input {...register('venue')} placeholder="Main Auditorium, Campus North" /></Field>
            </div>
            <Field label="Cover image" hint="JPEG, PNG or WebP up to 3 MB. Uploads are content-checked server-side.">
              <div className="flex items-center gap-3">
                <label className="btn btn-secondary btn-sm cursor-pointer"><Upload size={15} /> {uploading ? 'Uploading…' : 'Upload cover'}<input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadCover(f); }} /></label>
                {cover && <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => setCover(null)}><Trash2 size={14} /> Remove</button>}
              </div>
              {cover && <img src={cover} alt="Cover preview" className="mt-3 h-32 w-full object-cover rounded-xl border border-line" />}
            </Field>
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="font-extrabold text-base">Schedule & capacity</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Starts at" error={errors.starts_at?.message}><Input type="datetime-local" {...register('starts_at')} /></Field>
              <Field label="Ends at" error={errors.ends_at?.message}><Input type="datetime-local" {...register('ends_at')} /></Field>
              <Field label="Registration opens" error={errors.registration_opens_at?.message}><Input type="datetime-local" {...register('registration_opens_at')} /></Field>
              <Field label="Registration closes" error={errors.registration_closes_at?.message}><Input type="datetime-local" {...register('registration_closes_at')} /></Field>
              <Field label="Capacity" error={errors.capacity?.message} hint="Cannot later be reduced below confirmed registrations."><Input type="number" min={1} {...register('capacity', { valueAsNumber: true })} /></Field>
              <Field label="Contact email" error={errors.contact_email?.message}><Input type="email" {...register('contact_email')} placeholder="events@college.edu" /></Field>
            </div>
            {current && <p className="text-[11.5px] text-muted">Currently <strong>{current.confirmed_count ?? 0}</strong> confirmed registrations. Reducing capacity below this number is rejected by the server.</p>}
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="font-extrabold text-base">Eligibility, rules & check-in</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Eligibility description"><Input {...register('eligibility')} placeholder="Open to all enrolled students" /></Field>
              <Field label="Restrict to email domain" hint="Optional. Server verifies the student's email domain."><Input {...register('eligibility_domain')} placeholder="college.edu" /></Field>
              <Field label="Check-in opens (optional)"><Input type="datetime-local" {...register('checkin_opens_at')} /></Field>
              <Field label="Check-in closes (optional)" error={errors.checkin_closes_at?.message}><Input type="datetime-local" {...register('checkin_closes_at')} /></Field>
            </div>
            <Field label="Instructions & rules"><Textarea {...register('instructions')} placeholder="Bring your student ID. Doors close 15 minutes after start." rows={3} /></Field>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="flex items-center gap-3 p-3 rounded-xl bg-surface-2 cursor-pointer"><input type="checkbox" className="w-4 h-4 accent-[var(--brand)]" {...register('waitlist_enabled')} /><span><span className="block text-[13px] font-bold">Enable waitlist</span><span className="block text-[11px] text-muted">Auto-promote next participant when a seat opens</span></span></label>
              <label className="flex items-center gap-3 p-3 rounded-xl bg-surface-2 cursor-pointer"><input type="checkbox" className="w-4 h-4 accent-[var(--brand)]" {...register('checkin_enabled')} /><span><span className="block text-[13px] font-bold">Enable QR check-in</span><span className="block text-[11px] text-muted">Required for the scanner to accept passes</span></span></label>
            </div>
          </Card>

          {editing && current && (
            <Card className="p-6">
              <h2 className="font-extrabold text-base flex items-center gap-2"><Shield size={17} className="brand-text" /> Assigned staff</h2>
              <p className="text-muted text-xs mt-1">Only assigned staff may scan passes for this event.</p>
              <div className="flex gap-2 mt-4">
                <Input placeholder="staff@college.edu" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} type="email" />
                <Button type="button" variant="secondary" onClick={addStaff}><UserPlus size={15} /> Assign</Button>
              </div>
              <div className="mt-4 space-y-2">
                {staff.length === 0 && <p className="text-muted text-xs">No staff assigned. The event owner can always scan.</p>}
                {staff.map((s) => (
                  <div key={s.user_id} className="flex items-center gap-3 p-3 rounded-xl bg-surface-2">
                    <div className="flex-1 min-w-0"><p className="text-[13px] font-bold truncate">{s.profile?.full_name || s.user_id}</p><p className="text-[11px] text-muted truncate">{s.profile?.email || ''}</p></div>
                    <Badge tone={s.role === 'manager' ? 'info' : 'neutral'}>{s.role}</Badge>
                    <button type="button" onClick={() => removeStaff(s.user_id)} className="btn btn-ghost btn-sm text-danger" aria-label="Remove staff"><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card className="p-5 lg:sticky lg:top-[86px]">
            <h3 className="font-extrabold text-base">Publish settings</h3>
            <div className="mt-4 space-y-4">
              <Field label="Visibility"><Select {...register('visibility')}><option value="public">Public — listed in discovery</option><option value="unlisted">Unlisted — direct link only</option></Select></Field>
              <Field label="Status on save"><Select {...register('status')}><option value="draft">Draft</option><option value="published">Published</option></Select></Field>
            </div>
            <div className="mt-5 p-3 rounded-xl bg-surface-2 text-[11.5px] text-muted leading-relaxed">
              {status === 'published' ? 'Published events appear in student discovery immediately. Capacity is enforced atomically in PostgreSQL.' : 'Drafts are hidden from students and cannot accept registrations.'}
            </div>
            <Button type="submit" className="w-full mt-5" loading={busy}><Pencil size={15} /> {editing ? 'Save changes' : 'Create event'}</Button>
            {editing && current && (
              <div className="mt-5 pt-5 border-t border-line space-y-2">
                <p className="text-[11px] font-bold uppercase text-muted mb-2">Lifecycle actions</p>
                {current.status !== 'published' && <Button type="button" variant="secondary" className="w-full" onClick={() => changeStatus('publish')} disabled={busy}><PlayCircle size={15} /> Publish</Button>}
                {current.status === 'published' && <Button type="button" variant="secondary" className="w-full" onClick={() => changeStatus('unpublish')} disabled={busy}><CalendarCheck2 size={15} /> Unpublish to draft</Button>}
                {current.status !== 'completed' && <Button type="button" variant="secondary" className="w-full" onClick={() => changeStatus('complete')} disabled={busy}>Mark completed</Button>}
                {current.status !== 'cancelled' && <Button type="button" variant="danger" className="w-full" onClick={() => { if (window.confirm('Cancel this event? All participants will be notified and check-in will be unavailable.')) changeStatus('cancel'); }} disabled={busy}><XCircle size={15} /> Cancel event</Button>}
                <p className="text-[10.5px] text-muted pt-1">Created {fmtDateTime(current.created_at)} · every change is audit logged.</p>
              </div>
            )}
          </Card>
        </div>
      </form>
    </>
  );
}
