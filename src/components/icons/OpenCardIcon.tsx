/** Иконка «Открыть карточку»: рамка с выходящей стрелкой. Контурная, толщина линий 1.5. */
export function OpenCardIcon() {
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M11.5 3.75h4.75v4.75" />
      <path d="M16.25 3.75 9.5 10.5" />
      <path d="M15 11.75v3.5a1 1 0 0 1-1 1H5.25a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1h3.5" />
    </svg>
  );
}
