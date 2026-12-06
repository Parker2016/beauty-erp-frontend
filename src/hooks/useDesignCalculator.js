// src/hooks/useDesignCalculator.js
import { useState, useEffect, useMemo, useRef } from 'react';
import { quoteService } from '../services/quote';

const getQuoteSnapshot = async (appointmentId) => {
    try {
        const snapshot = await quoteService.getQuote(appointmentId);
        if (!Array.isArray(snapshot?.items)) throw new Error('報價明細格式錯誤。');
        return snapshot;
    } catch (error) {
        if (error.response?.status === 404 && error.response.data?.has_quote === false) return null;
        throw error;
    }
};

const toCents = (amount) => Math.round(Number(amount) * 100);

export const useDesignCalculator = (appointmentId) => {
    const [loadResult, setLoadResult] = useState(null);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [saveError, setSaveError] = useState(null);
    const [isSaving, setIsSaving] = useState(false);
    const saveLock = useRef(false);
    const [historicalItems, setHistoricalItems] = useState([]);
    const currentLoad = loadResult?.appointmentId === appointmentId && loadResult?.attempt === loadAttempt ? loadResult : null;
    const loading = currentLoad === null;
    const error = currentLoad?.error;
    const snapshot = currentLoad?.snapshot;
    
    // 原始菜單資料 (從 API 抓回來供設定面板與初始渲染使用)
    const [menuItems, setMenuItems] = useState([]);
    
    // 結帳總表與折扣狀態
    const [deposit, setDeposit] = useState(0);
    const [discount, setDiscount] = useState(0);

    // ==========================================
    // 1. 各分類的操作狀態 (State)
    // ==========================================
    const [selectedBaseId, setSelectedBaseId] = useState(null); // 單選款式底價
    const [selectedRemovalId, setSelectedRemovalId] = useState(null); // 單選卸甲
    const [addonCounts, setAddonCounts] = useState({}); // { itemId: quantity } 加購數量
    const [styleCounts, setStyleCounts] = useState({}); // { itemId: quantity } 造型數量
    const [customStyles, setCustomStyles] = useState([]); // 現場臨時新增的自訂項目 [{id, name, price, count}]

    // ==========================================
    // 2. 初始化與撈取資料 (Menu & Snapshot)
    // ==========================================
    useEffect(() => {
        let active = true;

        const loadCalculatorData = async () => {
            try {
                const [currentMenu, snapshot] = await Promise.all([
                    quoteService.getDesignPrices(),
                    appointmentId ? getQuoteSnapshot(appointmentId) : null
                ]);
                if (!active) return;
                if (!Array.isArray(currentMenu)) throw new Error('價目表格式錯誤。');

                setMenuItems(currentMenu);
                setHistoricalItems(snapshot?.items ?? []);
                setSelectedBaseId(snapshot ? null : currentMenu.find(item => item.category === 'BASE')?.id ?? null);
                setSelectedRemovalId(null);
                setAddonCounts({});
                setStyleCounts({});
                setCustomStyles([]);
                setDeposit(Number(snapshot?.deposit) || 0);
                setDiscount(Number(snapshot?.discount) || 0);
                setLoadResult({ appointmentId, attempt: loadAttempt, snapshot });
            } catch {
                if (active) {
                    setLoadResult({
                        appointmentId,
                        attempt: loadAttempt,
                        error: appointmentId ? '無法載入單據快照與價目表，請重試。' : '載入價目表失敗，請重試。'
                    });
                }
            }
        };

        loadCalculatorData();
        return () => { active = false; };
    }, [appointmentId, loadAttempt]);

    // ==========================================
    // 3. UI 互動操作函式 (Actions)
    // ==========================================
    const handleSelectBase = (id) => setSelectedBaseId(id);
    const handleToggleRemoval = (id) => setSelectedRemovalId(prev => prev === id ? null : id);

    const handleChangeHistoricalQuantity = (index, delta) => {
        setHistoricalItems(previous => previous.map((item, i) => {
            if (i !== index || (delta < 0 && !item.quantity)) return item;
            return { ...item, quantity: Math.max(0, Number(item.quantity) + delta) || null };
        }));
    };
    
    const handleChangeAddon = (id, delta) => {
        setAddonCounts(prev => ({
            ...prev,
            [id]: Math.max(0, (prev[id] || 0) + delta)
        }));
    };

    const handleCycleStyle = (id) => {
        // 依照設計：點擊 +1，大於10歸零
        setStyleCounts(prev => ({
            ...prev,
            [id]: ((prev[id] || 0) + 1) % 11
        }));
    };

    const handleAddCustomStyle = (name, price, count) => {
        setCustomStyles(prev => [...prev, {
            id: `custom_${Date.now()}`,
            name, price, count, is_custom: true
        }]);
    };

    const handleReset = () => {
        setHistoricalItems(snapshot?.items ?? []);
        setAddonCounts({});
        setStyleCounts({});
        setCustomStyles([]);
        setSelectedRemovalId(null);
        setDeposit(Number(snapshot?.deposit) || 0);
        setDiscount(Number(snapshot?.discount) || 0);
        const firstBase = menuItems.find(m => m.category === 'BASE');
        setSelectedBaseId(snapshot ? null : firstBase?.id ?? null);
    };

    // ==========================================
    // 4. 即時金額結算與明細打包 (Calculations)
    // ==========================================
    const checkoutData = useMemo(() => {
        const additions = [];

        // 整理底價
        const baseItem = menuItems.find(m => m.id === selectedBaseId);
        if (baseItem) {
            additions.push({ category: 'BASE', item_name: baseItem.name, unit_price: baseItem.price, quantity: 1, is_custom: false });
        }

        // 整理加價
        menuItems.filter(m => m.category === 'ADDON').forEach(item => {
            const count = addonCounts[item.id] || 0;
            if (count > 0) {
                additions.push({ category: 'ADDON', item_name: item.name, unit_price: item.price, quantity: count, is_custom: false });
            }
        });

        // 整理進階造型 (公版)
        menuItems.filter(m => m.category === 'STYLE').forEach(item => {
            const count = styleCounts[item.id] || 0;
            if (count > 0) {
                additions.push({ category: 'STYLE', item_name: item.name, unit_price: item.price, quantity: count, is_custom: false });
            }
        });

        // 整理臨時自訂造型
        customStyles.forEach(item => {
            if (item.count > 0) {
                additions.push({ category: 'STYLE', item_name: item.name, unit_price: item.price, quantity: item.count, is_custom: true });
            }
        });

        // 整理卸甲
        const removalItem = menuItems.find(m => m.id === selectedRemovalId);
        if (removalItem) {
            additions.push({ category: 'REMOVAL', item_name: removalItem.name, unit_price: removalItem.price, quantity: 1, is_custom: false });
        }

        const itemsChanged = !snapshot || additions.length > 0
            || historicalItems.some((item, index) => item.quantity !== snapshot.items[index].quantity);
        const activeItems = [
            ...historicalItems.filter(item => item.quantity !== null).map(({ category, item_name, unit_price, quantity, is_custom }) => ({
                category, item_name, unit_price, quantity, is_custom
            })),
            ...additions
        ];
        const subtotalCents = itemsChanged
            ? activeItems.reduce((sum, item) => sum + toCents(item.unit_price) * item.quantity, 0)
            : toCents(snapshot.subtotal);
        const amountsChanged = !snapshot || deposit !== Number(snapshot.deposit) || discount !== Number(snapshot.discount);
        const total = itemsChanged || amountsChanged
            ? Math.max(0, subtotalCents - toCents(deposit) - toCents(discount)) / 100
            : Number(snapshot.total_amount);

        return { subtotal: subtotalCents / 100, total, activeItems, itemsChanged };
    }, [snapshot, historicalItems, menuItems, selectedBaseId, selectedRemovalId, addonCounts, styleCounts, customStyles, deposit, discount]);

    // ==========================================
    // 5. 儲存快照至後端 (Save API)
    // ==========================================
    const saveCalculatorQuote = async (formattedReceipt) => {
        if (!appointmentId || loading || error || saveLock.current) return false;
        saveLock.current = true;
        setIsSaving(true);
        setSaveError(null);
        try {
            const payload = {
                deposit,
                discount,
                subtotal: checkoutData.subtotal,
                total_amount: checkoutData.total
            };
            if (checkoutData.itemsChanged) payload.items = checkoutData.activeItems;
            if (formattedReceipt) payload.formatted_receipt = formattedReceipt;
            
            await quoteService.saveQuote(appointmentId, payload);
            return true;
        } catch {
            setSaveError('儲存快照失敗，請稍後再試。');
            return false;
        } finally {
            saveLock.current = false;
            setIsSaving(false);
        }
    };

    return {
        // State & Data
        loading, error, saveError, isSaving,
        menuItems,
        historicalItems,
        deposit, setDeposit,
        discount, setDiscount,
        
        // Selections
        selectedBaseId,
        selectedRemovalId,
        addonCounts,
        styleCounts,
        customStyles,

        // Calculated Data
        checkoutData,

        // Actions
        actions: {
            selectBase: handleSelectBase,
            toggleRemoval: handleToggleRemoval,
            changeHistoricalQuantity: handleChangeHistoricalQuantity,
            changeAddon: handleChangeAddon,
            cycleStyle: handleCycleStyle,
            addCustomStyle: handleAddCustomStyle,
            reset: handleReset,
            saveQuote: saveCalculatorQuote,
            refreshMenu: () => setLoadAttempt(attempt => attempt + 1)
        }
    };
};
