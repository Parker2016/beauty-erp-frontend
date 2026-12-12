// src/components/AppointmentEditModal.jsx
import { useState, useEffect, useRef } from 'react';
import { adminService } from '../services/admin';
import { useAuth } from '../hooks/useAuth';
import { getAdminPermissions, getAppointmentEditableFields } from '../utils/adminPermissions';
import { buildAppointmentPatch, getAppointmentEditForm } from '../utils/appointmentEdit';
import { APPOINTMENT_STATUSES, getAppointmentStatus, isAppointmentStatus } from '../utils/appointmentStatus';
import { getApiErrorMessage } from '../utils/error';
import { getServiceCategoryLabel } from '../utils/serviceOrdering';
import { getTaipeiDate, serializeTaipeiDateTimeInput } from '../utils/taipeiDate';
import AppointmentCalculatorModal from './calculator/AppointmentCalculatorModal';

const panelClassName = 'bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden relative z-10 max-h-[90vh] flex flex-col animate-fade-in-up';

const AppointmentServiceItems = ({ items }) => (
    <ul className="mt-1 space-y-1">
        {items.map(item => {
            const categoryLabel = getServiceCategoryLabel(item);
            return (
                <li key={item.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="min-w-0 break-words font-bold">{item.name}</span>
                    {categoryLabel && (
                        <span className="rounded-md border border-gray-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-gray-600">
                            {categoryLabel}
                        </span>
                    )}
                </li>
            );
        })}
    </ul>
);

const AppointmentEditor = ({ appointmentId, user, onClose, onRefresh }) => {
    const [detail, setDetail] = useState(null);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [formChanges, setFormChanges] = useState({});
    const [isSaving, setIsSaving] = useState(false);
    const saveLock = useRef(false);
    const [error, setError] = useState(null);
    const [isCalcOpen, setIsCalcOpen] = useState(false);
    const [isCopied, setIsCopied] = useState(false); // 💡 一鍵複製回饋狀態

    useEffect(() => {
        const controller = new AbortController();

        const loadAppointment = async () => {
            try {
                const appointment = await adminService.getAppointmentWithRecord(appointmentId, controller.signal);
                if (Number(appointment?.id) !== Number(appointmentId) || !Object.hasOwn(appointment, 'record')) {
                    throw new Error('預約與施作紀錄明細不完整。');
                }
                if (!controller.signal.aborted) setDetail({ appointment });
            } catch (error) {
                if (!controller.signal.aborted) {
                    setDetail({ error: getApiErrorMessage(error, '無法載入預約與施作紀錄，請重試。') });
                }
            }
        };

        loadAppointment();
        return () => controller.abort();
    }, [appointmentId, loadAttempt]);

    const retryLoad = () => {
        setDetail(null);
        setLoadAttempt(attempt => attempt + 1);
    };

    const appointment = detail?.appointment;
    if (!appointment) {
        return (
            <div className={panelClassName}>
                <div className="p-5 bg-gray-900 text-white flex justify-between items-center">
                    <h3 className="text-base font-black">編輯面板</h3>
                    <button type="button" onClick={onClose} className="text-gray-400 hover:text-white font-bold text-lg">✕</button>
                </div>
                {detail?.error ? (
                    <div role="alert" className="m-5 p-4 bg-red-50 text-red-500 rounded-xl text-xs font-bold">
                        {detail.error}
                        <button type="button" onClick={retryLoad} className="ml-3 underline">重試</button>
                    </div>
                ) : (
                    <div role="status" className="p-5 text-xs font-bold text-gray-500">載入預約與施作紀錄中...</div>
                )}
                <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end space-x-2">
                    <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-400 hover:text-gray-600">取消</button>
                    <button type="button" disabled className="px-6 py-2.5 rounded-xl text-xs font-bold bg-gray-300 text-white">確認保存變更</button>
                </div>
            </div>
        );
    }

    const editableFields = getAppointmentEditableFields(user, appointment);
    const canEdit = editableFields.includes('status');
    const initialForm = getAppointmentEditForm(appointment);
    const formState = { ...initialForm, ...formChanges };
    const hasKnownStatus = isAppointmentStatus(formState.status);
    const statusDisplay = getAppointmentStatus(formState.status);
    const payload = buildAppointmentPatch(initialForm, formState, editableFields);

    const handleFieldChange = (field, value) => {
        setFormChanges(prev => ({ ...prev, [field]: value }));
    };

    const handleFormSubmit = async (e) => {
        e.preventDefault();
        if (!payload || saveLock.current || isCalcOpen) return;
        saveLock.current = true;
        setIsSaving(true);
        setError(null);

        try {
            await adminService.updateAppointmentWithRecord(appointment.id, payload);
            onRefresh();
            onClose();
        } catch (err) {
            setError(getApiErrorMessage(err, '儲存失敗，請稍後再試。'));
        } finally {
            saveLock.current = false;
            setIsSaving(false);
        }
    };

    const handleCalculatorConfirm = (calculatedTotal) => {
        // 結帳快照已回寫整數實收，更新基準讓後續 PATCH 只送其餘變更。
        setDetail({ appointment: { ...appointment, final_price: Math.trunc(calculatedTotal) } });
        setFormChanges(previous => {
            const changes = { ...previous };
            delete changes.final_price;
            return changes;
        });
        onRefresh();
    };

    // 動態推導系統原定價基準線
    const systemCalculatedTotal =
        (appointment.services?.reduce((sum, s) => sum + Number(s.price || 0), 0) || 0) +
        (appointment.addons?.reduce((sum, addon) => sum + Number(addon.price || 0), 0) || 0);

    // ==========================================
    // 💡 生成給顧客的「預約確認/地址導航」回傳文字
    // ==========================================
    const generateCustomerReplyText = () => {
        // 格式化時間 (動態讀取 formState.start_time，若有改時間會即時連動)
        let formattedTime = '預約時段確認中';
        const startTime = serializeTaipeiDateTimeInput(formState.start_time);
        if (startTime) {
            const [date, time] = formState.start_time.split('T');
            const [year, month, day] = date.split('-').map(Number);
            const dayName = ['日', '一', '二', '三', '四', '五', '六'][getTaipeiDate(new Date(startTime)).getDay()];
            formattedTime = `${year}/${month}/${day} (${dayName}) ${time}`;
        }

        // 施作項目
        const mainServiceNames = appointment.services?.map(s => s.name) || [];
        const addonServiceNames = appointment.addons?.map(a => `加購:${a.name}`) || [];
        const allServices = [...mainServiceNames, ...addonServiceNames].join(' ＋ ') || (appointment.service_name || '美甲服務項目');

        return `您好，已為您確認並保留預約時段\n\n` +
            `📅 預約時間：${formattedTime}\n` +
            `💅 施作項目：${allServices}\n\n` +
            `📍 工作室地址：\n臺南市東區林森路一段145號\n\n` +
            `【交通與停車資訊】\n` +
            `🛵 機車：可停在店前騎樓，不擋到出入口有位子即可停放\n` +
            `🚗 汽車：附近有兩個收費停車場\n` +
            `🅿️ https://maps.app.goo.gl/kZbFrpWMhmABUMKa8?g_st=ic\n` +
            `🅿️ https://maps.app.goo.gl/XcofuVypc1USiZeb8?g_st=ic\n\n` +
            `⚠️ 溫馨提醒：\n` +
            `・當日預約保留 10 分鐘，若超時將自動取消\n` +
            `・若需更改時間請提前 2–3 天告知\n\n` +
            `期待當天為您服務 ♡`;
    };

    // 複製到剪貼簿功能
    const handleCopyReplyText = () => {
        const text = generateCustomerReplyText();
        navigator.clipboard.writeText(text).then(() => {
            setIsCopied(true);
            setTimeout(() => setIsCopied(false), 2500);
        }).catch(() => {
            alert('複製失敗，請手動選取複製');
        });
    };

    return (
            <form onSubmit={handleFormSubmit} className={panelClassName}>
                {/* 彈窗標頭 */}
                <div className="p-5 bg-gray-900 text-white flex justify-between items-center">
                    <div>
                        <h3 className="text-base font-black">編輯面板</h3>
                        <p className="text-[10px] text-gray-400 mt-0.5">
                            預約單號 #{appointment.id} & 紀錄單號 {appointment.record?.id ? `#${appointment.record.id}` : '(尚未申報)'}
                        </p>
                    </div>
                    <button type="button" onClick={onClose} className="text-gray-400 hover:text-white font-bold text-lg">✕</button>
                </div>

                {/* 滾動表單主體 */}
                <div className="p-5 space-y-6 overflow-y-auto flex-1">
                    {error && <div className="p-4 bg-red-50 text-red-500 rounded-xl text-xs font-bold">{error}</div>}

                    {/* 第一部分：核心狀態與時間改價變更 */}
                    <div className="space-y-3">
                        <h4 className="text-xs font-black text-[#8c7654] uppercase tracking-wider border-l-4 border-[#8c7654] pl-2">
                            第一部分：預約單核心狀態
                        </h4>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {/* 顧客姓名 */}
                            <div>
                                <label className="block text-[11px] font-bold text-gray-400 mb-1">顧客姓名 (唯讀)</label>
                                <input
                                    type="text" disabled value={appointment.customer?.name || appointment.customer_name}
                                    className="w-full p-3 border border-gray-100 rounded-xl bg-gray-50 text-base sm:text-sm text-gray-400 cursor-not-allowed font-bold h-[48px]"
                                />
                            </div>

                            {/* 預約狀態變更 */}
                            <div>
                                <label className="block text-[11px] font-bold text-gray-400 mb-1">{canEdit ? '預約狀態變更' : '預約狀態（唯讀）'}</label>
                                <div className="relative w-full">
                                    <select
                                        value={hasKnownStatus ? formState.status : ''}
                                        disabled={!canEdit}
                                        onChange={(e) => handleFieldChange('status', e.target.value)}
                                        className={`w-full appearance-none p-3 pr-10 border rounded-xl text-base sm:text-sm font-bold focus:outline-none focus:border-[#8c7654] h-[48px] cursor-pointer ${statusDisplay.className}`}
                                    >
                                        {!hasKnownStatus && <option value="" disabled>{statusDisplay.label}</option>}
                                        {Object.entries(APPOINTMENT_STATUSES).map(([status, { label }]) => (
                                            <option key={status} value={status}>{label}</option>
                                        ))}
                                    </select>
                                    <div className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-gray-400">
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 stroke-[2.5]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
                                    </div>
                                </div>
                            </div>

                            {/* 調整預約時間輸入框 */}
                            <div>
                                <label className="block text-[11px] font-bold text-blue-800 mb-1">{canEdit ? '⏱ 變更預約時間（台北時間）' : '⏱ 預約時間（唯讀）'}</label>
                                <input
                                    type="datetime-local"
                                    readOnly={!canEdit}
                                    required={canEdit}
                                    value={formState.start_time}
                                    onChange={(e) => handleFieldChange('start_time', e.target.value)}
                                    className="w-full p-3 border border-blue-100 bg-blue-50/5 rounded-xl text-base sm:text-sm font-mono font-bold text-gray-700 focus:outline-none focus:border-blue-500 h-[48px] cursor-pointer"
                                />
                            </div>

                            {/* 現場實收改價 */}
                            <div>
                                <label className="flex justify-between items-end mb-1">
                                    <span className="text-[11px] font-bold text-amber-800">{canEdit ? '💸 本次實際收費 (現場改價)' : '💸 本次實際收費（唯讀）'}</span>
                                    {canEdit && <button
                                        type="button"
                                        disabled={isSaving}
                                        onClick={() => setIsCalcOpen(true)}
                                        className="text-[10px] bg-gray-900 text-white px-2 py-1 rounded-md font-bold hover:bg-black transition-colors"
                                    >
                                        🧮 開啟計價小幫手
                                    </button>}
                                </label>
                                <input
                                    type="number"
                                    step="1"
                                    readOnly={!canEdit}
                                    placeholder={`系統總原價: ${systemCalculatedTotal}`}
                                    value={formState.final_price}
                                    onChange={(e) => handleFieldChange('final_price', e.target.value)}
                                    className="w-full p-3 border border-amber-100 bg-amber-50/10 rounded-xl text-base sm:text-sm font-mono font-bold text-amber-900 focus:outline-none focus:border-amber-600 h-[48px]"
                                />
                            </div>

                            <label className="block">
                                <span className="block text-[11px] font-bold text-amber-800 mb-1">收款方式</span>
                                <select
                                    value={formState.payment_method}
                                    disabled={!canEdit}
                                    onChange={(e) => handleFieldChange('payment_method', e.target.value)}
                                    className="w-full p-3 border border-amber-100 bg-amber-50/10 rounded-xl text-base sm:text-sm font-bold text-amber-900 focus:outline-none focus:border-amber-600 h-[48px]"
                                >
                                    <option value="">未選擇</option>
                                    <option value="CASH">現金</option>
                                    <option value="TRANSFER">匯款</option>
                                </select>
                            </label>
                        </div>

                        <div className="p-3 bg-gray-50 rounded-xl border border-gray-100/50 text-xs space-y-3">
                            <div className="text-gray-800">
                                <p className="font-bold text-gray-700">🎨 主預約造型</p>
                                {appointment.services?.length > 0
                                    ? <AppointmentServiceItems items={appointment.services} />
                                    : <p className="mt-1 font-bold">{appointment.service_name || '無指定項目'}</p>}
                            </div>
                            {appointment.addons?.length > 0 && (
                                <div className="text-amber-800">
                                    <p className="font-bold text-gray-700">➕ 追加附加服務</p>
                                    <AppointmentServiceItems items={appointment.addons} />
                                </div>
                            )}
                        </div>
                    </div>

                    {/* ======================================================== */}
                    {/* 💡 快捷回覆區：一鍵複製確認與地址訊息 (方便貼給客人)       */}
                    {/* ======================================================== */}
                    <div className="p-4 bg-[#FFF9F9] border border-[#FFE2E2] rounded-2xl space-y-3">
                        <div className="flex justify-between items-center">
                            <div className="flex items-center gap-1.5">
                                <span className="text-sm">💬</span>
                                <h4 className="text-xs font-bold text-[#D88A8A]">
                                    顧客確認回覆範本 (含工作室地址與停車場)
                                </h4>
                            </div>
                            <button
                                type="button"
                                onClick={handleCopyReplyText}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-sm flex items-center gap-1 active:scale-95 ${isCopied
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-[#D88A8A] text-white hover:bg-[#c67676]'
                                    }`}
                            >
                                {isCopied ? '✓ 已複製到剪貼簿！' : '📋 一鍵複製訊息'}
                            </button>
                        </div>
                        <div className="p-3 bg-white rounded-xl border border-gray-100 text-[11px] text-gray-600 font-mono whitespace-pre-line leading-relaxed max-h-36 overflow-y-auto select-all">
                            {generateCustomerReplyText()}
                        </div>
                    </div>

                    <hr className="border-gray-50" />

                    {/* 第二部分：施作紀錄 */}
                    <div className="space-y-4">
                        <h4 className="text-xs font-black text-pink-800 uppercase tracking-wider border-l-4 border-pink-500 pl-2">
                            第二部分：美甲施作紀錄 (Service Record)
                        </h4>

                        <div className="space-y-3">
                            <div>
                                <label className="block text-[11px] font-bold text-gray-500 mb-1">
                                    凝膠品牌、特調色號與鑽飾紀錄 (選填)
                                </label>
                                <textarea
                                    rows="4"
                                    readOnly={!canEdit}
                                    value={formState.materials_note}
                                    onChange={(e) => handleFieldChange('materials_note', e.target.value)}
                                    placeholder="例如：使用 Presto 24號底膠 ＋ 罐裝 Ageha 11號亮片..."
                                    className="w-full p-3 border border-gray-100 bg-gray-50 rounded-xl text-xs focus:outline-none focus:border-pink-400 resize-none leading-relaxed font-medium"
                                />
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold text-gray-500 mb-1">
                                    完工作品成果照 URL (選填)
                                </label>
                                <input
                                    type="url"
                                    readOnly={!canEdit}
                                    value={formState.image_url}
                                    onChange={(e) => handleFieldChange('image_url', e.target.value)}
                                    placeholder="https://my-s3-bucket.amazonaws.com/nails/photo.jpg"
                                    className="w-full p-3 border border-gray-100 bg-gray-50 rounded-xl text-xs font-mono focus:outline-none focus:border-pink-400"
                                />
                            </div>
                        </div>
                    </div>
                </div>

                {/* 彈窗底部 */}
                <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end space-x-2">
                    <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-400 hover:bg-gray-100">取消</button>
                    <button type="submit" disabled={!payload || isSaving || isCalcOpen} className="px-6 py-2.5 rounded-xl text-xs font-bold bg-gray-900 text-white hover:bg-black shadow-md transition-all active:scale-95 disabled:bg-gray-300">
                        {isSaving ? '同步至雲端中...' : '確認保存變更'}
                    </button>
                </div>

                {canEdit && isCalcOpen && <AppointmentCalculatorModal
                    onClose={() => setIsCalcOpen(false)}
                    appointmentId={appointment.id}
                    onConfirmPrice={handleCalculatorConfirm}
                />}
            </form>
    );
};

const AppointmentEditModal = ({ appointment, isOpen, onClose, onRefresh }) => {
    const { user } = useAuth();
    const { canAccessBackOffice } = getAdminPermissions(user);
    if (!canAccessBackOffice || !isOpen || !appointment) return null;

    return (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[60] flex justify-center items-center p-4 animate-fade-in text-left">
            <div className="absolute inset-0" onClick={onClose} />
            <AppointmentEditor key={appointment.id} appointmentId={appointment.id} user={user} onClose={onClose} onRefresh={onRefresh} />
        </div>
    );
};

export default AppointmentEditModal;
