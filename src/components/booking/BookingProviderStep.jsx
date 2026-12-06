export default function BookingProviderStep({ providers, isServicesLoading, onSelectProvider }) {
  return (
    <div className="space-y-4 animate-fade-in-up">
      <div>
        <h2 className="text-lg font-black text-gray-800">請選擇擔當美甲師</h2>
        <p className="text-xs text-gray-400 mt-0.5">點擊頭像即可直接指派</p>
      </div>
      {isServicesLoading && <p role="status" className="text-xs text-[#8c7654]">正在載入美甲師的服務項目...</p>}
      {providers.map((p) => (
        <div
          key={p.id} onClick={() => onSelectProvider(p)}
          className="flex items-center p-4 bg-white border border-gray-100 rounded-2xl shadow-sm cursor-pointer hover:border-[#8c7654] transition-all active:scale-95"
        >
          <div className="w-12 h-12 rounded-full bg-[#f4f1eb] text-[#8c7654] font-black flex items-center justify-center text-lg mr-4 shadow-inner">{p.name.charAt(0)}</div>
          <div className="flex-1">
            <h3 className="text-sm font-black text-gray-800">{p.name}</h3>
            <p className="text-xs text-gray-400 mt-0.5">{p.is_manager ? '店長' : '美甲師'}</p>
          </div>
          <div className="text-gray-300 font-bold text-xs">➔</div>
        </div>
      ))}
    </div>
  );
}
