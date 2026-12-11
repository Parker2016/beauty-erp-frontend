// src/hooks/useProviderShifts.js
import { useEffect, useRef, useState } from 'react';
import { adminService } from '../services/admin';
import { getApiErrorMessage } from '../utils/error';

export const useProviderShifts = (query, canWriteShifts) => {
    const [result, setResult] = useState(null);
    const [refreshCount, setRefreshCount] = useState(0);
    const [saving, setSaving] = useState(false);
    const writeLock = useRef(false);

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

    const writeShift = async (request, fallback) => {
        if (!query || !canWriteShifts) return { success: false, error: '目前無法管理這位設計師的班表。' };
        if (writeLock.current) return { success: false };
        writeLock.current = true;
        setSaving(true);
        try {
            await request();
            setRefreshCount(count => count + 1);
            return { success: true };
        } catch (error) {
            return { success: false, error: getApiErrorMessage(error, fallback) };
        } finally {
            writeLock.current = false;
            setSaving(false);
        }
    };

    const saveShifts = (shifts, fallback) => writeShift(
        () => adminService.batchSaveShifts({ provider_id: query.provider_id, shifts }), fallback
    );

    const deleteShift = (shift) => {
        if (!shift?.id || shift.provider !== Number(query?.provider_id)) {
            return { success: false, error: '找不到這位設計師的班表。' };
        }
        return writeShift(() => adminService.deleteShift(shift.id), '無法刪除班表，請稍後再試。');
    };

    return {
        shifts: currentResult?.shifts ?? [],
        loading: Boolean(query && !currentResult),
        error: currentResult?.error,
        saving,
        saveMonthShifts: (shifts) => saveShifts(shifts, '批次排班儲存失敗，請稍後再試。'),
        saveSingleShift: (date, shiftData) => saveShifts([{ ...shiftData, date }], '無法儲存班表，請稍後再試。'),
        deleteShift
    };
};
