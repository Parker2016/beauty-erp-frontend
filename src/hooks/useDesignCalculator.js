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

export const useDesignCalculator = (appointmentId) => {
    const [loadResult, setLoadResult] = useState(null);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [saveError, setSaveError] = useState(null);
    const [isSaving, setIsSaving] = useState(false);
    const saveLock = useRef(false);
    const [itemsEdited, setItemsEdited] = useState(false);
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
                    quoteService.getDesignPrices(1),
                    appointmentId ? getQuoteSnapshot(appointmentId) : null
                ]);
                if (!active) return;
                if (!Array.isArray(currentMenu)) throw new Error('價目表格式錯誤。');

                let baseId = snapshot ? null : currentMenu.find(item => item.category === 'BASE')?.id ?? null;
                let removalId = null;
                const newAddonCounts = {};
                const newStyleCounts = {};
                const newCustomStyles = [];

                snapshot?.items.forEach(item => {
                    if (item.category === 'STYLE' && item.is_custom) {
                        newCustomStyles.push({
                            id: `custom_${item.id}`,
                            name: item.item_name,
                            price: Number(item.unit_price),
                            count: item.quantity,
                            is_custom: true
                        });
                        return;
                    }

                    const menuItem = currentMenu.find(m => m.name === item.item_name && m.category === item.category);
                    if (!menuItem) return;
                    if (item.category === 'BASE') baseId = menuItem.id;
                    if (item.category === 'REMOVAL') removalId = menuItem.id;
                    if (item.category === 'ADDON') newAddonCounts[menuItem.id] = item.quantity;
                    if (item.category === 'STYLE') newStyleCounts[menuItem.id] = item.quantity;
                });

                setMenuItems(currentMenu);
                setSelectedBaseId(baseId);
                setSelectedRemovalId(removalId);
                setAddonCounts(newAddonCounts);
                setStyleCounts(newStyleCounts);
                setCustomStyles(newCustomStyles);
                setDeposit(Number(snapshot?.deposit) || 0);
                setDiscount(Number(snapshot?.discount) || 0);
                setItemsEdited(false);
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
    const handleSelectBase = (id) => {
        if (id === selectedBaseId) return;
        setItemsEdited(true);
        setSelectedBaseId(id);
    };
    const handleToggleRemoval = (id) => {
        setItemsEdited(true);
        setSelectedRemovalId(prev => prev === id ? null : id);
    };
    
    const handleChangeAddon = (id, delta) => {
        if (delta < 0 && !addonCounts[id]) return;
        setItemsEdited(true);
        setAddonCounts(prev => ({
            ...prev,
            [id]: Math.max(0, (prev[id] || 0) + delta)
        }));
    };

    const handleCycleStyle = (id) => {
        setItemsEdited(true);
        // 依照設計：點擊 +1，大於10歸零
        setStyleCounts(prev => ({
            ...prev,
            [id]: ((prev[id] || 0) + 1) % 11
        }));
    };

    const handleAddCustomStyle = (name, price, count) => {
        if (count > 0) setItemsEdited(true);
        setCustomStyles(prev => [...prev, {
            id: `custom_${Date.now()}`,
            name, price, count, is_custom: true
        }]);
    };

    const handleReset = () => {
        setItemsEdited(true);
        setAddonCounts({});
        setStyleCounts({});
        setCustomStyles([]);
        setSelectedRemovalId(null);
        setDeposit(0);
        setDiscount(0);
        const firstBase = menuItems.find(m => m.category === 'BASE');
        if (firstBase) setSelectedBaseId(firstBase.id);
    };

    // ==========================================
    // 4. 即時金額結算與明細打包 (Calculations)
    // ==========================================
    const checkoutData = useMemo(() => {
        if (snapshot && !itemsEdited) {
            const subtotal = Number(snapshot.subtotal);
            const amountsChanged = deposit !== Number(snapshot.deposit) || discount !== Number(snapshot.discount);
            const total = amountsChanged ? Math.max(0, subtotal - deposit - discount) : Number(snapshot.total_amount);
            return { subtotal, total, activeItems: snapshot.items };
        }

        let subtotal = 0;
        const activeItems = [];

        // 整理底價
        const baseItem = menuItems.find(m => m.id === selectedBaseId);
        if (baseItem) {
            subtotal += Number(baseItem.price);
            activeItems.push({ category: 'BASE', item_name: baseItem.name, unit_price: baseItem.price, quantity: 1, is_custom: false });
        }

        // 整理加價
        menuItems.filter(m => m.category === 'ADDON').forEach(item => {
            const count = addonCounts[item.id] || 0;
            if (count > 0) {
                subtotal += Number(item.price) * count;
                activeItems.push({ category: 'ADDON', item_name: item.name, unit_price: item.price, quantity: count, is_custom: false });
            }
        });

        // 整理進階造型 (公版)
        menuItems.filter(m => m.category === 'STYLE').forEach(item => {
            const count = styleCounts[item.id] || 0;
            if (count > 0) {
                subtotal += Number(item.price) * count;
                activeItems.push({ category: 'STYLE', item_name: item.name, unit_price: item.price, quantity: count, is_custom: false });
            }
        });

        // 整理臨時自訂造型
        customStyles.forEach(item => {
            if (item.count > 0) {
                subtotal += Number(item.price) * item.count;
                activeItems.push({ category: 'STYLE', item_name: item.name, unit_price: item.price, quantity: item.count, is_custom: true });
            }
        });

        // 整理卸甲
        const removalItem = menuItems.find(m => m.id === selectedRemovalId);
        if (removalItem) {
            subtotal += Number(removalItem.price);
            activeItems.push({ category: 'REMOVAL', item_name: removalItem.name, unit_price: removalItem.price, quantity: 1, is_custom: false });
        }

        const total = Math.max(0, subtotal - deposit - discount);

        return { subtotal, total, activeItems };
    }, [snapshot, itemsEdited, menuItems, selectedBaseId, selectedRemovalId, addonCounts, styleCounts, customStyles, deposit, discount]);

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
            if (!snapshot || itemsEdited) payload.items = checkoutData.activeItems;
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
            changeAddon: handleChangeAddon,
            cycleStyle: handleCycleStyle,
            addCustomStyle: handleAddCustomStyle,
            reset: handleReset,
            saveQuote: saveCalculatorQuote,
            refreshMenu: () => setLoadAttempt(attempt => attempt + 1)
        }
    };
};
