/**
 * Иконки панели настроек Service Desk: карандаш, корзина, плюс, переключатель.
 * Контурные, как иконки проекта: 20×20, штрих 1.5, цвет — currentColor.
 */

import type { ReactNode } from 'react';

/** Обёртка иконки: параметры как у иконок проекта. */
function Svg({ children }: { children: ReactNode }) {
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
      {children}
    </svg>
  );
}

/** Карандаш: правка названия. */
export function PencilIcon() {
  return (
    <Svg>
      <path d="M13.5 3.5 16.5 6.5 7 16H4v-3l9.5-9.5Z" />
      <path d="m11.5 5.5 3 3" />
    </Svg>
  );
}

/** Корзина: удаление строки. */
export function TrashIcon() {
  return (
    <Svg>
      <path d="M3.5 5.5h13M8 5.5V3.5h4v2" />
      <path d="M5.5 5.5 6.4 16a1 1 0 0 0 1 .9h5.2a1 1 0 0 0 1-.9l.9-10.5" />
      <path d="M8.5 8.5v5M11.5 8.5v5" />
    </Svg>
  );
}

/** Плюс: добавление шаблона. */
export function PlusIcon() {
  return (
    <Svg>
      <path d="M10 4v12M4 10h12" />
    </Svg>
  );
}

/** Галочка: сохранить правку. */
export function CheckIcon() {
  return (
    <Svg>
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </Svg>
  );
}

/** Крестик: отменить правку. */
export function CrossIcon() {
  return (
    <Svg>
      <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />
    </Svg>
  );
}

/** Переключатель активности: включён — кружок справа, выключен — слева. */
export function ToggleIcon({ on }: { on: boolean }) {
  return (
    <Svg>
      <rect x="2.5" y="6" width="15" height="8" rx="4" />
      <circle cx={on ? 13.5 : 6.5} cy="10" r="2.4" fill="currentColor" stroke="none" />
    </Svg>
  );
}
