/**
 * Вложения заявки и комментария: выбор файлов, перетаскивание и вставка из
 * буфера. Файлы показываются миниатюрами (картинки) или именем с размером.
 * Лимитов по числу, размеру и типу файлов нет.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import type { ServiceDeskUploadFile } from '../../types';
import './AttachmentsField.css';

interface AttachmentsFieldProps {
  files: ServiceDeskUploadFile[];
  onChange: (files: ServiceDeskUploadFile[]) => void;
  /** Поле отключается на время отправки. */
  disabled?: boolean;
  /** Подпись над областью выбора. */
  label?: string;
}

/** Файл в base64: FileReader отдаёт data URL, префикс отделяется. */
function readFile(file: File): Promise<ServiceDeskUploadFile> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const base64 = result.includes(',') ? result.slice(result.indexOf(',') + 1) : result;
      resolve({
        fileName: file.name || 'файл',
        mimeType: file.type || 'application/octet-stream',
        dataBase64: base64,
      });
    };
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.readAsDataURL(file);
  });
}

/** Размер файла в читаемом виде. */
export function formatFileSize(size: number): string {
  if (size < 1024) return `${size} Б`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} КБ`;
  return `${(size / (1024 * 1024)).toFixed(1)} МБ`;
}

export function AttachmentsField({
  files,
  onChange,
  disabled = false,
  label = 'Вложения',
}: AttachmentsFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  /** Файлы, добавленные в этом окне: для миниатюр по data URL. */
  const [previews, setPreviews] = useState<Record<string, string>>({});

  /** Добавление файлов: одинаковые по имени и размеру не дублируются. */
  const addFiles = useCallback(
    async (list: File[]) => {
      const prepared = await Promise.all(list.map((file) => readFile(file)));
      const nextPreviews: Record<string, string> = {};
      for (const [index, file] of list.entries()) {
        if (file.type.startsWith('image/')) {
          nextPreviews[prepared[index].fileName] = URL.createObjectURL(file);
        }
      }
      setPreviews((previous) => ({ ...previous, ...nextPreviews }));
      onChange([...files, ...prepared]);
    },
    [files, onChange],
  );

  // Вставка из буфера: снимок экрана или файл из проводника.
  useEffect(() => {
    if (disabled) return;
    const onPaste = (event: ClipboardEvent) => {
      const items = Array.from(event.clipboardData?.items ?? []);
      const pasted = items
        .filter((item) => item.kind === 'file')
        .map((item) => item.getAsFile())
        .filter((file): file is File => file !== null);
      if (pasted.length === 0) return;
      event.preventDefault();
      void addFiles(pasted);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [addFiles, disabled]);

  const remove = (index: number) => {
    const removed = files[index];
    const preview = previews[removed.fileName];
    if (preview) URL.revokeObjectURL(preview);
    onChange(files.filter((_, position) => position !== index));
  };

  return (
    <div className="sd-attachments">
      <span className="client-field__label">{label}</span>

      <div
        className={`sd-attachments__drop${dragging ? ' sd-attachments__drop--active' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (disabled) return;
          void addFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <button
          type="button"
          className="client-button client-button--secondary sd-attachments__button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled}
        >
          Выбрать файлы
        </button>
        <span className="sd-attachments__hint">
          Перетащите файлы сюда или вставьте снимок экрана (Ctrl+V)
        </span>
        <input
          ref={inputRef}
          className="sd-attachments__input"
          type="file"
          multiple
          aria-label="Выбрать файлы"
          onChange={(event) => {
            const list = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (list.length > 0) void addFiles(list);
          }}
          disabled={disabled}
        />
      </div>

      {files.length > 0 ? (
        <ul className="sd-attachments__list">
          {files.map((file, index) => (
            <li className="sd-attachments__item" key={`${file.fileName}-${index}`}>
              {previews[file.fileName] ? (
                <img
                  className="sd-attachments__thumb"
                  src={previews[file.fileName]}
                  alt={file.fileName}
                />
              ) : (
                <span className="sd-attachments__icon" aria-hidden="true">
                  📎
                </span>
              )}
              <span className="sd-attachments__name">{file.fileName}</span>
              <button
                type="button"
                className="sd-attachments__remove"
                aria-label={`Убрать файл: ${file.fileName}`}
                onClick={() => remove(index)}
                disabled={disabled}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
