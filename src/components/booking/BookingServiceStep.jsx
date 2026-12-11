import { groupServiceItems } from '../../utils/bookingServices';

const serviceGroups = [
  { category: 'HAND', title: '手部美甲' },
  { category: 'FOOT', title: '足部美甲' },
  { category: 'PURE_REMOVAL', title: '純保養/純卸甲' },
  { category: 'EAR', title: '采耳' }
];

export default function BookingServiceStep({ selectedProvider, services, selectedServices, onToggle, onContinue }) {
  const servicesByGroup = groupServiceItems(services);

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div>
        <h2 className="text-lg font-black text-gray-800">想預約什麼服務呢？</h2>
        <p className="text-xs text-gray-400 mt-0.5">已指定服務人員：{selectedProvider.name}</p>
        <p className="mt-3 rounded-xl border border-[#eee8df] bg-[#f4f1eb] px-3 py-2 text-xs leading-relaxed text-[#746044]">
          不同分類可同時搭配預約；同一分類內限選一項
        </p>
      </div>

      {serviceGroups.map(({ category, title }) => {
        const groupServices = servicesByGroup.get(category);
        if (!groupServices?.length) return null;
        const selectedService = selectedServices.find(service => service.category === category);

        return (
          <div key={category} className="space-y-2">
            <h3 className={`text-xs font-black tracking-wider px-3 py-1.5 rounded-lg w-max
              ${selectedService ? 'bg-[#8c7654] text-white' : 'bg-[#f4f1eb]/60 text-[#8c7654]'}`}>
              {title}
              {selectedService && <span className="ml-2 font-medium">已選 1 項</span>}
            </h3>
            <div className="space-y-2.5">
              {groupServices.map((s) => {
                const isChecked = selectedService?.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={isChecked}
                    onClick={() => onToggle(s)}
                    className={`w-full p-4 border rounded-xl shadow-sm cursor-pointer select-none transition-all active:scale-98 flex flex-col text-left
                      ${isChecked ? 'border-[#8c7654] bg-[#fdfbf7] shadow-md ring-1 ring-[#8c7654]' : 'border-gray-100 bg-white'}`}
                  >
                    <span className="flex w-full justify-between items-start">
                      <span className="flex items-center space-x-2">
                        <span aria-hidden="true" className={`w-4 h-4 shrink-0 rounded flex items-center justify-center border transition-all
                          ${isChecked ? 'bg-[#8c7654] border-[#8c7654] text-white' : 'border-gray-200 bg-gray-50'}`}>
                          {isChecked && <span className="text-[10px]">✓</span>}
                        </span>
                        <span className="text-sm font-black text-gray-800">{s.name}</span>
                      </span>
                      <span className="text-sm font-black text-[#8c7654]">
                        {s.price_type === 'QUOTE' ? '現場報價' : s.price_type === 'STARTING' ? `NT$ ${s.price} 起` : `NT$ ${s.price}`}
                      </span>
                    </span>
                    {s.description && <span className="text-xs text-gray-400 mt-1 pl-6 leading-relaxed">{s.description}</span>}
                    <span className="text-[10px] text-gray-400 font-bold mt-2 pl-6">⏱ 施作需時 {s.duration_minutes} 分鐘</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      <button
        type="button"
        onClick={onContinue}
        className="w-full py-3.5 bg-gray-900 text-white rounded-xl font-bold text-xs shadow-md hover:bg-black transition-all active:scale-95"
      >
        下一步：加購項目 ({selectedServices.length} 項已選) ➔
      </button>
    </div>
  );
}
