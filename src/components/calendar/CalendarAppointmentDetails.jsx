import { getBusyTimeRange } from '../../utils/adminDashboard';
import { getScheduleBlockTimeRange } from '../../utils/scheduleBlockForm';
import { formatTaipeiDateTimeInput } from '../../utils/taipeiDate';
import CalendarStatusBadge from './CalendarStatusBadge';
import { getAppointmentLineName } from './getAppointmentLineName';

function CalendarDetailsPanel({ children, onClose }) {
  return (
    <div className="fixed inset-0 bg-black/40 z-[60] flex items-end justify-center animate-fade-in lg:static lg:bg-transparent lg:z-auto lg:flex-initial lg:w-80 lg:shrink-0">
      <div className="absolute inset-0 lg:hidden" onClick={onClose} />
      <div className="relative w-full max-h-[85vh] overflow-y-auto bg-white rounded-t-3xl p-6 pb-10 lg:pb-6 shadow-2xl transition-all duration-300 lg:w-full lg:max-h-none lg:rounded-3xl lg:border lg:border-gray-100 lg:shadow-sm lg:sticky lg:top-24">
        <div className="w-12 h-1 bg-gray-200 rounded-full mx-auto mb-4 lg:hidden" />
        {children}
      </div>
    </div>
  );
}

export default function CalendarAppointmentDetails({ selectedAppointment, onClose, onEdit, onDelete }) {
  if (selectedAppointment.kind === 'block') {
    const block = selectedAppointment;
    const [date] = formatTaipeiDateTimeInput(block.start_time).split('T');
    return (
      <CalendarDetailsPanel onClose={onClose}>
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-indigo-100 pb-4">
          <div className="min-w-0">
            <p className="text-xs font-bold text-indigo-700">個人行程</p>
            <h3 className="mt-1 break-words text-xl font-black text-indigo-950">{block.title}</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="關閉詳情" className="rounded-full bg-gray-50 p-2 font-bold text-gray-500">✕</button>
        </div>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs text-gray-500">服務人員</dt>
            <dd className="font-bold text-gray-700">{block.provider_name}</dd>
          </div>
          <div>
            <dt className="text-xs text-gray-500">行程時段</dt>
            <dd className="font-mono font-bold text-gray-700">{date} {getScheduleBlockTimeRange(block)}</dd>
          </div>
          <div>
            <dt className="text-xs text-gray-500">備註</dt>
            <dd className="mt-1 whitespace-pre-wrap break-words rounded-xl bg-indigo-50 p-3 text-gray-700">{block.memo || '無備註'}</dd>
          </div>
        </dl>
        {block.can_edit === true && (onEdit || onDelete) && (
          <div className="mt-6 flex gap-2 border-t border-indigo-100 pt-4">
            {onEdit && <button type="button" onClick={onEdit} className="flex-1 rounded-xl bg-indigo-700 py-2.5 text-sm font-bold text-white hover:bg-indigo-800">編輯</button>}
            {onDelete && <button type="button" onClick={onDelete} className="flex-1 rounded-xl border border-red-200 py-2.5 text-sm font-bold text-red-700 hover:bg-red-50">刪除</button>}
          </div>
        )}
      </CalendarDetailsPanel>
    );
  }

  if (selectedAppointment.kind === 'busy') {
    const [date] = formatTaipeiDateTimeInput(selectedAppointment.start_time).split('T');
    return (
      <CalendarDetailsPanel onClose={onClose}>
        <div className="flex items-start justify-between border-b border-gray-50 pb-4 mb-4">
          <h3 className="text-xl font-black text-gray-800">預約占用</h3>
          <button type="button" onClick={onClose} aria-label="關閉詳情" className="p-2 -mr-2 text-gray-400 hover:text-gray-600 bg-gray-50 rounded-full font-bold">✕</button>
        </div>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs text-gray-500">服務人員</dt>
            <dd className="font-bold text-gray-700">{selectedAppointment.provider_name}</dd>
          </div>
          <div>
            <dt className="text-xs text-gray-500">占用時段</dt>
            <dd className="font-mono font-bold text-gray-700">{date} {getBusyTimeRange(selectedAppointment)}</dd>
          </div>
        </dl>
      </CalendarDetailsPanel>
    );
  }

  const selectedLineName = getAppointmentLineName(selectedAppointment);
  const totalDuration = selectedAppointment
    ? (selectedAppointment.services?.reduce((sum, s) => sum + (s.duration_minutes || 0), 0) || 0) +
    (selectedAppointment.addons?.reduce((sum, a) => sum + (a.duration_minutes || 0), 0) || 0)
    : 0;

  const systemTotal = selectedAppointment
    ? (selectedAppointment.services?.reduce((sum, s) => sum + Number(s.price || 0), 0) || 0) +
    (selectedAppointment.addons?.reduce((sum, a) => sum + Number(a.price || 0), 0) || 0)
    : 0;

  return (
    <CalendarDetailsPanel onClose={onClose}>
        <div className="flex justify-between items-start border-b border-gray-50 pb-4 mb-4">
          <div>
            <span className="text-[10px] bg-gray-100 text-gray-500 font-bold px-2 py-0.5 rounded-md">單號 #{selectedAppointment.id}</span>
            <h3 className="text-xl font-black text-gray-800 mt-2">{selectedAppointment.customer?.name || selectedAppointment.customer_name}</h3>
            {selectedLineName && (
              <p className="text-xs text-emerald-600 font-bold flex items-center gap-1 mt-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                LINE 暱稱：{selectedLineName}
              </p>
            )}
          </div>
          <button onClick={onClose} className="p-2 -mr-2 text-gray-400 hover:text-gray-600 bg-gray-50 rounded-full lg:hidden font-bold">✕</button>
        </div>

        <div className="space-y-4 text-sm">
          <div className="flex justify-between items-center bg-gray-50 p-2.5 px-3 rounded-xl border border-gray-100/50">
            <span className="text-xs text-gray-400 font-bold">預約狀態</span>
            <CalendarStatusBadge status={selectedAppointment.status} />
          </div>

          <div>
            <label className="text-xs text-gray-400 block font-medium">聯絡電話</label>
            <p className="font-bold text-gray-700 mt-0.5 font-mono">{selectedAppointment.customer?.phone || selectedAppointment.customer_phone || '無資料'}</p>
          </div>

          <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100/50 space-y-2">
            <label className="text-xs text-gray-400 block font-medium">服務明細與加購</label>
            <p className="font-black text-gray-800 text-base mb-2">
              {selectedAppointment.services && selectedAppointment.services.length > 0
                ? selectedAppointment.services.map(s => s.name).join(' ＋ ')
                : (selectedAppointment.service?.name || selectedAppointment.service_name || '未指定主服務')}
            </p>

            {selectedAppointment.addons && selectedAppointment.addons.length > 0 && (
              <div className="text-xs text-amber-800 font-bold bg-amber-50/60 p-2.5 rounded-xl space-y-1 border border-amber-100/50">
                {selectedAppointment.addons.map(a => (
                  <p key={a.id} className="flex justify-between items-center">
                    <span>＋ {a.name}</span>
                    <span className="text-amber-700 font-semibold">NT$ {a.price}</span>
                  </p>
                ))}
              </div>
            )}

            <div className="flex justify-between items-center text-xs text-gray-500 pt-2 border-t border-gray-200/50">
              <span>⏱ 總計施作時長</span>
              <span className="font-bold text-gray-700 font-mono">{totalDuration} 分鐘</span>
            </div>

            <div className="flex justify-between items-center text-xs text-gray-500 pt-2 border-t border-gray-100">
              <span>💰 實收 / 預估收費</span>
              <span className="font-black text-amber-900 text-sm font-mono">
                {selectedAppointment.final_price !== null && selectedAppointment.final_price !== undefined
                  ? `實收 NT$ ${selectedAppointment.final_price}`
                  : `預估 NT$ ${systemTotal}`}
              </span>
            </div>
          </div>

          <div>
            <label className="text-xs text-gray-400 block font-medium">擔當美甲師</label>
            <p className="font-bold text-gray-700 mt-0.5">{selectedAppointment.provider_name || '未指定'}</p>
          </div>

          <div>
            <label className="text-xs text-gray-400 block font-medium">客戶留言與備註</label>
            <p className="text-xs text-gray-500 whitespace-pre-wrap bg-gray-50 p-3 rounded-xl mt-1 leading-relaxed border border-gray-100/30">
              {selectedAppointment.memo || '無備註描述'}
            </p>
          </div>
        </div>

        {onEdit && <div className="mt-6 pt-4 border-t border-gray-50">
          <button
            type="button"
            onClick={onEdit}
            className="w-full py-3.5 bg-gray-900 text-white font-bold text-xs rounded-xl shadow-md hover:bg-black transition-all active:scale-95 text-center"
          >
            編輯紀錄
          </button>
        </div>}
    </CalendarDetailsPanel>
  );
}
