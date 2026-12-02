/**
 * Создание взаимодействия из раздела «Мои задачи»: контрагент выбирается из
 * существующих клиентов и поставщиков, дальше открывается общее окно плана.
 */

import { useEffect, useState } from 'react';

import { useAuth } from '../../../auth/AuthContext';
import { fetchResponsibleUsers } from '../../../clients/api/clientsApi';
import type { ResponsibleUser } from '../../../clients/types';
import { fetchSupplierContacts } from '../../../suppliers/api/suppliersApi';
import type { SupplierContact } from '../../../suppliers/types';
import type { InteractionOwner } from '../../types';
import {
  InteractionCounterpartyField,
  type InteractionCounterparty,
} from '../InteractionCounterpartyField/InteractionCounterpartyField';
import { InteractionModal } from '../InteractionModal/InteractionModal';

interface CreateInteractionModalProps {
  onClose: () => void;
  onCreated: () => void;
}

export function CreateInteractionModal({ onClose, onCreated }: CreateInteractionModalProps) {
  const { user } = useAuth();
  const [ownerType, setOwnerType] = useState<InteractionOwner>('client');
  const [counterparty, setCounterparty] = useState<InteractionCounterparty | null>(null);
  const [users, setUsers] = useState<ResponsibleUser[]>([]);
  const [contacts, setContacts] = useState<SupplierContact[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Список ответственных нужен выпадающему списку в окне плана.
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

  // Контакты поставщика: нужны полю «Контактное лицо» в окне плана.
  useEffect(() => {
    if (counterparty?.type !== 'supplier' || counterparty.id === '') {
      setContacts([]);
      return;
    }
    const controller = new AbortController();
    void fetchSupplierContacts(counterparty.id, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) setContacts(page.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setContacts([]);
      });
    return () => controller.abort();
  }, [counterparty]);

  /** Ответственный по умолчанию — пользователь, создающий взаимодействие. */
  const currentUserId = user?.id ?? '';

  const counterpartyField = (
    <InteractionCounterpartyField
      type={ownerType}
      value={counterparty}
      error={error}
      onTypeChange={setOwnerType}
      onChange={setCounterparty}
      onErrorClear={() => setError(null)}
    />
  );

  return (
    <InteractionModal
      key="tasks-create-interaction"
      owner={ownerType}
      ownerId={counterparty?.id ?? ''}
      mode="plan"
      interaction={null}
      users={users}
      contacts={counterparty?.type === 'supplier' ? contacts : null}
      currentUserId={currentUserId}
      counterpartyField={counterpartyField}
      beforeSubmit={() => {
        if (!counterparty || counterparty.id === '') {
          setError('Выберите контрагента');
          window.setTimeout(
            () => document.getElementById('interaction-counterparty-search')?.focus(),
            0,
          );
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