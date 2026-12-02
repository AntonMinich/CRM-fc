/**
 * Окно «Создать заявку»: инициатор вводит только наименование, описание
 * проблемы и вложения. Остальные поля заполняет сотрудник IT при взятии в работу.
 */

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import { ServiceDeskApiError, createServiceDeskTicket } from '../../api/serviceDeskApi';
import type { ServiceDeskTicket, ServiceDeskUploadFile } from '../../types';
import { AttachmentsField } from '../AttachmentsField/AttachmentsField';
// Поля и кнопки окна оформлены общим стилем карточек.
import '../../../clients/components/ClientForm/ClientForm.css';

interface CreateTicketModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (ticket: ServiceDeskTicket) => void;
}

export function CreateTicketModal({ open, onClose, onCreated }: CreateTicketModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<ServiceDeskUploadFile[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // При открытии поля заполняются заново.
  useEffect(() => {
    if (!open) return;
    setTitle('');
    setDescription('');
    setFiles([]);
    setErrors({});
    setFormError(null);
    setSubmitting(false);
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const clearError = (field: string) =>
    setErrors((previous) => {
      if (!(field in previous)) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });

  const controlClass = (field: string) =>
    `field-error-tip__control${errors[field] ? ' field-error-tip__control--invalid' : ''}`;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (title.trim() === '') nextErrors.title = 'Введите наименование';
    if (description.trim() === '') nextErrors.description = 'Опишите проблему';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      document
        .getElementById(nextErrors.title ? 'sd-ticket-title' : 'sd-ticket-description')
        ?.focus();
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const ticket = await createServiceDeskTicket({
        title: title.trim(),
        description: description.trim(),
        attachments: files,
      });
      onCreated(ticket);
    } catch (error) {
      if (error instanceof ServiceDeskApiError && error.fieldErrors) {
        setErrors({
          title: error.fieldErrors.title ?? '',
          description: error.fieldErrors.description ?? '',
        });
      }
      setFormError(error instanceof Error ? error.message : 'Не удалось создать заявку');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="client-modal"
      aria-labelledby="sd-ticket-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <button
        type="button"
        className="client-modal__close"
        aria-label="Закрыть"
        onClick={onClose}
        disabled={submitting}
      >
        ×
      </button>

      <h2 className="client-modal__title" id="sd-ticket-modal-title">
        Создать заявку
      </h2>

      <form className="client-form" onSubmit={handleSubmit} noValidate>
        <div className="client-form__fields client-form__fields--main">
          <label className="client-field client-field--span-6" htmlFor="sd-ticket-title">
            <span className="client-field__label">
              Наименование <span className="client-field__required">*</span>
            </span>
            <span className={controlClass('title')}>
              <input
                id="sd-ticket-title"
                className="client-field__input"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  clearError('title');
                }}
                maxLength={200}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? 'sd-ticket-title-error' : undefined}
                disabled={submitting}
              />
              <FieldErrorTip id="sd-ticket-title-error" message={errors.title || null} />
            </span>
          </label>

          <label className="client-field client-field--span-6" htmlFor="sd-ticket-description">
            <span className="client-field__label">
              Описание проблемы <span className="client-field__required">*</span>
            </span>
            <span className={controlClass('description')}>
              <textarea
                id="sd-ticket-description"
                className="client-field__input client-field__textarea"
                value={description}
                onChange={(event) => {
                  setDescription(event.target.value);
                  clearError('description');
                }}
                rows={5}
                maxLength={5000}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.description)}
                aria-describedby={errors.description ? 'sd-ticket-description-error' : undefined}
                disabled={submitting}
              />
              <FieldErrorTip id="sd-ticket-description-error" message={errors.description || null} />
            </span>
          </label>

          <div className="client-field client-field--span-6">
            <AttachmentsField
              files={files}
              onChange={setFiles}
              disabled={submitting}
              label="Вложения: скриншоты и файлы"
            />
          </div>
        </div>

        {formError ? (
          <p className="client-form__error" role="alert">
            {formError}
          </p>
        ) : null}

        <div className="client-form__actions">
          <button
            type="button"
            className="client-button client-button--secondary"
            onClick={onClose}
            disabled={submitting}
          >
            Отмена
          </button>
          <button
            type="submit"
            className="client-button client-button--primary"
            disabled={submitting}
          >
            {submitting ? 'Сохранение…' : 'Создать заявку'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
