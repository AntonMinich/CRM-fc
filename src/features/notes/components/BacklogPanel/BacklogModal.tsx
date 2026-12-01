/** Окно карточки бэклога: создание и редактирование. */

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';

import {
  NotesApiError,
  createBacklogCard,
  updateBacklogCard,
} from '../../api/notesApi';
import type { BacklogCard, BacklogType } from '../../types';
import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import '../../../clients/components/ClientForm/ClientForm.css';
import './BacklogModal.css';

interface BacklogModalProps {
  open: boolean;
  /** null — создание новой карточки. */
  card: BacklogCard | null;
  onClose: () => void;
  onSaved: (card: BacklogCard) => void;
}

const TYPE_OPTIONS: readonly { value: BacklogType; label: string }[] = [
  { value: 'idea', label: 'Идея' },
  { value: 'perspective', label: 'Задача на перспективу' },
];

export function BacklogModal({ open, card, onClose, onSaved }: BacklogModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<BacklogType>('idea');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(card?.title ?? '');
    setDescription(card?.description ?? '');
    setType(card?.type ?? 'idea');
    setTitleError(null);
    setFormError(null);
    setSubmitting(false);
  }, [open, card]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (trimmedTitle === '') {
      setTitleError('Введите название');
      document.getElementById('backlog-title')?.focus();
      return;
    }
    if (trimmedTitle.length > 200) {
      setTitleError('Не более 200 символов');
      document.getElementById('backlog-title')?.focus();
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        title: trimmedTitle,
        description: description.trim() === '' ? null : description.trim(),
        type,
      };
      const saved = card
        ? await updateBacklogCard(card.id, payload)
        : await createBacklogCard(payload);
      setSubmitting(false);
      onSaved(saved);
    } catch (error) {
      setSubmitting(false);
      if (error instanceof NotesApiError && error.fieldErrors?.title) {
        setTitleError(error.fieldErrors.title);
      }
      setFormError(error instanceof Error ? error.message : 'Не удалось сохранить карточку');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="client-modal"
      aria-labelledby="backlog-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!submitting) onClose();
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

      <h2 className="client-modal__title" id="backlog-modal-title">
        {card ? 'Карточка бэклога' : 'Новая карточка бэклога'}
      </h2>

      <form className="client-form" onSubmit={handleSubmit} noValidate>
        <label className="client-field" htmlFor="backlog-title">
          <span className="client-field__label">
            Название <span className="client-field__required">*</span>
          </span>
          <span
            className={`field-error-tip__control${
              titleError ? ' field-error-tip__control--invalid' : ''
            }`}
          >
            <input
              id="backlog-title"
              className="client-field__input"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                setTitleError(null);
              }}
              maxLength={200}
              aria-invalid={Boolean(titleError)}
              aria-describedby={titleError ? 'backlog-title-error' : undefined}
              disabled={submitting}
              autoFocus
            />
            <FieldErrorTip id="backlog-title-error" message={titleError} />
          </span>
        </label>

        <label className="client-field" htmlFor="backlog-type">
          <span className="client-field__label">Тип</span>
          <select
            id="backlog-type"
            className="client-field__input"
            value={type}
            onChange={(event) => setType(event.target.value as BacklogType)}
            disabled={submitting}
          >
            {TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="client-field" htmlFor="backlog-description">
          <span className="client-field__label">Описание</span>
          <textarea
            id="backlog-description"
            className="client-field__input client-field__textarea"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={4}
            maxLength={1000}
            disabled={submitting}
          />
        </label>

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
            {submitting ? 'Сохранение…' : 'Сохранить'}
          </button>
        </div>
      </form>
    </dialog>
  );
}