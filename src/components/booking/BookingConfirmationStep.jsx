export default function BookingConfirmationStep({ onReset }) {
  return (
    <div className="text-center py-16 animate-fade-in-up">
      <div className="w-16 h-16 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center text-3xl mx-auto mb-4 shadow-inner">✓</div>
      <h2 className="text-xl font-black text-gray-800 mb-2">預約申請已送出！</h2>
      <p className="text-xs text-gray-500 mb-8 px-4 leading-relaxed">
        美甲師確認時段無誤後，系統將自動透過官方 LINE 向您發送「已確認」通知信！
      </p>
      <button onClick={onReset} className="w-full py-3.5 bg-gray-900 text-white rounded-xl font-bold text-xs shadow-md hover:bg-black transition-all active:scale-95">
        關閉頁面並返回首頁
      </button>
    </div>
  );
}
