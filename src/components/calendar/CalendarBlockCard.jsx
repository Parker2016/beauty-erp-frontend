import { getScheduleBlockTimeRange } from '../../utils/scheduleBlockForm';

export default function CalendarBlockCard({ event, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(event)}
      aria-pressed={selected}
      className={`block w-full rounded-lg border border-solid p-2 text-left text-[11px] text-indigo-950 transition-colors ${
        selected ? 'border-indigo-500 bg-indigo-100' : 'border-indigo-200 bg-indigo-50 hover:bg-indigo-100'
      }`}
    >
      <span className="block font-semibold text-indigo-700">個人行程</span>
      <span className="block break-words font-bold">{event.title}</span>
      <span className="block font-mono tabular-nums">{getScheduleBlockTimeRange(event)}</span>
      <span className="block break-words">{event.provider_name}</span>
    </button>
  );
}
