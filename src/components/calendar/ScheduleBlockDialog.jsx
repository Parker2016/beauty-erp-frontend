import { useEffect, useId, useRef } from 'react';
import { getCalendarProviderLabel } from '../../utils/adminDashboard';
import { getScheduleBlockTimeRange } from '../../utils/scheduleBlockForm';
import { formatTaipeiDateTimeInput } from '../../utils/taipeiDate';

const fieldClass = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-normal text-gray-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600';

const FieldError = ({ id, message }) => message && (
  <p id={id} role="alert" className="mt-1 text-xs font-normal text-red-700">{message}</p>
);

export default function ScheduleBlockDialog({ dialog, staffProviderId, providers, onClose, onChange, onSubmit }) {
  const { mode, block, form, fieldErrors = {}, pending, error } = dialog;
  const dialogRef = useRef(null);
  const id = useId();
  const deleting = mode === 'delete';
  const heading = deleting ? '刪除個人行程' : mode === 'edit' ? '編輯個人行程' : '新增行程';
  const staffName = providers.find(provider => provider.id === staffProviderId)?.name ?? block?.provider_name ?? '本人';
  const options = block && !providers.some(provider => provider.id === block.provider_id)
    ? [...providers, { id: block.provider_id, name: block.provider_name }]
    : providers;
  const endsAtMidnight = form?.end_time === '24:00';

  useEffect(() => {
    const element = dialogRef.current;
    element.showModal();
    return () => element.close();
  }, []);

  const fieldProps = field => ({
    id: `${id}-${field}`,
    name: field,
    value: form[field],
    className: fieldClass,
    'aria-invalid': Boolean(fieldErrors[field]),
    'aria-describedby': fieldErrors[field] ? `${id}-${field}-error` : undefined,
    onChange: event => onChange(field, event.target.value),
  });
  const fieldError = field => <FieldError id={`${id}-${field}-error`} message={fieldErrors[field]} />;

  return (
    <dialog
      ref={dialogRef}
      onCancel={event => { event.preventDefault(); if (!pending) onClose(); }}
      aria-labelledby={`${id}-heading`}
      className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 shadow-xl backdrop:bg-black/50 sm:p-6"
    >
      <h2 id={`${id}-heading`} className="text-lg font-black text-gray-900">{heading}</h2>
      <form
        noValidate
        aria-busy={Boolean(pending)}
        onSubmit={event => { event.preventDefault(); onSubmit(); }}
        className="mt-4 space-y-4"
      >
        {deleting ? (
          <div className="space-y-1 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-gray-700">
            <p>確定刪除「<strong className="break-words">{block.title}</strong>」？</p>
            <p>{block.provider_name} · {formatTaipeiDateTimeInput(block.start_time).split('T')[0]} {getScheduleBlockTimeRange(block)}</p>
          </div>
        ) : (
          <fieldset disabled={pending} className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label htmlFor={`${id}-provider_id`} className="mb-1 block text-sm font-bold text-gray-700">服務人員</label>
              {staffProviderId ? (
                <input id={`${id}-provider_id`} value={staffName} readOnly className={`${fieldClass} bg-gray-50`} />
              ) : (
                <select {...fieldProps('provider_id')} required>
                  <option value="">請選擇服務人員</option>
                  {options.map(provider => <option key={provider.id} value={provider.id}>{getCalendarProviderLabel(provider)}</option>)}
                </select>
              )}
              {fieldError('provider_id')}
            </div>
            <div className="col-span-2">
              <label htmlFor={`${id}-date`} className="mb-1 block text-sm font-bold text-gray-700">日期</label>
              <input {...fieldProps('date')} type="date" required />
              {fieldError('date')}
            </div>
            <div className="min-w-0">
              <label htmlFor={`${id}-start_time`} className="mb-1 block text-sm font-bold text-gray-700">開始時間</label>
              <input {...fieldProps('start_time')} type="time" step={60} required />
              {fieldError('start_time')}
            </div>
            <div className="min-w-0">
              <label htmlFor={`${id}-end_time`} className="mb-1 block text-sm font-bold text-gray-700">結束時間</label>
              <input
                {...fieldProps('end_time')}
                type="time"
                step={60}
                value={endsAtMidnight ? '' : form.end_time}
                disabled={endsAtMidnight}
                required={!endsAtMidnight}
              />
              <label className="mt-2 flex items-center gap-1.5 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={endsAtMidnight}
                  onChange={event => onChange('end_time', event.target.checked ? '24:00' : '')}
                  className="accent-indigo-700"
                />
                24:00（當日結束）
              </label>
              {fieldError('end_time')}
            </div>
            <div className="col-span-2">
              <label htmlFor={`${id}-title`} className="mb-1 block text-sm font-bold text-gray-700">事由</label>
              <input {...fieldProps('title')} type="text" required />
              {fieldError('title')}
            </div>
            <div className="col-span-2">
              <label htmlFor={`${id}-memo`} className="mb-1 block text-sm font-bold text-gray-700">備註（選填）</label>
              <textarea {...fieldProps('memo')} rows={3} />
              {fieldError('memo')}
            </div>
          </fieldset>
        )}
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={pending} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-bold text-gray-700 disabled:opacity-60">取消</button>
          <button
            type="submit"
            disabled={pending}
            className={`rounded-xl px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60 ${deleting ? 'bg-red-700 hover:bg-red-800' : 'bg-indigo-700 hover:bg-indigo-800'}`}
          >
            {deleting ? (pending ? '刪除中…' : '確認刪除') : (pending ? '儲存中…' : '儲存')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
