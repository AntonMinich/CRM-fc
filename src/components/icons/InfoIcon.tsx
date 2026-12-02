/** Иконка подсказки: круг с буквой «i». Контурная, толщина линий 1.5. */
export function InfoIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 7.4v3.3" />
      <path d="M8 5.2h0.01" />
    </svg>
  );
}
