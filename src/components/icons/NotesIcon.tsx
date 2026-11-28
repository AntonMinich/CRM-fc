/** Иконка раздела «Мои заметки»: блокнот с уголком и строками. Контурная, толщина линий 1.5. */
export function NotesIcon() {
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
      <path d="M5 2.75h6.5L15.5 6.75v10.5h-10.5z" />
      <path d="M11.25 2.75v4h4.25" />
      <path d="M7 10h6M7 12.75h6M7 15.5h3.5" />
    </svg>
  );
}