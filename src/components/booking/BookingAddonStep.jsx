import { groupServiceItems } from '../../utils/bookingServices';

export default function BookingAddonStep({ services, selectedAddons, onToggle, onContinue }) {
  const addonServices = groupServiceItems(services).get('ADDON') ?? [];

  return (
    <div className="space-y-4 animate-fade-in-up">
      <div>
        <h2 className="text-lg font-black text-gray-800">需要額外加購服務嗎？</h2>
        <p className="text-xs text-gray-400 mt-0.5">無加購需求請直接點選下方下一步按鈕</p>
      </div>

      {addonServices.length > 0 ? (
        <div className="grid grid-cols-1 gap-2.5">
          {addonServices.map((addon) => {
            const isChecked = selectedAddons.some(item => item.id === addon.id);
            return (
              <div
                key={addon.id}
                onClick={() => onToggle(addon)}
                className={`p-4 border rounded-xl cursor-pointer select-none transition-all active:scale-98 flex items-center justify-between
                  ${isChecked ? 'border-amber-300 bg-amber-50/10 shadow-sm' : 'border-gray-100 bg-white'}`}
              >
                <div className="flex items-center space-x-3">
                  <div className={`w-4 h-4 rounded flex items-center justify-center border transition-all
                    ${isChecked ? 'bg-[#8c7654] border-[#8c7654] text-white' : 'border-gray-200 bg-gray-50'}`}>
                    {isChecked && <span className="text-[10px]">✓</span>}
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-gray-800">{addon.name}</h4>
                    <p className="text-[10px] text-gray-400 mt-0.5">⏱ ＋{addon.duration_minutes} 分鐘</p>
                  </div>
                </div>
                <span className="text-xs font-bold text-gray-700">＋NT$ {addon.price}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="text-center py-12 text-gray-300 text-xs font-medium">這位美甲師目前沒有開放可選的加購項目喔。</div>
      )}

      <button
        type="button"
        onClick={onContinue}
        className="w-full py-3.5 bg-gray-900 text-white rounded-xl font-bold text-xs shadow-md hover:bg-black transition-all active:scale-95"
      >
        下一步：前往挑選可預約時段 ➔
      </button>
    </div>
  );
}
