export default function BookingContactStep({ localForm, customerEmail, lineDisplayName, onInputChange, onSubmit }) {
  return (
    <form onSubmit={onSubmit} className="space-y-4 animate-fade-in-up">
      <div>
        <h2 className="text-lg font-black text-gray-800">填寫預約聯絡人資訊</h2>
        <div className="flex items-center justify-between mt-1">
          <p className="text-xs text-gray-400">請填寫真實姓名，以便現場核對</p>
          {lineDisplayName && (
            <span className="inline-flex items-center gap-1 text-[11px] bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full font-bold border border-emerald-100">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              LINE：{lineDisplayName}
            </span>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-xs font-bold text-gray-600 block">姓名 <span className="text-red-400">*</span></label>
        <input type="text" name="name" required value={localForm.name} onChange={onInputChange} placeholder="請輸入您的真實姓名" className="w-full p-3 border border-gray-100 rounded-xl focus:outline-none focus:border-[#8c7654] bg-gray-50 text-sm font-medium" />
      </div>

      <div className="space-y-1">
        <label className="text-xs font-bold text-gray-600 block">手機號碼 <span className="text-red-400">*</span></label>
        <input type="tel" name="phone" required value={localForm.phone} onChange={onInputChange} placeholder="0912345678" className="w-full p-3 border border-gray-100 rounded-xl focus:outline-none focus:border-[#8c7654] bg-gray-50 text-sm font-mono" />
      </div>

      <div className="space-y-1">
        <label className="text-xs font-bold text-gray-600 block">電子信箱</label>
        <input type="email" name="email" value={customerEmail} onChange={onInputChange} placeholder="example@gmail.com (選填)" className="w-full p-3 border border-gray-100 rounded-xl focus:outline-none focus:border-[#8c7654] bg-gray-50 text-sm" />
      </div>

      <div className="space-y-1">
        <label className="text-xs font-bold text-gray-600 block">生日當月好禮推播</label>
        <input type="date" name="birthday" value={localForm.birthday} onChange={onInputChange} className="w-full p-3 border border-gray-100 rounded-xl focus:outline-none focus:border-[#8c7654] bg-gray-50 text-sm text-gray-700 font-medium" />
      </div>

      <div className="space-y-1">
        <label className="text-xs font-bold text-gray-600 block">給操作人員的備註</label>
        <textarea name="memo" rows="3" value={localForm.memo} onChange={onInputChange} placeholder="可填介紹人或有特定的美甲形狀喜好，或指甲邊緣有傷口需要小心，請在此告知..." className="w-full p-3 border border-gray-100 rounded-xl focus:outline-none focus:border-[#8c7654] bg-gray-50 text-sm resize-none leading-relaxed"></textarea>
      </div>

      <button type="submit" className="w-full py-3.5 bg-gray-900 text-white rounded-xl font-bold text-xs shadow-md hover:bg-black transition-all active:scale-95 pt-4">
        下一頁：選擇指定操作人員 ➔
      </button>
    </form>
  );
}
