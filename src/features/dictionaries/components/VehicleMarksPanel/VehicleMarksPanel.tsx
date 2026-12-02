/**
 * Блок «Марки и модели» страницы «Справочник»: список марок с их моделями,
 * добавление, переименование и удаление. Удаление марки или модели допустимо,
 * только пока она не использована ни в одной сделке.
 *
 * Оформление общее со справочником: те же классы полей, кнопок и состояний.
 */

import { useCallback, useEffect, useState } from 'react';

import { ChevronIcon } from '../../../../components/icons/ChevronIcon';
import { DictionaryApiError } from '../../api/dictionariesApi';
import {
  createVehicleMark,
  createVehicleModel,
  deleteVehicleMark,
  deleteVehicleModel,
  fetchVehicleMarks,
  fetchVehicleModels,
  renameVehicleMark,
  renameVehicleModel,
  type VehicleMark,
  type VehicleModel,
} from '../../api/vehicleMarksApi';
import './VehicleMarksPanel.css';

type Status = 'loading' | 'ready' | 'error';

export function VehicleMarksPanel() {
  const [marks, setMarks] = useState<VehicleMark[]>([]);
  /** Модели по марке: ключ — идентификатор марки. */
  const [models, setModels] = useState<Record<string, VehicleModel[]>>({});
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newMark, setNewMark] = useState('');
  const [editingMarkId, setEditingMarkId] = useState<string | null>(null);
  const [editingMarkValue, setEditingMarkValue] = useState('');
  const [newModel, setNewModel] = useState<Record<string, string>>({});
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [editingModelValue, setEditingModelValue] = useState('');
  /** Свёрнутые марки: по умолчанию все развёрнуты, состояние не сохраняется. */
  const [collapsedMarks, setCollapsedMarks] = useState<Record<string, boolean>>({});

  /** Марки и модели: у каждой марки свой список моделей. */
  const load = useCallback(async (signal?: AbortSignal) => {
    setStatus('loading');
    try {
      const list = await fetchVehicleMarks('', signal);
      if (signal?.aborted) return;
      const entries = await Promise.all(
        list.map(
          async (mark) => [mark.id, await fetchVehicleModels(mark.id, '', signal)] as const,
        ),
      );
      if (signal?.aborted) return;
      setMarks(list);
      setModels(Object.fromEntries(entries));
      setStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setMarks([]);
      setModels({});
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  /** Общая обёртка: выполнить действие, перечитать справочник, показать ошибку. */
  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch (caught) {
      const fieldMessage =
        caught instanceof DictionaryApiError ? (caught.fieldErrors?.name ?? null) : null;
      setError(
        fieldMessage ??
          (caught instanceof DictionaryApiError && caught.message ? caught.message : fallback),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddMark = () => {
    const name = newMark.trim();
    if (name === '') return;
    void run(async () => {
      await createVehicleMark(name);
      setNewMark('');
    }, 'Не удалось добавить марку');
  };

  const handleRenameMark = (id: string) => {
    const name = editingMarkValue.trim();
    if (name === '') return;
    void run(async () => {
      await renameVehicleMark(id, name);
      setEditingMarkId(null);
    }, 'Не удалось переименовать марку');
  };

  const handleDeleteMark = (id: string) => {
    void run(() => deleteVehicleMark(id), 'Не удалось удалить марку');
  };

  const handleAddModel = (markId: string) => {
    const name = (newModel[markId] ?? '').trim();
    if (name === '') return;
    void run(async () => {
      await createVehicleModel(markId, name);
      setNewModel((current) => ({ ...current, [markId]: '' }));
      // Марка с новой моделью разворачивается, чтобы модель была видна.
      setCollapsedMarks((current) => ({ ...current, [markId]: false }));
    }, 'Не удалось добавить модель');
  };

  const handleRenameModel = (id: string) => {
    const name = editingModelValue.trim();
    if (name === '') return;
    void run(async () => {
      await renameVehicleModel(id, name);
      setEditingModelId(null);
    }, 'Не удалось переименовать модель');
  };

  const handleDeleteModel = (id: string) => {
    void run(() => deleteVehicleModel(id), 'Не удалось удалить модель');
  };

  /** Свернуть или развернуть модели одной марки; остальные не затрагиваются. */
  const toggleMark = (id: string) => {
    setCollapsedMarks((current) => ({ ...current, [id]: !current[id] }));
  };

  return (
    <div className="vehicle-marks">
      <div className="dictionaries__add">
        <input
          className="dictionaries__input"
          value={newMark}
          onChange={(event) => setNewMark(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              handleAddMark();
            }
          }}
          placeholder="Новая марка"
          aria-label="Новая марка"
          maxLength={100}
          disabled={busy}
        />
        <button
          type="button"
          className="dictionaries__button dictionaries__button--ghost"
          onClick={handleAddMark}
          disabled={busy || newMark.trim() === ''}
        >
          Добавить марку
        </button>
      </div>

      {error ? (
        <p className="dictionaries__error" role="alert">
          {error}
        </p>
      ) : null}

      {status === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
      {status === 'error' ? (
        <p className="dictionaries__state">Не удалось загрузить справочник</p>
      ) : null}
      {status === 'ready' && marks.length === 0 ? (
        <p className="dictionaries__state">Марок пока нет</p>
      ) : null}

      <ul className="vehicle-marks__list">
        {marks.map((mark) => {
          const markModels = models[mark.id] ?? [];
          const isCollapsed = Boolean(collapsedMarks[mark.id]);
          return (
            <li
              key={mark.id}
              className={`vehicle-marks__mark${
                isCollapsed ? ' vehicle-marks__mark--collapsed' : ''
              }`}
            >
              <div className="vehicle-marks__mark-head">
                {editingMarkId === mark.id ? (
                  <>
                    <input
                      className="dictionaries__input"
                      value={editingMarkValue}
                      onChange={(event) => setEditingMarkValue(event.target.value)}
                      aria-label="Новое название марки"
                      maxLength={100}
                      disabled={busy}
                    />
                    <button
                      type="button"
                      className="dictionaries__button"
                      onClick={() => handleRenameMark(mark.id)}
                      disabled={busy}
                    >
                      Сохранить
                    </button>
                    <button
                      type="button"
                      className="dictionaries__button dictionaries__button--ghost"
                      onClick={() => setEditingMarkId(null)}
                      disabled={busy}
                    >
                      Отмена
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="vehicle-marks__mark-toggle"
                      aria-expanded={!isCollapsed}
                      title={isCollapsed ? 'Развернуть' : 'Свернуть'}
                      aria-label={
                        isCollapsed
                          ? `Развернуть марку ${mark.name}`
                          : `Свернуть марку ${mark.name}`
                      }
                      onClick={() => toggleMark(mark.id)}
                    >
                      <ChevronIcon />
                      <span className="vehicle-marks__mark-name">
                        {mark.name}
                        {isCollapsed ? ` (${markModels.length})` : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="dictionaries__button dictionaries__button--ghost"
                      onClick={() => {
                        setEditingMarkId(mark.id);
                        setEditingMarkValue(mark.name);
                      }}
                      disabled={busy}
                    >
                      Переименовать
                    </button>
                    <button
                      type="button"
                      className="dictionaries__button dictionaries__button--ghost"
                      onClick={() => handleDeleteMark(mark.id)}
                      disabled={busy}
                    >
                      Удалить
                    </button>
                  </>
                )}
              </div>

              <ul className="vehicle-marks__models">
                {markModels.map((model) => (
                  <li key={model.id} className="vehicle-marks__model">
                    {editingModelId === model.id ? (
                      <>
                        <input
                          className="dictionaries__input"
                          value={editingModelValue}
                          onChange={(event) => setEditingModelValue(event.target.value)}
                          aria-label="Новое название модели"
                          maxLength={100}
                          disabled={busy}
                        />
                        <button
                          type="button"
                          className="dictionaries__button"
                          onClick={() => handleRenameModel(model.id)}
                          disabled={busy}
                        >
                          Сохранить
                        </button>
                        <button
                          type="button"
                          className="dictionaries__button dictionaries__button--ghost"
                          onClick={() => setEditingModelId(null)}
                          disabled={busy}
                        >
                          Отмена
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="vehicle-marks__model-name">{model.name}</span>
                        <button
                          type="button"
                          className="dictionaries__button dictionaries__button--ghost"
                          onClick={() => {
                            setEditingModelId(model.id);
                            setEditingModelValue(model.name);
                          }}
                          disabled={busy}
                        >
                          Переименовать
                        </button>
                        <button
                          type="button"
                          className="dictionaries__button dictionaries__button--ghost"
                          onClick={() => handleDeleteModel(model.id)}
                          disabled={busy}
                        >
                          Удалить
                        </button>
                      </>
                    )}
                  </li>
                ))}
                {markModels.length === 0 ? (
                  <li className="vehicle-marks__model-empty">Моделей пока нет</li>
                ) : null}
              </ul>

              <div className="vehicle-marks__add-model">
                <input
                  className="dictionaries__input"
                  value={newModel[mark.id] ?? ''}
                  onChange={(event) =>
                    setNewModel((current) => ({ ...current, [mark.id]: event.target.value }))
                  }
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      handleAddModel(mark.id);
                    }
                  }}
                  placeholder="Новая модель"
                  aria-label={`Новая модель марки ${mark.name}`}
                  maxLength={100}
                  disabled={busy}
                />
                <button
                  type="button"
                  className="dictionaries__button dictionaries__button--ghost"
                  onClick={() => handleAddModel(mark.id)}
                  disabled={busy || (newModel[mark.id] ?? '').trim() === ''}
                >
                  Добавить модель
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
