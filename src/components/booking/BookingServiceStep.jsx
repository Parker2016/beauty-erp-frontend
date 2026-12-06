export default function BookingServiceStep({ selectedProvider, services, selectedServices, onToggle, onContinue }) {
  const mainServices = services.filter(service => !service.is_addon && service.category !== 'ADDON');
  const handServices = mainServices.filter(s => s.category === 'HAND');
  const footServices = mainServices.filter(s => s.category === 'FOOT');
  const pureRemovalServices = mainServices.filter(s => s.category === 'PURE_REMOVAL');
  const earServices = mainServices.filter(s => s.category === 'EAR');

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div>
        <h2 className="text-lg font-black text-gray-800">想預約什麼服務呢？ (可複選)</h2>
        <p className="text-xs text-gray-400 mt-0.5">已指定服務人員：{selectedProvider.name}</p>
      </div>

      {[
        { title: "手部美甲", list: handServices },
        { title: "足部美甲", list: footServices },
        { title: "純保養/純卸甲", list: pureRemovalServices },
        { title: "采耳", list: earServices || [] }
      ].map((group, gIdx) => group.list && group.list.length > 0 && (
        <div key={gIdx} className="space-y-2">
          <h3 className="text-xs font-black text-[#8c7654] tracking-wider bg-[#f4f1eb]/60 px-3 py-1.5 rounded-lg w-max">
            {group.title}
          </h3>
          <div className="space-y-2.5">
            {group.list.map((s) => {
              const isChecked = selectedServices.some(item => item.id === s.id);
              return (
                <div
                  key={s.id}
                  onClick={() => onToggle(s)}
                  className={`p-4 border rounded-xl shadow-sm cursor-pointer select-none transition-all active:scale-98 flex flex-col text-left
                    ${isChecked ? 'border-[#8c7654] bg-[#fdfbf7] shadow-md ring-1 ring-[#8c7654]' : 'border-gray-100 bg-white'}`}
                >
                  <div className="flex justify-between items-start">
                    <div className="flex items-center space-x-2">
                      <div className={`w-4 h-4 rounded flex items-center justify-center border transition-all
                        ${isChecked ? 'bg-[#8c7654] border-[#8c7654] text-white' : 'border-gray-200 bg-gray-50'}`}>
                        {isChecked && <span className="text-[10px]">✓</span>}
                      </div>
                      <h4 className="text-sm font-black text-gray-800">{s.name}</h4>
                    </div>
                    <span className="text-sm font-black text-[#8c7654]">
                      {s.price_type === 'QUOTE' ? '現場報價' : s.price_type === 'STARTING' ? `NT$ ${s.price} 起` : `NT$ ${s.price}`}
                    </span>
                  </div>
                  {s.description && <p className="text-xs text-gray-400 mt-1 pl-6 leading-relaxed">{s.description}</p>}
                  <div className="text-[10px] text-gray-400 font-bold mt-2 pl-6">⏱ 施作需時 {s.duration_minutes} 分鐘</div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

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
