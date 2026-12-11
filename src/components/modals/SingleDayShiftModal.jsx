// src/components/modals/SingleDayShiftModal.jsx
import { useState } from 'react';

const SingleDayShiftModal = ({ onClose, dateStr, initialShiftData, onSave, onDelete, saving }) => {
    const [isOff, setIsOff] = useState(initialShiftData?.is_off ?? false);
    const [startTime, setStartTime] = useState(initialShiftData?.start_time?.slice(0, 5) || '11:30');
    const [endTime, setEndTime] = useState(initialShiftData?.end_time?.slice(0, 5) || '20:00');
    const [breakTimes, setBreakTimes] = useState(initialShiftData?.break_times ?? []);
    const [confirmingDelete, setConfirmingDelete] = useState(false);
    const [error, setError] = useState(null);
    const hasShift = Boolean(initialShiftData?.id);

    // 新增一個休息時段欄位
    const handleAddBreakTime = () => {
        setBreakTimes([...breakTimes, { start: '14:00', end: '15:00' }]);
    };

    // 刪除特定休息時段
    const handleRemoveBreakTime = (index) => {
        setBreakTimes(breakTimes.filter((_, i) => i !== index));
    };

    // 修改特定休息時段的時間
    const handleBreakTimeChange = (index, field, value) => {
        setBreakTimes(previous => previous.map((range, i) => i === index ? { ...range, [field]: value } : range));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (saving || confirmingDelete) return;
        setError(null);
        const result = await onSave(dateStr, {
            is_off: isOff,
            start_time: isOff ? null : startTime,
            end_time: isOff ? null : endTime,
            break_times: isOff ? [] : breakTimes
        });

        if (result.success) onClose();
        else if (result.error) setError(result.error);
    };

    const handleDelete = async () => {
        if (saving || !hasShift || !confirmingDelete) return;
        setError(null);
        const result = await onDelete(initialShiftData);
        if (result.success) onClose();
        else if (result.error) setError(result.error);
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 shadow-xl text-left animate-in fade-in zoom-in duration-200">
                <div className="flex justify-between items-center mb-4">
                    <div>
                        <h3 className="text-lg font-black text-gray-900">{hasShift ? '編輯單日班表' : '新增單日班表'}</h3>
                        <p className="text-xs text-gray-400 mt-0.5">日期：<span className="font-bold text-gray-700">{dateStr}</span></p>
                    </div>
                    <button type="button" onClick={onClose} disabled={saving} className="text-gray-400 hover:text-gray-600 font-bold text-lg">✕</button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    {/* 燈號按鈕切換 */}
                    <div className="flex items-center justify-between p-3 bg-gray-50 rounded-xl border border-gray-100">
                        <div className="flex items-center space-x-2">
                            <span className="text-xs font-bold text-gray-700">當日狀態</span>
                            {isOff && (
                                <span className="text-[11px] text-gray-400 font-bold">
                                    整日不開放預約
                                </span>
                            )}
                        </div>
                        <button 
                            type="button" 
                            onClick={() => setIsOff(!isOff)}
                            className={`text-xs px-3 py-1.5 rounded-lg font-bold border transition-all ${
                                isOff 
                                    ? 'bg-red-50 text-red-600 border-red-200 hover:bg-red-100' 
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            }`}
                        >
                            {isOff ? '✕ 當日公休' : '✓ 正常營業'}
                        </button>
                    </div>

                    {!isOff && (
                        <>
                            {/* 上下班時間 (Grid 2 欄完整寬度) */}
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-gray-600 mb-1">上班時間</label>
                                    <input 
                                        type="time" 
                                        value={startTime} 
                                        onChange={(e) => setStartTime(e.target.value)}
                                        className="w-full p-2.5 text-xs border border-gray-200 rounded-xl font-mono font-bold focus:border-black focus:outline-none bg-white"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-gray-600 mb-1">下班時間</label>
                                    <input 
                                        type="time" 
                                        value={endTime} 
                                        onChange={(e) => setEndTime(e.target.value)}
                                        className="w-full p-2.5 text-xs border border-gray-200 rounded-xl font-mono font-bold focus:border-black focus:outline-none bg-white"
                                    />
                                </div>
                            </div>

                            {/* 當日自訂休息時段 (支援橫向滑桿 overflow-x-auto) */}
                            <div>
                                <div className="flex justify-between items-center mb-1.5">
                                    <label className="text-xs font-bold text-gray-600">當日自訂休息時段 (選填)</label>
                                    <button 
                                        type="button" 
                                        onClick={handleAddBreakTime}
                                        className="text-[11px] font-bold text-blue-600 hover:underline"
                                    >
                                        ＋ 新增休息段
                                    </button>
                                </div>

                                {breakTimes.length === 0 ? (
                                    <p className="text-[11px] text-gray-400 italic bg-gray-50 p-2.5 rounded-xl border border-dashed border-gray-200 text-center">
                                        目前無額外休息時段（正常連續上班）
                                    </p>
                                ) : (
                                    <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                                        {breakTimes.map((bt, index) => (
                                            <div 
                                                key={index} 
                                                className="flex items-center space-x-2 bg-gray-50 p-2 rounded-xl border border-gray-200 overflow-x-auto whitespace-nowrap"
                                            >
                                                <input 
                                                    type="time" 
                                                    value={bt.start} 
                                                    onChange={(e) => handleBreakTimeChange(index, 'start', e.target.value)}
                                                    className="p-1.5 text-xs border border-gray-200 rounded-lg font-mono font-bold bg-white focus:border-black focus:outline-none"
                                                />
                                                <span className="text-xs text-gray-400">至</span>
                                                <input 
                                                    type="time" 
                                                    value={bt.end} 
                                                    onChange={(e) => handleBreakTimeChange(index, 'end', e.target.value)}
                                                    className="p-1.5 text-xs border border-gray-200 rounded-lg font-mono font-bold bg-white focus:border-black focus:outline-none"
                                                />
                                                <button 
                                                    type="button" 
                                                    onClick={() => handleRemoveBreakTime(index)}
                                                    className="text-red-500 hover:text-red-700 text-xs font-bold px-1.5"
                                                >
                                                    ✕
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700">{error}</p>}

                    <div className="flex flex-wrap gap-2 pt-4 border-t border-gray-100">
                        {hasShift && !confirmingDelete && <button
                            type="button"
                            onClick={() => setConfirmingDelete(true)}
                            disabled={saving}
                            className="px-3 py-2.5 text-xs font-bold text-red-700 hover:bg-red-50 rounded-xl disabled:opacity-50"
                        >
                            刪除班表
                        </button>}
                        {confirmingDelete && <p className="basis-full text-xs font-bold text-red-700">確定要刪除 {dateStr} 的班表？</p>}
                        <button 
                            type="button" 
                            onClick={confirmingDelete ? () => setConfirmingDelete(false) : onClose}
                            disabled={saving}
                            className="flex-1 py-2.5 bg-gray-100 text-gray-600 text-xs font-bold rounded-xl hover:bg-gray-200 transition-colors"
                        >
                            {confirmingDelete ? '返回編輯' : '取消'}
                        </button>
                        {confirmingDelete ? <button
                            type="button"
                            onClick={handleDelete}
                            disabled={saving}
                            className="flex-1 py-2.5 bg-red-700 text-white text-xs font-bold rounded-xl hover:bg-red-800 disabled:bg-gray-400"
                        >
                            {saving ? '刪除中...' : '確認刪除'}
                        </button> : <button
                            type="submit" 
                            disabled={saving}
                            className="flex-1 py-2.5 bg-black text-white text-xs font-bold rounded-xl hover:bg-gray-800 transition-colors disabled:bg-gray-400"
                        >
                            {saving ? '儲存中...' : '儲存變更'}
                        </button>}
                    </div>
                </form>
            </div>
        </div>
    );
};

export default SingleDayShiftModal;
