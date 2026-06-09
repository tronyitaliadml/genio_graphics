import logoSrc from '../assets/genio-mark.png';

interface WordmarkProps {
  badge?: string;
  size?: 'sm' | 'md' | 'titlebar';
}

export function Wordmark({ badge, size = 'md' }: WordmarkProps) {
  const metrics = {
    sm: { markPx: 24, fontSize: '16px', badgeSize: '8px', gap: '8px', badgeMarginTop: '4px' },
    titlebar: {
      markPx: 28,
      fontSize: '15px',
      badgeSize: '9px',
      gap: '8px',
      badgeMarginTop: '4px',
    },
    md: { markPx: 56, fontSize: '30px', badgeSize: '10px', gap: '12px', badgeMarginTop: '8px' },
  }[size];
  return (
    <span className="inline-flex items-center leading-none" style={{ gap: metrics.gap }}>
      <img
        src={logoSrc}
        alt="Genio"
        width={metrics.markPx}
        height={metrics.markPx}
        className="shrink-0"
        draggable={false}
      />
      <span className="flex flex-col">
        <span
          className="leading-none"
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: metrics.fontSize,
            fontWeight: 600,
            letterSpacing: '0',
            color: 'var(--color-text-primary)',
          }}
        >
          Genio
        </span>
        {badge ? (
          <span
            className="font-medium uppercase leading-none"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: metrics.badgeSize,
              letterSpacing: '0.12em',
              color: 'var(--color-text-muted)',
              marginTop: metrics.badgeMarginTop,
            }}
          >
            {badge}
          </span>
        ) : null}
      </span>
    </span>
  );
}
