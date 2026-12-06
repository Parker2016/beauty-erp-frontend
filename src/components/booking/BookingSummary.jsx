import { formatTaipeiTime } from '../../utils/taipeiDate';

export default function BookingSummary({ selectedServices, selectedAddons, selectedDate, selectedSlot, isSubmitting, canSubmit, onSubmit }) {
  return (
    <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-white p-4 border-t border-gray-100 flex items-center space-x-3 shadow-[0_-8px_30px_rgba(0,0,0,0.03)] z-40">
      <div className="flex-1 min-w-0">
        <p className="text-[10px] text-gray-400 font-bold mb-0.5 uppercase tracking-wider">總預約內容摘要</p>
        <p className="text-xs font-black text-gray-700 truncate">
          {selectedServices.map(s => s.name).join(' ＋ ')}
          {selectedAddons.length > 0 && ` (加購: ${selectedAddons.map(a => a.name).join(', ')})`}
        </p>
        <p className="text-[11px] font-mono text-[#8c7654] font-bold mt-0.5">
          {selectedDate ? `${Number(selectedDate.slice(5, 7))}/${Number(selectedDate.slice(8))}` : ''} {selectedSlot ? formatTaipeiTime(selectedSlot.start_time) : '⏱ 未選時段'}
        </p>
      </div>

      <button
        type="button"
        onClick={onSubmit}
        disabled={!canSubmit}
        className={`px-5 py-3.5 rounded-xl font-bold text-xs text-white transition-all flex items-center justify-center space-x-2 shrink-0
          ${!canSubmit
            ? 'bg-gray-200 cursor-not-allowed opacity-75 pointer-events-none'
            : 'bg-[#8c7654] shadow-md active:scale-95 hover:bg-[#7a6648]'}`}
      >
        {isSubmitting ? (
          <>
            <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            <span>時段鎖定中...</span>
          </>
        ) : (
          <span>確認預約送出 ➔</span>
        )}
      </button>
    </div>
  );
}
