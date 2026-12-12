import { getBusyTimeRange } from '../../utils/adminDashboard';

export default function CalendarBusyCard({ event, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(event)}
      aria-pressed={selected}
      className={`block w-full rounded-lg border border-dashed p-1.5 text-left text-[11px] transition-colors ${
        selected ? 'border-slate-500 bg-slate-200 text-slate-900' : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
      }`}
    >
      <span className="block font-bold">預約占用</span>
      <span className="block break-words">{event.provider_name}</span>
      <span className="block font-mono tabular-nums">{getBusyTimeRange(event)}</span>
    </button>
  );
}
