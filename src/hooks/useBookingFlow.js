// src/hooks/useBookingFlow.js
import { useState, useEffect, useMemo, useRef } from 'react';
import { bookingService } from '../services/booking';
import { toggleBookingService } from '../utils/bookingServices';
import { getApiErrorMessage } from '../utils/error';
import {
  formatDateKey, getMillisecondsUntilTaipeiMidnight, getTaipeiDate, getTaipeiTomorrowKey, isFutureTaipeiDate
} from '../utils/taipeiDate';

const emptyStatus = {};
const emptySlots = [];
const emptyCustomer = { name: '', phone: '', email: '', birthday: '', memo: '' };

export const useBookingFlow = ({ shopId, calendarMonth, requestedDate }) => {
  const [providers, setProviders] = useState([]);
  const [services, setServices] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isServicesLoading, setIsServicesLoading] = useState(false);
  const [providersError, setProvidersError] = useState(null);
  const [error, setError] = useState(null);
  const [monthResult, setMonthResult] = useState(null);
  const [dayResult, setDayResult] = useState(null);
  const [earliestBookingDate, setEarliestBookingDate] = useState(getTaipeiTomorrowKey);
  const servicesRequest = useRef(null);
  const bookingRequest = useRef(null);

  const [step, setStep] = useState(1);
  const [customerData, setCustomerData] = useState(emptyCustomer);
  const [selectedProvider, setSelectedProvider] = useState(null);
  const [selectedServices, setSelectedServices] = useState([]);
  const [selectedAddons, setSelectedAddons] = useState([]);

  useEffect(() => {
    const controller = new AbortController();
    const fetchProviders = async () => {
      try {
        const data = await bookingService.getProviders(shopId, controller.signal);
        if (!Array.isArray(data)) throw new Error('人員資料格式錯誤。');
        if (!controller.signal.aborted) setProviders(data);
      } catch (err) {
        if (!controller.signal.aborted) setProvidersError(getApiErrorMessage(err, '無法載入人員資料，請稍後再試。'));
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    };
    fetchProviders();
    return () => controller.abort();
  }, [shopId]);

  useEffect(() => () => {
    servicesRequest.current?.abort();
    bookingRequest.current?.abort();
  }, [shopId]);

  useEffect(() => {
    let midnightTimer;
    const refreshBookingDate = () => {
      clearTimeout(midnightTimer);
      const now = new Date();
      setEarliestBookingDate(getTaipeiTomorrowKey(now));
      midnightTimer = setTimeout(refreshBookingDate, getMillisecondsUntilTaipeiMidnight(now));
    };

    midnightTimer = setTimeout(refreshBookingDate, 0);
    document.addEventListener('visibilitychange', refreshBookingDate);
    return () => {
      clearTimeout(midnightTimer);
      document.removeEventListener('visibilitychange', refreshBookingDate);
    };
  }, []);

  const providerId = selectedProvider?.id;
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth() + 1;
  const monthQuery = useMemo(() => step === 5 && providerId && selectedServices.length ? {
    providerId,
    year,
    month,
    serviceIds: selectedServices.map(service => service.id),
    addonIds: selectedAddons.map(addon => addon.id)
  } : null, [step, providerId, year, month, selectedServices, selectedAddons]);

  useEffect(() => {
    if (!monthQuery) return;
    const controller = new AbortController();
    const fetchMonth = async () => {
      const { providerId, year, month, serviceIds, addonIds } = monthQuery;
      try {
        const data = await bookingService.getMonthAvailability(shopId, providerId, year, month, serviceIds, addonIds, controller.signal);
        if (!data?.month_status || typeof data.month_status !== 'object') throw new Error('月空檔格式錯誤。');
        if (!controller.signal.aborted) {
          setEarliestBookingDate(getTaipeiTomorrowKey());
          setMonthResult({ query: monthQuery, data });
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setMonthResult({ query: monthQuery, error: getApiErrorMessage(err, '無法載入整月空檔，請稍後再試。') });
        }
      }
    };
    fetchMonth();
    return () => controller.abort();
  }, [monthQuery, shopId]);

  const currentMonthResult = monthResult?.query === monthQuery ? monthResult : null;
  const rawMonthStatus = currentMonthResult?.data?.month_status ?? emptyStatus;
  const monthStatus = useMemo(() => Object.fromEntries(
    Object.entries(rawMonthStatus).filter(([date]) => date >= earliestBookingDate)
  ), [rawMonthStatus, earliestBookingDate]);

  const candidateDate = requestedDate && requestedDate >= earliestBookingDate
    ? requestedDate
    : Object.keys(monthStatus).sort().find(date => monthStatus[date] === 'AVAILABLE');
  const selectedDate = monthStatus[candidateDate] === 'AVAILABLE' ? candidateDate : null;
  const dayQuery = useMemo(() => monthQuery && selectedDate ? { monthQuery, date: selectedDate } : null, [monthQuery, selectedDate]);

  useEffect(() => {
    if (!dayQuery) return;
    const controller = new AbortController();
    const fetchSlots = async () => {
      const { providerId, serviceIds, addonIds } = dayQuery.monthQuery;
      try {
        const data = await bookingService.getAvailableSlots(shopId, providerId, serviceIds, dayQuery.date, addonIds, controller.signal);
        const slots = data.filter(slot => typeof slot?.start_time === 'string'
          && /(?:Z|[+-]\d{2}:\d{2})$/i.test(slot.start_time) && Number.isFinite(Date.parse(slot.start_time))
          && formatDateKey(getTaipeiDate(new Date(slot.start_time))) >= dayQuery.date);
        if (!controller.signal.aborted) setDayResult({ query: dayQuery, slots });
      } catch (err) {
        if (!controller.signal.aborted) {
          setDayResult({ query: dayQuery, error: getApiErrorMessage(err, '無法載入當日空檔，請更換日期或稍後再試。') });
        }
      }
    };
    fetchSlots();
    return () => controller.abort();
  }, [dayQuery, shopId]);

  const currentDayResult = dayResult?.query === dayQuery ? dayResult : null;
  const availableSlots = currentDayResult?.slots ?? emptySlots;

  const submitCustomerData = (data) => {
    setCustomerData(data);
    setStep(2);
    setError(null);
  };

  const selectProvider = async (provider) => {
    servicesRequest.current?.abort();
    const controller = new AbortController();
    servicesRequest.current = controller;
    setSelectedProvider(provider);
    setIsServicesLoading(true);
    setError(null);
    try {
      const data = await bookingService.getServicesByProvider(shopId, provider.id, controller.signal);
      if (controller.signal.aborted) return;
      setServices(data);
      setSelectedServices([]);
      setSelectedAddons([]);
      setStep(3);
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(getApiErrorMessage(err, '無法載入該美甲師的服務項目，請換人試試或稍後再試。'));
      }
    } finally {
      if (!controller.signal.aborted) {
        servicesRequest.current = null;
        setIsServicesLoading(false);
      }
    }
  };

  const toggleService = (serviceItem) => {
    setSelectedServices(previous => toggleBookingService(previous, serviceItem));
  };

  const confirmServicesAndGoToAddons = () => {
    if (selectedServices.length === 0) {
      setError('請至少選擇一項主服務造型項目。');
      return;
    }
    setStep(4);
    setError(null);
    setSelectedAddons([]);
  };

  const toggleAddon = (addonItem) => {
    setSelectedAddons(prev => {
      const isExist = prev.some(item => item.id === addonItem.id);
      return isExist ? prev.filter(item => item.id !== addonItem.id) : [...prev, addonItem];
    });
  };

  const confirmAddonsAndGoToCalendar = () => {
    setStep(5);
    setError(null);
  };

  const submitBooking = async (startTime, liffUser) => {
    if (bookingRequest.current || !selectedDate || !availableSlots.some(slot => slot.start_time === startTime)) return false;
    const now = new Date();
    if (!isFutureTaipeiDate(selectedDate, now)) {
      setEarliestBookingDate(getTaipeiTomorrowKey(now));
      return false;
    }

    const lineUid = typeof liffUser?.lineUid === 'string' ? liffUser.lineUid.trim() : '';
    if (!liffUser?.isLoggedIn || !lineUid) {
      setError('無法確認 LINE 身分，請重新整理頁面並登入 LINE 後再送出預約。');
      return false;
    }

    setError(null);
    const controller = new AbortController();
    bookingRequest.current = controller;
    try {
      const lineDisplayName = liffUser.lineDisplayName || liffUser.name || '無';
      const payload = {
        provider_id: providerId,
        service_ids: selectedServices.map(service => service.id),
        addon_ids: selectedAddons.map(addon => addon.id),
        line_uid: lineUid,
        line_display_name: lineDisplayName === '無' ? '' : lineDisplayName,
        customer_name: customerData.name,
        customer_phone: customerData.phone,
        customer_email: customerData.email || '',
        start_time: startTime,
        memo: `[客戶聯絡資料]\n姓名: ${customerData.name}\nLINE 暱稱: ${lineDisplayName}\n電話: ${customerData.phone}\nEmail: ${customerData.email || '無'}\n生日: ${customerData.birthday || '未填'}\n\n[客人客製備註]\n${customerData.memo || '無'}`
      };

      await bookingService.createAppointment(shopId, payload, controller.signal);
      if (controller.signal.aborted) return false;
      setStep(6);
      return true;
    } catch (err) {
      if (!controller.signal.aborted) setError(getApiErrorMessage(err, '預約失敗，請稍後再試。'));
      return false;
    } finally {
      if (bookingRequest.current === controller) bookingRequest.current = null;
    }
  };

  const goBack = () => {
    if (step === 2) {
      servicesRequest.current?.abort();
      servicesRequest.current = null;
      setIsServicesLoading(false);
    }
    setStep(previous => previous - 1);
    setError(null);
  };

  const resetFlow = () => {
    setStep(1);
    setCustomerData(emptyCustomer);
    setSelectedProvider(null);
    setSelectedServices([]);
    setSelectedAddons([]);
    setError(null);
  };

  return {
    providers,
    providersError,
    services,
    isLoading,
    isServicesLoading,
    error,
    step,
    selectedProvider,
    selectedServices,
    selectedAddons,
    earliestBookingDate,
    monthStatus,
    isMonthLoading: Boolean(monthQuery && !currentMonthResult),
    monthError: currentMonthResult?.error,
    selectedDate,
    availableSlots,
    isSlotsLoading: Boolean(dayQuery && !currentDayResult),
    slotsError: currentDayResult?.error,
    submitCustomerData,
    selectProvider,
    toggleService,
    confirmServicesAndGoToAddons,
    toggleAddon,
    confirmAddonsAndGoToCalendar,
    submitBooking,
    resetFlow,
    goBack
  };
};
