import { CreateButton } from '../CreateButton/CreateButton';
import { CrmTypeSelect } from '../CrmTypeSelect/CrmTypeSelect';
import type { DealsCrmType } from '../../config/crmType';
import './CRMToolbar.css';

interface CRMToolbarProps {
  onCreate: () => void;
  /** Тип CRM: от него зависит число столбцов канбана. */
  crmType: DealsCrmType;
  onCrmTypeChange: (value: DealsCrmType) => void;
}

/**
 * Панель действий CRM: кнопка «Создать» и выбор CRM сразу справа от неё.
 */
export function CRMToolbar({ onCreate, crmType, onCrmTypeChange }: CRMToolbarProps) {
  return (
    <div className="crm-toolbar">
      <CreateButton onClick={onCreate} />
      <CrmTypeSelect value={crmType} onChange={onCrmTypeChange} />
    </div>
  );
}
