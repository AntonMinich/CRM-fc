/**
 * Раздел «Справочники»: слева список справочников, справа значения выбранного
 * с добавлением, переименованием и удалением.
 *
 * Интерфейс универсальный: список справочников приходит с сервера, поэтому новый
 * справочник добавляется данными, без нового кода интерфейса.
 */

import { useCallback, useEffect, useState } from 'react';

import {
  DictionaryApiError,
  createDictionaryValue,
  deleteDictionaryValue,
  fetchDictionaries,
  fetchDictionaryValues,
  renameDictionaryValue,
  type Dictionary,
  type DictionaryValue,
} from '../../api/dictionariesApi';
import { CommitteeMembersPanel } from '../../../committees/components/CommitteeMembersPanel/CommitteeMembersPanel';
import { VehicleMarksPanel } from '../VehicleMarksPanel/VehicleMarksPanel';
import './DictionariesPanel.css';

type Status = 'loading' | 'ready' | 'error';

/**
 * «Комитет» — справочник участников голосования: значения приходят не из базы,
 * а из модуля «Комитет», поэтому запись добавляется к списку на клиенте и
 * показывается последней, после «Каналов» и «Причин проигрыша».
 */
const COMMITTEE_CODE = 'committee';
const COMMITTEE_DICTIONARY: Dictionary = {
  id: 'committee',
  code: COMMITTEE_CODE,
  title: 'Комитет',
};

/**
 * «Марки и модели» — справочник предмета лизинга: у него своя структура
 * (марка → модели) и свой редактор, поэтому он показывается отдельным блоком
 * перед «Комитетом».
 */
const VEHICLE_MARKS_CODE = 'vehicle_marks';
const VEHICLE_MARKS_DICTIONARY: Dictionary = {
  id: 'vehicle-marks',
  code: VEHICLE_MARKS_CODE,
  title: 'Марки и модели',
};

/**
 * «Причины проигрыша» — справочник потерь сделок: его список значений, как и
 * «Марки и модели», показывается в ограниченной по высоте рамке с прокруткой.
 */
const LOSS_REASONS_CODE = 'loss_reasons';

export function DictionariesPanel() {
  const [dictionaries, setDictionaries] = useState<Dictionary[]>([]);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [values, setValues] = useState<DictionaryValue[]>([]);
  const [listStatus, setListStatus] = useState<Status>('loading');
  const [valuesStatus, setValuesStatus] = useState<Status>('loading');
  const [newValue, setNewValue] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Список справочников; первый выбирается автоматически.
  useEffect(() => {
    const controller = new AbortController();
    setListStatus('loading');
    void fetchDictionaries(controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return;
        // «Марки и модели» и «Комитет» идут последними: у них свои редакторы.
        const items = [...list, VEHICLE_MARKS_DICTIONARY, COMMITTEE_DICTIONARY];
        setDictionaries(items);
        setSelectedCode((previous) => previous ?? items[0]?.code ?? null);
        setListStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setListStatus('error');
      });
    return () => controller.abort();
  }, []);

  const reloadValues = useCallback(async (code: string, signal?: AbortSignal) => {
    setValuesStatus('loading');
    try {
      const list = await fetchDictionaryValues(code, {}, signal);
      if (signal?.aborted) return;
      setValues(list);
      setValuesStatus('ready');
    } catch {
      if (signal?.aborted) return;
      setValues([]);
      setValuesStatus('error');
    }
  }, []);

  // Значения выбранного справочника: у «Комитета» свой редактор участников,
  // поэтому значения у него не запрашиваются.
  useEffect(() => {
    if (!selectedCode) return;
    setEditingId(null);
    setError(null);
    if (selectedCode === COMMITTEE_CODE || selectedCode === VEHICLE_MARKS_CODE) {
      setValues([]);
      setValuesStatus('ready');
      return;
    }
    const controller = new AbortController();
    void reloadValues(selectedCode, controller.signal);
    return () => controller.abort();
  }, [selectedCode, reloadValues]);

  /** Общая обёртка: выполнить действие и перечитать значения. */
  const run = async (action: () => Promise<unknown>) => {
    if (!selectedCode) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      await reloadValues(selectedCode);
    } catch (caught) {
      setError(
        caught instanceof DictionaryApiError && caught.fieldErrors?.value
          ? caught.fieldErrors.value
          : 'Не удалось сохранить изменения. Попробуйте ещё раз',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = () => {
    const value = newValue.trim();
    if (value === '') return;
    void run(async () => {
      await createDictionaryValue(selectedCode ?? '', value);
      setNewValue('');
    });
  };

  const handleRename = (id: string) => {
    const value = editingValue.trim();
    if (value === '') return;
    void run(async () => {
      await renameDictionaryValue(selectedCode ?? '', id, value);
      setEditingId(null);
    });
  };

  const handleDelete = (id: string) => {
    void run(() => deleteDictionaryValue(selectedCode ?? '', id));
  };

  const selected = dictionaries.find((item) => item.code === selectedCode) ?? null;
  /** Выбран «Комитет»: справа показывается редактор участников, а не значения. */
  const isCommittee = selectedCode === COMMITTEE_CODE;
  /** Выбраны «Марки и модели»: справа показывается редактор марок и моделей. */
  const isVehicleMarks = selectedCode === VEHICLE_MARKS_CODE;
  /** Выбраны «Причины проигрыша»: список значений прокручивается в рамке блока. */
  const isLossReasons = selectedCode === LOSS_REASONS_CODE;

  return (
    <div className="dictionaries">
      <aside className="dictionaries__list">
        <h2 className="dictionaries__heading">Справочники</h2>
        {listStatus === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
        {listStatus === 'error' ? (
          <p className="dictionaries__state">Не удалось загрузить справочники</p>
        ) : null}
        <ul className="dictionaries__items">
          {dictionaries.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={`dictionaries__item${
                  item.code === selectedCode ? ' dictionaries__item--active' : ''
                }`}
                aria-current={item.code === selectedCode ? 'true' : undefined}
                onClick={() => setSelectedCode(item.code)}
              >
                {item.title}
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section
        className={`dictionaries__values${
          isLossReasons || isVehicleMarks ? ' dictionaries__values--scroll' : ''
        }`}
        aria-label={
          isCommittee
            ? 'Участники комитета'
            : isVehicleMarks
              ? 'Марки и модели'
              : selected
                ? `Значения: ${selected.title}`
                : 'Значения справочника'
        }
      >
        {selected ? <h2 className="dictionaries__heading">{selected.title}</h2> : null}

        {isCommittee ? (
          <CommitteeMembersPanel />
        ) : isVehicleMarks ? (
          <VehicleMarksPanel />
        ) : (
          <>
            <div className="dictionaries__add">
          <input
            className="dictionaries__input"
            value={newValue}
            onChange={(event) => setNewValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                handleAdd();
              }
            }}
            placeholder="Новое значение"
            aria-label="Новое значение справочника"
            maxLength={100}
            disabled={busy || selectedCode === null}
          />
          <button
            type="button"
            className="dictionaries__button dictionaries__button--ghost"
            onClick={handleAdd}
            disabled={busy || newValue.trim() === ''}
          >
            Добавить
          </button>
        </div>

        {error ? (
          <p className="dictionaries__error" role="alert">
            {error}
          </p>
        ) : null}

        {valuesStatus === 'loading' ? <p className="dictionaries__state">Загрузка…</p> : null}
        {valuesStatus === 'error' ? (
          <p className="dictionaries__state">Не удалось загрузить значения</p>
        ) : null}
        {valuesStatus === 'ready' && values.length === 0 ? (
          <p className="dictionaries__state">Значений пока нет</p>
        ) : null}

        <ul className="dictionaries__values-list">
          {values.map((item) => (
            <li key={item.id} className="dictionaries__value">
              {editingId === item.id ? (
                <>
                  <input
                    className="dictionaries__input"
                    value={editingValue}
                    onChange={(event) => setEditingValue(event.target.value)}
                    aria-label="Новое название значения"
                    maxLength={100}
                    disabled={busy}
                  />
                  <button
                    type="button"
                    className="dictionaries__button"
                    onClick={() => handleRename(item.id)}
                    disabled={busy}
                  >
                    Сохранить
                  </button>
                  <button
                    type="button"
                    className="dictionaries__button dictionaries__button--ghost"
                    onClick={() => setEditingId(null)}
                    disabled={busy}
                  >
                    Отмена
                  </button>
                </>
              ) : (
                <>
                  <span className="dictionaries__value-text">{item.value}</span>
                  <button
                    type="button"
                    className="dictionaries__button dictionaries__button--ghost"
                    onClick={() => {
                      setEditingId(item.id);
                      setEditingValue(item.value);
                    }}
                    disabled={busy}
                  >
                    Переименовать
                  </button>
                  <button
                    type="button"
                    className="dictionaries__button dictionaries__button--ghost"
                    onClick={() => handleDelete(item.id)}
                    disabled={busy}
                  >
                    Удалить
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
          </>
        )}
      </section>
    </div>
  );
}
