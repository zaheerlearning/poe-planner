/* Custom inline SVG marks — no external icon dependencies. */

export function BrandLogo({ className }) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      role="img"
      aria-label="PoE Power Budget Planner logo"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="lg-hex" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--signal)" />
          <stop offset="1" stopColor="var(--signal-deep)" />
        </linearGradient>
      </defs>
      {/* hex node */}
      <path
        d="M24 3.5 41.7 13.75v20.5L24 44.5 6.3 34.25v-20.5z"
        fill="none"
        stroke="url(#lg-hex)"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      {/* network ports dots */}
      <circle cx="13.5" cy="24" r="1.7" fill="var(--signal)" opacity="0.55" />
      <circle cx="34.5" cy="24" r="1.7" fill="var(--signal)" opacity="0.55" />
      {/* power bolt */}
      <path
        d="M26.5 11 16 26h7l-1.5 11L32 22h-7z"
        fill="url(#lg-hex)"
        stroke="var(--signal)"
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CameraIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.5" y="7" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M16.5 10.5 21.5 8v8l-5-2.5z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="8" cy="12" r="2.2" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function WapIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="16.5" r="1.8" fill="currentColor" />
      <path d="M8.4 13a5 5 0 0 1 7.2 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M5.8 10.2a8.7 8.7 0 0 1 12.4 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M3.4 7.4a12.3 12.3 0 0 1 17.2 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function VoipIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="5.5" y="2.5" width="13" height="19" rx="2.2" stroke="currentColor" strokeWidth="1.6" />
      <rect x="8" y="5" width="8" height="5" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="9.5" cy="13" r="0.9" fill="currentColor" />
      <circle cx="12" cy="13" r="0.9" fill="currentColor" />
      <circle cx="14.5" cy="13" r="0.9" fill="currentColor" />
      <circle cx="9.5" cy="16" r="0.9" fill="currentColor" />
      <circle cx="12" cy="16" r="0.9" fill="currentColor" />
      <circle cx="14.5" cy="16" r="0.9" fill="currentColor" />
    </svg>
  );
}

export function DeviceIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="6" width="18" height="12" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M7 10v4M11 10v4M15 10v4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

