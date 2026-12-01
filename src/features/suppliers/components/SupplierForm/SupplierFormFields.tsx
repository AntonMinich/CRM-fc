/**
 * Поля формы поставщика: вкладки «Установочные данные» и «Реквизиты».
 *
 * Разметка, идентификаторы и стили повторяют окно клиента, поэтому оформление
 * берётся из клиентских классов (`clients/components/ClientForm/ClientForm.css`).
 */

import { Fragment, useEffect, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { DETAIL_BLOCKS, DETAIL_LIMITS } from '../../config/supplierFields';
import { SUPPLIER_LIMITS } from '../../utils/validateSupplierForm';
import type { ResponsibleUser } from '../../../clients/types';
import type { LoadStatus, SupplierContact, SupplierFormValues, SupplierTab } from '../../types';
import { SupplierContactsPanel } from '../SupplierContacts/SupplierContactsPanel';
import {
  InteractionsPanel,
  type InteractionsTabProps,
} from '../../../interactions/components/InteractionsPanel/InteractionsPanel';
import {
  PHONE_PLACEHOLDER,
  formatPhoneFieldValue,
  formatPhoneGhostTail,
  movePhoneCaretAfterPrefix,
} from '../../../clients/utils/phone';
import type { SupplierFormApi } from './useSupplierForm';
import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import '../../../clients/components/ClientForm/ClientForm.css';

/** Часть идентификатора поля (kebab-case, как в макете). */
const FIELD_SLUGS: Record<keyof SupplierFormValues, string> = {
  name: 'name',
  unp: 'unp',
  phone: 'phone',
  email: 'email',
  responsibleUserId: 'responsible',
  comment: 'comment',
  regPostalCode: 'reg-postal-code',
  regCountry: 'reg-country',
  regCity: 'reg-city',
  regStreet: 'reg-street',
  regHouse: 'reg-house',
  regBuilding: 'reg-building',
  regApartment: 'reg-apartment',
  postPostalCode: 'post-postal-code',
  postCountry: 'post-country',
  postCity: 'post-city',
  postStreet: 'post-street',
  postHouse: 'post-house',
  postBuilding: 'post-building',
  postApartment: 'post-apartment',
  bankAccount: 'bank-account',
  bankName: 'bank-name',
  bicSwift: 'bic-swift',
  directorName: 'director-name',
};

/** Подсказка пустого поля «Полное наименование компании». */
const NAME_PLACEHOLDER = 'ООО "Компания"';

/** Вкладки окна: «Установочные данные» открывается по умолчанию. */
const TABS: readonly { id: SupplierTab; label: string }[] = [
  { id: 'main', label: 'Установочные данные' },
  { id: 'details', label: 'Реквизиты' },
  { id: 'contacts', label: 'Контактные лица' },
  { id: 'interactions', label: 'Взаимодействия' },
];

/** Данные вкладки «Контактные лица»: у несохранённого поставщика их нет. */
export interface SupplierContactsTabProps {
  supplierId: string | null;
  status: LoadStatus;
  items: SupplierContact[];
  onAdd: () => void;
  onOpen: (contact: SupplierContact) => void;
  onRetry: () => void;
}

interface SupplierFormFieldsProps {
  /** Префикс идентификаторов: `create-supplier` или `edit-supplier`. */
  idPrefix: string;
  form: SupplierFormApi;
  /** Поля отключаются на время отправки запроса. */
  disabled?: boolean;
  /** Переход в карточку поставщика с таким же телефоном (дубль номера). */
  onOpenDuplicate?: (supplierId: string) => void;
  /** Справочник пользователей: поле «Ответственный». */
  users: ResponsibleUser[];
  usersStatus: LoadStatus;
  /** Повторная загрузка справочника пользователей. */
  onRetryUsers: () => void;
  /** Вкладка «Контактные лица»: таблица, кнопка добавления и состояния загрузки. */
  contacts: SupplierContactsTabProps;
  /** Вкладка «Взаимодействия»: список, счётчик просроченных и окна. */
  interactions: InteractionsTabProps;
}

export function SupplierFormFields({
  idPrefix,
  form,
  disabled = false,
  onOpenDuplicate,
  users,
  usersStatus,
  onRetryUsers,
  contacts,
  interactions,
}: SupplierFormFieldsProps) {
  const fieldId = (field: keyof SupplierFormValues) => `${idPrefix}-${FIELD_SLUGS[field]}`;
  const errorId = (field: keyof SupplierFormValues) => `${idPrefix}-${field}-error`;
  const fieldError = (field: keyof SupplierFormValues) => form.errors[field];
  /** Обёртка поля со значком ошибки: значок показывается только при ошибке. */
  const controlClass = (field: keyof SupplierFormValues, modifier = '') =>
    `field-error-tip__control${modifier}${
      fieldError(field) ? ' field-error-tip__control--invalid' : ''
    }`;
  /** Найденный поставщик с таким же УНП: наименование показывается ссылкой. */
  const unpDuplicate = form.unpDuplicate;

  /** Поля блока с включённым флажком «Совпадает…» развёрнуты вручную для просмотра. */
  const [expandedLinked, setExpandedLinked] = useState(false);
  /** Подсказка «ООО "Компания"» скрывается, пока поле в фокусе. */
  const [nameFocused, setNameFocused] = useState(false);

  // Флажок включён заново — блок снова свёрнут.
  useEffect(() => {
    if (form.sameAddress) setExpandedLinked(false);
  }, [form.sameAddress]);

  const tabId = (tab: SupplierTab) => `${idPrefix}-tab-${tab}`;
  const panelId = (tab: SupplierTab) => `${idPrefix}-panel-${tab}`;

  /** Стрелки, Home и End переключают вкладки, как принято в tablist. */
  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = TABS.findIndex((tab) => tab.id === form.activeTab);
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = TABS.length - 1;
    if (next === null) return;

    event.preventDefault();
    const nextTab = TABS[next].id;
    form.setActiveTab(nextTab);
    window.setTimeout(() => document.getElementById(tabId(nextTab))?.focus(), 0);
  };

  // Префикс +375 показывается всегда обычным текстом, дальше — введённые цифры.
  const phoneValue = formatPhoneFieldValue(form.values.phone);
  // Серые позиции маски: показываются «призрачным» текстом поверх поля.
  const phoneGhostTail = formatPhoneGhostTail(form.values.phone);

  return (
    <div className="client-form__body">
      <div className="client-tabs" role="tablist" aria-label="Разделы карточки поставщика">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={tabId(tab.id)}
            className={`client-tab${form.activeTab === tab.id ? ' client-tab--active' : ''}`}
            aria-selected={form.activeTab === tab.id}
            aria-controls={panelId(tab.id)}
            tabIndex={form.activeTab === tab.id ? 0 : -1}
            onClick={() => form.setActiveTab(tab.id)}
            onKeyDown={handleTabKeyDown}
          >
            {tab.id === 'contacts' ? `Контактные лица (${contacts.items.length})` : null}
            {tab.id === 'interactions' ? (
              <>
                Взаимодействия
                {interactions.overdue > 0 ? (
                  <span className="client-tab__count"> ({interactions.overdue})</span>
                ) : null}
              </>
            ) : null}
            {tab.id === 'main' || tab.id === 'details' ? tab.label : null}
          </button>
        ))}
      </div>

      <div
        className="client-form__fields client-form__fields--main"
        role="tabpanel"
        id={panelId('main')}
        aria-labelledby={tabId('main')}
        hidden={form.activeTab !== 'main'}
      >
        <label className="client-field client-field--span-4" htmlFor={fieldId('name')}>
          <span className="client-field__label">
            Полное наименование компании <span className="client-field__required">*</span>
          </span>
          <span className={controlClass('name')}>
            <input
              id={fieldId('name')}
              className="client-field__input"
              ref={form.refs.name}
              value={form.values.name}
              onChange={(event) => form.updateField('name', event.target.value)}
              // Подсказка видна, пока поле пустое и без фокуса; значением не является.
              placeholder={nameFocused ? undefined : NAME_PLACEHOLDER}
              onFocus={() => setNameFocused(true)}
              onBlur={() => setNameFocused(false)}
              maxLength={SUPPLIER_LIMITS.name}
              required
              aria-required="true"
              aria-invalid={Boolean(fieldError('name'))}
              aria-describedby={fieldError('name') ? errorId('name') : undefined}
              disabled={disabled}
            />
            <FieldErrorTip id={errorId('name')} message={fieldError('name') ?? null} />
          </span>
        </label>

        <label className="client-field client-field--span-2" htmlFor={fieldId('unp')}>
          <span className="client-field__label">
            УНП <span className="client-field__required">*</span>
          </span>
          <span className={controlClass('unp')}>
            <input
              id={fieldId('unp')}
              className="client-field__input"
              ref={form.refs.unp}
              value={form.values.unp}
              inputMode="numeric"
              autoComplete="off"
              // В поле допускаются только цифры, длина ограничена девятью знаками.
              onChange={(event) =>
                form.updateField(
                  'unp',
                  event.target.value.replace(/\D/g, '').slice(0, SUPPLIER_LIMITS.unp),
                )
              }
              maxLength={SUPPLIER_LIMITS.unp}
              required
              aria-required="true"
              aria-invalid={Boolean(fieldError('unp'))}
              aria-describedby={fieldError('unp') ? errorId('unp') : undefined}
              disabled={disabled}
            />
            <FieldErrorTip id={errorId('unp')} message={fieldError('unp') ?? null}>
              {unpDuplicate ? (
                <button
                  type="button"
                  className="client-field__link"
                  onClick={() => onOpenDuplicate?.(unpDuplicate.id)}
                >
                  {unpDuplicate.name}
                </button>
              ) : null}
            </FieldErrorTip>
          </span>
        </label>

        <label className="client-field client-field--span-3" htmlFor={fieldId('phone')}>
          <span className="client-field__label">
            Телефон <span className="client-field__required">*</span>
          </span>
          <span className={`client-field__phone ${controlClass('phone')}`}>
            <input
              id={fieldId('phone')}
              className="client-field__input"
              ref={form.refs.phone}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder={PHONE_PLACEHOLDER}
              value={phoneValue}
              onChange={(event) => form.updatePhone(event.target.value)}
              onBlur={form.handlePhoneBlur}
              onKeyDown={form.handlePhoneKeyDown}
              onFocus={(event) => movePhoneCaretAfterPrefix(event.currentTarget)}
              onClick={(event) => movePhoneCaretAfterPrefix(event.currentTarget)}
              disabled={disabled}
              required
              aria-required="true"
              aria-invalid={Boolean(fieldError('phone'))}
              aria-describedby={fieldError('phone') ? errorId('phone') : undefined}
            />
            {/* Серые позиции маски: часть, совпадающая с введённым, прозрачна. */}
            <span className="client-field__phone-ghost" aria-hidden="true">
              <span className="client-field__phone-ghost-typed">{phoneValue}</span>
              {phoneGhostTail}
            </span>
            <FieldErrorTip id={errorId('phone')} message={fieldError('phone') ?? null} />
          </span>
        </label>

        <label className="client-field client-field--span-3" htmlFor={fieldId('email')}>
          <span className="client-field__label">E-mail</span>
          <span className={controlClass('email')}>
            <input
              id={fieldId('email')}
              className="client-field__input"
              ref={form.refs.email}
              type="email"
              value={form.values.email}
              onChange={(event) => form.updateField('email', event.target.value)}
              autoComplete="email"
              maxLength={SUPPLIER_LIMITS.email}
              aria-invalid={Boolean(fieldError('email'))}
              aria-describedby={fieldError('email') ? errorId('email') : undefined}
              disabled={disabled}
            />
            <FieldErrorTip id={errorId('email')} message={fieldError('email') ?? null} />
          </span>
        </label>

        {/* Ответственный: выпадающий список пользователей, как в карточке клиента. */}
        <label className="client-field client-field--span-3" htmlFor={fieldId('responsibleUserId')}>
          <span className="client-field__label">
            Ответственный <span className="client-field__required">*</span>
          </span>
          <span className={controlClass('responsibleUserId', ' field-error-tip__control--select')}>
            <select
              id={fieldId('responsibleUserId')}
              className="client-field__input"
              ref={form.refs.responsibleUserId}
              value={form.values.responsibleUserId}
              onChange={(event) => form.updateField('responsibleUserId', event.target.value)}
              disabled={disabled || usersStatus !== 'ready'}
              required
              aria-required="true"
              aria-invalid={Boolean(fieldError('responsibleUserId'))}
              aria-describedby={
                fieldError('responsibleUserId') ? errorId('responsibleUserId') : undefined
              }
            >
              {usersStatus === 'loading' ? <option value="">Загрузка…</option> : null}
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.fullName}
                </option>
              ))}
            </select>
            <FieldErrorTip
              id={errorId('responsibleUserId')}
              message={fieldError('responsibleUserId') ?? null}
            />
          </span>
          {usersStatus === 'error' ? (
            <span className="client-field__error" role="alert">
              Не удалось загрузить список ответственных
              <button type="button" className="client-field__retry" onClick={onRetryUsers}>
                Повторить
              </button>
            </span>
          ) : null}
        </label>

        {/* Комментарий: необязательное многострочное поле, как в карточке клиента. */}
        <label className="client-field client-field--span-6" htmlFor={fieldId('comment')}>
          <span className="client-field__label">Комментарий</span>
          <span className={controlClass('comment')}>
            <textarea
              id={fieldId('comment')}
              className="client-field__input client-field__textarea client-field__textarea--compact"
              ref={form.refs.comment}
              value={form.values.comment}
              onChange={(event) => form.updateField('comment', event.target.value)}
              rows={3}
              maxLength={SUPPLIER_LIMITS.comment}
              aria-invalid={Boolean(fieldError('comment'))}
              aria-describedby={fieldError('comment') ? errorId('comment') : undefined}
              disabled={disabled}
            />
            <FieldErrorTip id={errorId('comment')} message={fieldError('comment') ?? null} />
          </span>
          <span className="client-field__counter">
            {form.values.comment.length} / {SUPPLIER_LIMITS.comment}
          </span>
        </label>
      </div>

      <div
        className="client-form__fields client-form__fields--addresses"
        role="tabpanel"
        id={panelId('details')}
        aria-labelledby={tabId('details')}
        hidden={form.activeTab !== 'details'}
      >
        {DETAIL_BLOCKS.map((block, index) => {
          // Блок с флажком «Совпадает…»: при включённом флажке поля скрываются,
          // а стрелка у заголовка раскрывает их только для просмотра.
          const collapsible = Boolean(block.linked) && form.sameAddress;
          const fieldsVisible = !collapsible || expandedLinked;
          const gridId = `${idPrefix}-address-grid-${index}`;
          return (
          <Fragment key={block.title}>
            {/* Линия — отдельный элемент над заголовком следующего блока. */}
            {index > 0 ? <div className="client-address__divider" aria-hidden="true" /> : null}
            <fieldset className="client-address">
              <legend className="client-address__title">
                {collapsible ? (
                  <button
                    type="button"
                    className="client-address__toggle"
                    aria-expanded={expandedLinked}
                    aria-controls={gridId}
                    onClick={() => setExpandedLinked((previous) => !previous)}
                  >
                    <span>{block.title}</span>
                    <span className="client-address__arrow" aria-hidden="true" />
                  </button>
                ) : (
                  block.title
                )}
              </legend>
              {block.linked ? (
                <label className="client-address__same" htmlFor={`${idPrefix}-post-same`}>
                  <input
                    id={`${idPrefix}-post-same`}
                    type="checkbox"
                    className="client-address__same-input"
                    checked={form.sameAddress}
                    onChange={(event) => form.toggleSameAddress(event.target.checked)}
                    disabled={disabled}
                  />
                  Совпадает с адресом регистрации
                </label>
              ) : null}
              <div className="client-address__grid" id={gridId} hidden={!fieldsVisible}>
                {block.fields.map(({ field, label, span, upper }) => {
                  // Поля скопированного адреса недоступны для правки.
                  const locked = Boolean(block.linked) && form.sameAddress;
                  return (
                    <label
                      className={`client-field client-address__field client-address__field--span-${span}${
                        locked ? ' client-address__field--locked' : ''
                      }`}
                      htmlFor={fieldId(field)}
                      key={field}
                    >
                      <span className="client-field__label">{label}</span>
                      <span className={controlClass(field)}>
                        <input
                          id={fieldId(field)}
                          className="client-field__input"
                          ref={form.refs[field]}
                          value={form.values[field]}
                          onChange={(event) =>
                            form.updateField(
                              field,
                              upper ? event.target.value.toUpperCase() : event.target.value,
                            )
                          }
                          maxLength={DETAIL_LIMITS[field]}
                          aria-invalid={Boolean(fieldError(field))}
                          aria-describedby={fieldError(field) ? errorId(field) : undefined}
                          disabled={disabled || locked}
                        />
                        <FieldErrorTip id={errorId(field)} message={fieldError(field) ?? null} />
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </Fragment>
          );
        })}
      </div>

      <div
        className="client-form__fields client-form__fields--contacts"
        role="tabpanel"
        id={panelId('contacts')}
        aria-labelledby={tabId('contacts')}
        hidden={form.activeTab !== 'contacts'}
      >
        <SupplierContactsPanel
          supplierId={contacts.supplierId}
          status={contacts.status}
          items={contacts.items}
          onAdd={contacts.onAdd}
          onOpen={contacts.onOpen}
          onRetry={contacts.onRetry}
        />
      </div>
      <div
        className="client-form__fields client-form__fields--interactions"
        role="tabpanel"
        id={panelId('interactions')}
        aria-labelledby={tabId('interactions')}
        hidden={form.activeTab !== 'interactions'}
      >
        <InteractionsPanel
          owner={interactions.owner}
          ownerId={interactions.ownerId}
          overdue={interactions.overdue}
          onOverdueChange={interactions.onOverdueChange}
          entry={interactions.entry ?? null}
        />
      </div>



    </div>
  );
}
