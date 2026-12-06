// src/hooks/useProviderShifts.js
import { useEffect, useRef, useState } from 'react';
import { adminService } from '../services/admin';
import { getApiErrorMessage } from '../utils/error';
import { formatDateKey } from '../utils/taipeiDate';

export const useProviderShifts = (query) => {
    const [result, setResult] = useState(null);
    const [refreshCount, setRefreshCount] = useState(0);
    const [saving, setSaving] = useState(false);
    const saveLock = useRef(false);

    useEffect(() => {
        if (!query) return;
        let active = true;
        const fetchShifts = async () => {
            const { provider_id, start_date, end_date } = query;
            try {
                const shifts = await adminService.getShifts({ provider_id, start_date, end_date });
                if (active) setResult({ query, refreshCount, shifts });
            } catch (error) {
                if (active) setResult({ query, refreshCount, error: getApiErrorMessage(error, '無法載入班表，請稍後再試。') });
            }
        };
        fetchShifts();
        return () => { active = false; };
    }, [query, refreshCount]);

    const currentResult = result?.query === query && result?.refreshCount === refreshCount ? result : null;

    const saveShifts = async (providerId, shifts, fallback) => {
        if (saveLock.current) return false;
        saveLock.current = true;
        setSaving(true);
        try {
            await adminService.batchSaveShifts({ provider_id: providerId, shifts });
            return true;
        } catch (error) {
            alert(getApiErrorMessage(error, fallback));
            return false;
        } finally {
            saveLock.current = false;
            setSaving(false);
        }
    };

    /**
     * 2. 整月批次排班 (核心功能)
     * 支援直接傳入 shifts 陣列 (支援週一至週日獨立範本)，或傳入年月參數自動產生
     */
    const batchGenerateMonthShifts = async ({
        providerId,
        shifts: incomingShifts, // 💡 優先接收前端已產生的班表陣列
        year,
        month,
        defaultStart = "11:00",
        defaultEnd = "19:00",
        restDaysOfWeek = []
    }) => {
        if (saveLock.current) return false;
        if (!providerId) {
            alert("請先選擇服務人員！");
            return false;
        }

        let batchItems = incomingShifts;
        if (!Array.isArray(batchItems) || !batchItems.length) {
            if (!year || !month) {
                alert('缺少排班資料或年月參數！');
                return false;
            }
            const daysInMonth = new Date(year, month, 0).getDate();
            batchItems = Array.from({ length: daysInMonth }, (_, index) => {
                const date = new Date(year, month - 1, index + 1);
                const isOff = restDaysOfWeek.includes(date.getDay());
                return {
                    date: formatDateKey(date),
                    start_time: isOff ? null : defaultStart,
                    end_time: isOff ? null : defaultEnd,
                    is_off: isOff,
                    break_times: []
                };
            });
        }
        const success = await saveShifts(providerId, batchItems, '批次排班儲存失敗，請稍後再試。');
        if (success) alert('✅ 整月排班批次產生成功！');
        return success;
    };

    /**
     * 3. 單日快速修改 (臨時調整某天上下班、休息時段或請假)
     */
    const updateSingleShift = (providerId, dateStr, shiftData) => saveShifts(providerId, [{
        date: dateStr,
        is_off: shiftData.is_off,
        start_time: shiftData.is_off ? null : shiftData.start_time,
        end_time: shiftData.is_off ? null : shiftData.end_time,
        break_times: shiftData.is_off ? [] : (shiftData.break_times || [])
    }], '無法更新班表，請稍後再試。');

    return {
        shifts: currentResult?.shifts ?? [],
        loading: Boolean(query && !currentResult),
        error: currentResult?.error,
        saving,
        refreshShifts: () => setRefreshCount(count => count + 1),
        batchGenerateMonthShifts,
        updateSingleShift
    };
};
