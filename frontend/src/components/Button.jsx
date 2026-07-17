import { useState } from 'react';
import { Loader2 } from 'lucide-react';

/**
 * Botão com ripple, loading e variantes. variant: 'primary'|'ghost'|'outline'.
 */
export default function Button({
  children, onClick, variant = 'primary', loading = false, disabled = false,
  size, icon: Icon, className = '', type = 'button', title,
}) {
  const [ripples, setRipples] = useState([]);

  function handle(e) {
    if (disabled || loading) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const id = Date.now();
    setRipples((r) => [...r, { id, x: e.clientX - rect.left - size / 2, y: e.clientY - rect.top - size / 2, size }]);
    setTimeout(() => setRipples((r) => r.filter((x) => x.id !== id)), 600);
    onClick?.(e);
  }

  const cls = [
    'btn',
    variant === 'ghost' && 'btn-ghost',
    variant === 'outline' && 'btn-outline',
    size === 'sm' && 'btn-sm',
    className,
  ].filter(Boolean).join(' ');

  return (
    <button type={type} className={cls} onClick={handle} disabled={disabled || loading} title={title} aria-busy={loading}>
      {loading ? <Loader2 size={16} className="spin-ic" /> : Icon ? <Icon size={16} /> : null}
      {children}
      {ripples.map((r) => (
        <span key={r.id} className="ripple" style={{ left: r.x, top: r.y, width: r.size, height: r.size }} />
      ))}
    </button>
  );
}
