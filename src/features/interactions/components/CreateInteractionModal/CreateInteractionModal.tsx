/**
 * Создание взаимодействия из раздела «Мои задачи»: контрагент выбирается из
 * существующих клиентов и поставщиков, дальше открывается общее окно плана.
 */

import { useEffect, useState } from 'react';

import { fetchClients, fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { ResponsibleUser } from '../../../clients/types';
import { fetchSupplierContacts, fetchSuppliers } from '../../../suppliers/api/suppliersApi';
import type { SupplierContact } from '../../../suppliers/types';
import type { InteractionOwner } from '../../types';
import { FieldErrorTip } from '../../../../components/FieldErrorTip/FieldErrorTip';
import { InteractionModal } from '../InteractionModal/InteractionModal';

interface CreateInteractionModalProps {
  onClose: () => void;
  onCreated: () => void;
}

interface CounterpartyOption {
  id: string;
  name: string;
}

/** Сколько контрагентов загружать в список выбора. */
const LIST_LIMIT = 200;

export function CreateInteractionModal({ onClose, onCreated }: CreateInteractionModalProps) {
  const [ownerType, setOwnerType] = useState<InteractionOwner>('client');
  const [options, setOptions] = useState<CounterpartyOption[]>([]);
  const [ownerId, setOwnerId] = useState('');
  const [users, setUsers] = useState<ResponsibleUser[]>([]);
  const [contacts, setContacts] = useState<SupplierContact[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Ответственные нужны окну плана; текущий пользователь — первый в списке.
  useEffect(() => {
    const controller = new AbortController();
    void fetchResponsibleUsers(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setUsers(list);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUsers([]);
      });
    return () => controller.abort();
  }, []);

  // Список контрагентов выбранного типа.
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setOptions([]);
    setOwnerId('');
    setContacts([]);
    void (async () => {
      try {
        if (ownerType === 'client') {
          const page = await fetchClients({ page: 1, pageSize: LIST_LIMIT }, controller.signal);
          if (controller.signal.aborted) return;
          setOptions(
            page.items.map((client) => ({
              id: client.id,
              name: [client.lastName, client.firstName, client.middleName]
                .filter(Boolean)
                .join(' '),
            })),
          );
        } else {
          const page = await fetchSuppliers({ page: 1, pageSize: LIST_LIMIT }, controller.signal);
          if (controller.signal.aborted) return;
          setOptions(page.items.map((supplier) => ({ id: supplier.id, name: supplier.name })));
        }
      } catch {
        if (!controller.signal.aborted) setOptions([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [ownerType]);

  // Контакты поставщика: нужны полю «Контактное лицо» в окне плана.
  useEffect(() => {
    if (ownerType !== 'supplier' || ownerId === '') {
      setContacts([]);
      return;
    }
    const controller = new AbortController();
    void fetchSupplierContacts(ownerId, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) setContacts(page.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setContacts([]);
      });
    return () => controller.abort();
  }, [ownerType, ownerId]);

  const currentUserId = users[0]?.id ?? '';

  const counterpartyField = (
    <div
      className="interaction-counterparty"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
        gap: '12px var(--field-padding-x)',
        paddingBottom: '10px',
        borderBottom: '1px solid var(--border)',
      }}
    >
      <label className="client-field interaction-field--span-4" htmlFor="tasks-owner-type">
        <span className="client-field__label">
          Контрагент <span className="client-field__required">*</span>
        </span>
        <select
          id="tasks-owner-type"
          className="client-field__input"
          value={ownerType}
          onChange={(event) => {
            setOwnerType(event.target.value as InteractionOwner);
            setError(null);
          }}
        >
          <option value="client">Клиент</option>
          <option value="supplier">Поставщик</option>
        </select>
      </label>

      <label className="client-field interaction-field--span-8" htmlFor="tasks-owner">
        <span className="client-field__label">
          Кто <span className="client-field__required">*</span>
        </span>
        <span
          className={`field-error-tip__control field-error-tip__control--select${
            error ? ' field-error-tip__control--invalid' : ''
          }`}
        >
          <select
            id="tasks-owner"
            className="client-field__input"
            value={ownerId}
            onChange={(event) => {
              setOwnerId(event.target.value);
              setError(null);
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'tasks-owner-error' : undefined}
            disabled={loading}
          >
            <option value="">{loading ? 'Загрузка…' : 'Не выбрано'}</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
          <FieldErrorTip id="tasks-owner-error" message={error} />
        </span>
      </label>
    </div>
  );

  return (
    <InteractionModal
      key="tasks-create-interaction"
      owner={ownerType}
      ownerId={ownerId}
      mode="plan"
      interaction={null}
      users={users}
      contacts={ownerType === 'supplier' ? contacts : null}
      currentUserId={currentUserId}
      counterpartyField={counterpartyField}
      beforeSubmit={() => {
        if (ownerId === '') {
          setError('Выберите контрагента');
          window.setTimeout(() => document.getElementById('tasks-owner')?.focus(), 0);
          return false;
        }
        return true;
      }}
      onModeChange={() => undefined}
      onClose={onClose}
      onSaved={onCreated}
      onRefresh={() => undefined}
    />
  );
}