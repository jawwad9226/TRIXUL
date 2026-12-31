export default function BrandMark({ size = 30 }) {
  return (
    <svg
      aria-hidden="true"
      className="sy-mark"
      fill="none"
      height={size}
      viewBox="0 0 32 32"
      width={size}
    >
      <rect fill="#23573f" height="30" rx="9" stroke="rgba(255,253,249,0.28)" strokeWidth="1" width="30" x="1" y="1" />
      <path
        d="M9.5 23C9.5 18.2 14.2 17.8 16.2 15.8C18.2 13.8 22.5 13.4 22.5 9"
        stroke="#fffdf9"
        strokeLinecap="round"
        strokeWidth="2.6"
      />
      <circle cx="9.5" cy="23" fill="#fffdf9" r="2.7" />
      <circle cx="22.5" cy="9" fill="#e58c2e" r="3.4" stroke="#fffdf9" strokeWidth="1.2" />
    </svg>
  )
}
