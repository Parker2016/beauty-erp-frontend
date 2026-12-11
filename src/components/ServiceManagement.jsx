// src/components/ServiceManagement.jsx
import { useServiceManagement } from '../hooks/useServiceManagement';
import { getServiceMoveBounds, getServiceSections } from '../utils/serviceOrdering';
import ServiceItemModal from './ServiceItemModal';

const ServicePrice = ({ service }) => {
  if (service.price_type === 'QUOTE') return <span className="font-bold text-gray-500">現場報價</span>;
  return (
    <span className="font-black text-amber-800">
      NT$ {service.price}
      {service.price_type === 'STARTING' && <span className="text-xs font-normal text-amber-600"> 起</span>}
    </span>
  );
};

const ServiceOrderControls = ({ service, group, disabled, onMove }) => {
  const { canMoveUp, canMoveDown } = getServiceMoveBounds(group, service.id);
  const buttonClass = 'px-2.5 py-2 text-xs font-bold rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 disabled:opacity-40';
  return (
    <div className="inline-flex gap-1.5 whitespace-nowrap">
      <button type="button" aria-label={`上移 ${service.name}`} className={buttonClass}
        disabled={disabled || !canMoveUp} onClick={() => onMove(service, -1)}>
        上移
      </button>
      <button type="button" aria-label={`下移 ${service.name}`} className={buttonClass}
        disabled={disabled || !canMoveDown} onClick={() => onMove(service, 1)}>
        下移
      </button>
    </div>
  );
};

const ServiceActions = ({ service, disabled, onEdit, onDelete }) => (
  <div className="flex justify-end gap-3 whitespace-nowrap">
    <button type="button" onClick={() => onEdit(service)} disabled={disabled}
      className="py-2 text-xs font-bold text-[#8c7654] hover:text-[#746044] disabled:opacity-40">編輯</button>
    <button type="button" onClick={() => onDelete(service.id)} disabled={disabled}
      className="py-2 text-xs font-bold text-red-500 hover:text-red-600 disabled:opacity-40">下架</button>
  </div>
);

const ServiceSection = ({ section, disabled, onMove, onEdit, onDelete }) => {
  const { title, items } = section;
  const renderOrderControls = (service) => (
    <ServiceOrderControls service={service} group={items} disabled={disabled} onMove={onMove} />
  );
  const renderActions = (service) => (
    <ServiceActions service={service} disabled={disabled} onEdit={onEdit} onDelete={onDelete} />
  );

  return (
    <section aria-label={title} className="space-y-3">
      <div className="flex items-baseline justify-between gap-2 rounded-xl border border-[#e8e3d9] bg-[#f4f1eb] px-4 py-3">
        <h4 className="text-sm font-black text-gray-800">{title}</h4>
        <span className="shrink-0 text-xs font-bold tabular-nums text-[#746044]">{items.length} 項</span>
      </div>

      <div className="hidden overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-sm md:block">
        <table className="w-full text-sm text-gray-600" aria-label={title}>
          <thead className="bg-gray-50 font-bold text-gray-700">
            <tr className="border-b border-gray-100">
              <th scope="col" className="w-16 p-4 text-center">ID</th>
              <th scope="col" className="p-4">項目名稱</th>
              <th scope="col" className="whitespace-nowrap p-4">預估時間</th>
              <th scope="col" className="whitespace-nowrap p-4">定價模式</th>
              <th scope="col" className="p-4">可提供服務人員</th>
              <th scope="col" className="whitespace-nowrap p-4 text-center">分類內排序</th>
              <th scope="col" className="w-24 p-4 text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {items.map(service => (
              <tr key={service.id} className="transition-colors hover:bg-gray-50/40">
                <td className="p-4 text-center font-mono font-bold text-gray-400">#{service.id}</td>
                <td className="p-4">
                  <p className="text-base font-bold text-gray-800">{service.name}</p>
                  <p className="mt-0.5 max-w-xs truncate text-xs text-gray-500">{service.description || '無詳細描述'}</p>
                </td>
                <td className="whitespace-nowrap p-4 font-medium text-gray-700">{service.duration_minutes} 分鐘</td>
                <td className="whitespace-nowrap p-4"><ServicePrice service={service} /></td>
                <td className="p-4">
                  <div className="flex flex-wrap gap-1">
                    {service.providers?.map(provider => (
                      <span key={provider.id} className="rounded-md border border-[#e8e3d9] bg-[#f4f1eb] px-2 py-0.5 text-[10px] font-bold text-[#746044]">
                        {provider.name}
                      </span>
                    ))}
                    {!service.providers?.length && <span className="text-xs font-medium text-red-500">尚未指派人員</span>}
                  </div>
                </td>
                <td className="p-4 text-center">{renderOrderControls(service)}</td>
                <td className="p-4">{renderActions(service)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-3 md:hidden">
        {items.map(service => (
          <article key={service.id} className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="flex justify-between gap-3">
              <div>
                <span className="font-mono text-[10px] font-bold text-gray-500">#{service.id}</span>
                <h5 className="mt-0.5 text-base font-black text-gray-800">{service.name}</h5>
              </div>
              <div className="shrink-0 text-right text-sm"><ServicePrice service={service} /></div>
            </div>
            <p className="truncate text-xs leading-relaxed text-gray-500">{service.description || '無描述'}</p>
            <p className="text-xs font-medium text-gray-500">{service.duration_minutes} 分鐘</p>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-50 pt-2">
              {renderOrderControls(service)}
              {renderActions(service)}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};

const ServiceManagement = () => {
  const {
    providerOptions, loading, error, isModalOpen, setIsModalOpen,
    formData, setFormData, editingService, openCreateModal, openEditModal,
    toggleProviderCheckbox, handleSave, handleDelete, servicesByGroup, isReordering, moveService
  } = useServiceManagement();
  const actionsDisabled = loading || isReordering;
  const sections = getServiceSections(servicesByGroup);

  return (
    <div className="space-y-6 text-left">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e8e3d9]/40 bg-[#f4f1eb]/30 p-4">
        <div>
          <h3 className="text-lg font-black text-gray-800">服務品項管理</h3>
          <p className="mt-0.5 text-xs text-gray-500">調整同類別的顯示順序、定價與指派人員</p>
        </div>
        <button type="button" onClick={openCreateModal} disabled={actionsDisabled}
          className="rounded-xl bg-[#8c7654] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-[#736144] disabled:opacity-50">
          ＋ 上架新服務
        </button>
      </div>
      {isReordering && <p role="status" className="text-xs font-bold text-gray-500">正在儲存排序…</p>}
      {error && !isModalOpen && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700">{error}</p>}
      {!loading && !error && sections.length === 0 && <p className="text-sm text-gray-500">尚無服務品項。</p>}

      {sections.map(section => (
        <ServiceSection key={section.category ?? ''} section={section} disabled={actionsDisabled}
          onMove={moveService} onEdit={openEditModal} onDelete={handleDelete} />
      ))}

      <ServiceItemModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        formData={formData}
        setFormData={setFormData}
        providerOptions={providerOptions}
        editingService={editingService}
        toggleProviderCheckbox={toggleProviderCheckbox}
        onSubmit={handleSave}
        loading={loading}
        error={error}
      />
    </div>
  );
};

export default ServiceManagement;
