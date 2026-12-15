import { createContext, useContext, useState, useCallback, forwardRef, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes, type ReactElement } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, X, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { cn } from '../lib/utils';

type Tone = 'success' | 'error' | 'info';
interface ToastItem { id: number; title: string; tone: Tone; }
const ToastCtx = createContext<{ push: (title: string, tone?: Tone) => void }>({ push: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((title: string, tone: Tone = 'info') => {
    const id = Date.now() + Math.random();
    setItems((prev) => [...prev, { id, title, tone }]);
    setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== id)), 4800);
  }, []);
  const icon = (t: Tone) => t === 'success' ? <CheckCircle2 size={17} /> : t === 'error' ? <AlertCircle size={17} /> : <Info size={17} />;
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2 w-[min(360px,calc(100vw-40px))]" role="status" aria-live="polite">
        <AnimatePresence>
          {items.map((i) => (
            <motion.div key={i.id} initial={{ opacity: 0, y: 16, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 30 }}
              className={cn('card flex items-start gap-3 p-3.5 text-sm font-semibold', i.tone === 'error' ? 'text-danger' : i.tone === 'success' ? 'text-[var(--ok)]' : 'text-ink')}>
              {icon(i.tone)}<span className="flex-1 leading-snug">{i.title}</span>
              <button onClick={() => setItems((p) => p.filter((x) => x.id !== i.id))} aria-label="Dismiss" className="text-muted hover:text-ink"><X size={15} /></button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md'; loading?: boolean };
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, className, children, disabled, ...rest }, ref) {
  return (
    <button ref={ref} disabled={disabled || loading} className={cn('btn', `btn-${variant}`, size === 'sm' && 'btn-sm', className)} {...rest}>
      {loading && <Loader2 size={15} className="spin" />}{children}
    </button>
  );
});

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn('input', className)} {...rest} />;
});
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...rest }, ref) {
  return <select ref={ref} className={cn('select', className)} {...rest} />;
});
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn('textarea', className)} {...rest} />;
});

export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
      {hint && !error && <p className="text-muted text-[11px] mt-1.5">{hint}</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

export function Badge({ tone = 'neutral', children, className }: { tone?: 'ok' | 'warn' | 'danger' | 'info' | 'neutral'; children: ReactNode; className?: string }) {
  return <span className={cn('badge', `badge-${tone}`, className)}>{children}</span>;
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('card', className)} {...rest}>{children}</div>;
}

export function Skeleton({ className }: { className?: string }) { return <div className={cn('skeleton', className)} />; }

export function EmptyState({ icon, title, description, action }: { icon?: ReactElement; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="card p-10 text-center flex flex-col items-center">
      <div className="w-12 h-12 rounded-2xl bg-surface-2 flex items-center justify-center text-muted mb-4">{icon || <Info size={22} />}</div>
      <h3 className="font-extrabold text-base mb-1.5">{title}</h3>
      {description && <p className="text-muted text-sm max-w-sm leading-relaxed">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card p-6 border-dashed flex flex-col sm:flex-row items-start sm:items-center gap-4">
      <AlertCircle className="text-danger shrink-0" size={22} />
      <div className="flex-1"><h3 className="font-bold text-sm">Something went wrong</h3><p className="text-muted text-sm mt-0.5">{message}</p></div>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>Retry</Button>}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
      <div>
        {eyebrow && <p className="text-[11px] font-extrabold uppercase tracking-[.14em] brand-text mb-1.5">{eyebrow}</p>}
        <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight leading-tight">{title}</h1>
        {description && <p className="text-muted text-sm mt-1.5 max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ icon, label, value, sub, tone = 'info' }: { icon: ReactElement; label: string; value: string | number; sub?: string; tone?: 'ok' | 'warn' | 'danger' | 'info' | 'neutral' }) {
  return (
    <Card className="p-5 card-hover">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-muted text-xs font-bold uppercase tracking-wide">{label}</p>
          <p className="text-[28px] font-extrabold tracking-tight mt-1.5 leading-none">{value}</p>
          {sub && <p className="text-muted text-[11.5px] mt-2">{sub}</p>}
        </div>
        <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center', `badge-${tone}`)}>{icon}</div>
      </div>
    </Card>
  );
}

export function Modal({ open, onClose, title, children, width = 'max-w-lg' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: string }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div className={cn('card w-full p-6 max-h-[90vh] overflow-y-auto scroll-thin', width)} initial={{ opacity: 0, y: 18, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-extrabold text-lg">{title}</h2>
              <button onClick={onClose} aria-label="Close" className="btn btn-ghost btn-sm p-2"><X size={18} /></button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Tabs({ tabs, active, onChange }: { tabs: { id: string; label: string }[]; active: string; onChange: (id: string) => void }) {
  return (
    <div className="flex gap-1 bg-surface-2 p-1 rounded-xl w-fit max-w-full overflow-x-auto scroll-thin">
      {tabs.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)} className={cn('px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition', active === t.id ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}>{t.label}</button>
      ))}
    </div>
  );
}
