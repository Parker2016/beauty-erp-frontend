// src/pages/BookingPage.jsx
import { useState, useRef } from 'react';
import { useBookingFlow } from '../hooks/useBookingFlow';
import { useLiffAuth } from '../hooks/useLiffAuth';
import { usePublicBookingNotice } from '../hooks/usePublicBookingNotice';
import { BookingNoticeModal } from '../components/modals/BookingNoticeModal';
import BookingShopMessage from '../components/booking/BookingShopMessage';
import { getBookingShopStatus } from '../utils/bookingShop';
import { addCalendarDays, addCalendarMonths, getTaipeiDate, isFutureTaipeiDate } from '../utils/taipeiDate';
import BookingContactStep from '../components/booking/BookingContactStep';
import BookingProviderStep from '../components/booking/BookingProviderStep';
import BookingServiceStep from '../components/booking/BookingServiceStep';
import BookingAddonStep from '../components/booking/BookingAddonStep';
import BookingCalendarStep from '../components/booking/BookingCalendarStep';
import BookingConfirmationStep from '../components/booking/BookingConfirmationStep';
import BookingSummary from '../components/booking/BookingSummary';

const BookingFlow = ({ shopId, onRetry }) => {
  const { liffUser, isLiffLoading, liffError, retryLiff } = useLiffAuth();
  const notice = usePublicBookingNotice(shopId);

  // 預約注意事項彈窗開關 (預設一進入頁面就彈出)
  const [showNoticeModal, setShowNoticeModal] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(() => addCalendarMonths(addCalendarDays(getTaipeiDate(), 1), 0));
  const [requestedDate, setRequestedDate] = useState(null);
  const [slotSelection, setSlotSelection] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);

  const {
    providers, providersError, services, isLoading, isServicesLoading, error, step,
    selectedProvider, selectedServices, selectedAddons,
    earliestBookingDate, monthStatus, isMonthLoading, monthError, selectedDate,
    availableSlots, isSlotsLoading, slotsError,
    submitCustomerData, selectProvider, toggleService, confirmServicesAndGoToAddons,
    toggleAddon, confirmAddonsAndGoToCalendar, submitBooking, resetFlow, goBack
  } = useBookingFlow({ shopId, calendarMonth: currentMonth, requestedDate });
  const shopStatus = getBookingShopStatus({ noticeStatus: notice.status, isLoading, providers, providersError });
  const selectedStartTime = slotSelection?.date === selectedDate ? slotSelection.startTime : '';
  const selectedSlot = availableSlots.find(slot => slot.start_time === selectedStartTime);
  const canSubmit = Boolean(selectedSlot && !isSubmitting);
  const hasExpiredSlot = step === 5 && slotSelection && slotSelection.date < earliestBookingDate;
  const bookingError = hasExpiredSlot ? '已過午夜 12:00，當日預約請直接傳送訊息給我們' : error;

  // 步驟 1：本地客戶表單暫存狀態
  const [localForm, setLocalForm] = useState({
    name: '',
    phone: '',
    email: null,
    birthday: '',
    memo: ''
  });

  const customerEmail = localForm.email ?? liffUser.email;

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setLocalForm(prev => ({ ...prev, [name]: value }));
  };

  const handleStep1Submit = (e) => {
    e.preventDefault();
    if (!localForm.name.trim() || !localForm.phone.trim()) {
      alert('請填寫姓名與電話！');
      return;
    }
    submitCustomerData({ ...localForm, email: customerEmail });
  };

  const selectDate = (date) => {
    if (date && !isFutureTaipeiDate(date)) return;
    setRequestedDate(date);
    setSlotSelection(null);
  };

  const selectSlot = (startTime) => {
    if (selectedDate && isFutureTaipeiDate(selectedDate)) {
      setSlotSelection({ date: selectedDate, startTime });
    }
  };

  const handleToggleService = (service) => {
    toggleService(service);
    selectDate(null);
  };

  const navigateMonth = (direction) => {
    setCurrentMonth(previous => addCalendarMonths(previous, direction));
    selectDate(null);
  };

  const focusToday = () => {
    setCurrentMonth(addCalendarMonths(getTaipeiDate(), 0));
    selectDate(null);
  };

  const openCalendarStep = () => {
    selectDate(null);
    confirmAddonsAndGoToCalendar();
  };

  const handleFinalSubmit = async () => {
    if (submitLock.current || !canSubmit) return;
    submitLock.current = true;
    setIsSubmitting(true);
    try {
      navigator.vibrate?.(50);
      await submitBooking(selectedSlot.start_time, liffUser);
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  };

  const handleResetFlow = () => {
    setCurrentMonth(addCalendarMonths(addCalendarDays(getTaipeiDate(), 1), 0));
    selectDate(null);
    resetFlow();
  };

  if (shopStatus === 'missing') return <BookingShopMessage status={shopStatus} />;
  if (shopStatus === 'empty' || shopStatus === 'unconfirmed') {
    return <BookingShopMessage status={shopStatus} onRetry={onRetry} />;
  }

  if (liffError) {
    return (
      <div className="min-h-screen flex flex-col justify-center items-center text-center px-5 bg-[#fcfbfa] space-y-3">
        <p role="alert" className="text-sm font-bold text-red-500">{liffError}</p>
        <button type="button" onClick={retryLiff} className="px-5 py-2.5 rounded-xl bg-[#8c7654] text-white text-xs font-bold">重試 LINE 登入</button>
      </div>
    );
  }

  if (shopStatus === 'loading' && step === 1) {
    return <div className="min-h-screen flex justify-center items-center text-[#8c7654] font-bold bg-[#fcfbfa]">沙龍行事曆同步中...</div>;
  }

  if (isLiffLoading) {
    return (
      <div className="min-h-screen flex flex-col justify-center items-center text-[#8c7654] font-bold bg-[#fcfbfa] space-y-3">
        <div className="w-8 h-8 border-4 border-[#8c7654] border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xs">正在安全驗證您的 LINE 身分...</p>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto min-h-screen bg-white relative pb-28 shadow-2xl text-left">

      {showNoticeModal && <BookingNoticeModal
        content={notice.content}
        onConfirm={() => setShowNoticeModal(false)}
      />}

      {isSubmitting && (
        <div role="status" className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex flex-col items-center justify-center text-white animate-fade-in px-6 select-none">
          <div className="bg-gray-900/90 p-6 rounded-2xl flex flex-col items-center space-y-3 shadow-2xl border border-white/10 max-w-xs text-center">
            <div className="w-9 h-9 border-3 border-white/30 border-t-white rounded-full animate-spin" />
            <p className="text-sm font-black tracking-wide">正在為您鎖定預約時段...</p>
            <p className="text-[11px] text-gray-300 font-medium leading-relaxed">請勿關閉或重新整理頁面，確保排班順序</p>
          </div>
        </div>
      )}

      <header className="bg-white p-5 text-center shadow-sm sticky top-0 z-10 flex items-center border-b border-gray-50">
        {step > 1 && step < 6 && (
          <button onClick={goBack} disabled={isSubmitting} className="absolute left-5 text-gray-400 hover:text-gray-700 transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 stroke-[2.5]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          </button>
        )}
        <h1 className="text-base font-black text-gray-800 flex-1 tracking-wider">Z. Studio 線上預約</h1>
        <span className="absolute right-5 text-[10px] font-mono bg-gray-100 text-gray-400 px-2 py-0.5 rounded-full">Step {step}/6</span>
      </header>

      {bookingError && step < 6 && (
        <div role="alert" className="m-4 p-4 bg-red-50 text-red-500 rounded-xl text-xs font-bold leading-relaxed border border-red-100/60 animate-shake">
          {bookingError}
        </div>
      )}

      <main className="p-5" inert={isSubmitting || showNoticeModal}>
        {step === 1 && (
          <BookingContactStep
            localForm={localForm}
            customerEmail={customerEmail}
            lineDisplayName={liffUser.lineDisplayName}
            onInputChange={handleInputChange}
            onSubmit={handleStep1Submit}
          />
        )}
        {step === 2 && (
          <BookingProviderStep providers={providers} isServicesLoading={isServicesLoading} onSelectProvider={selectProvider} />
        )}
        {step === 3 && selectedProvider && (
          <BookingServiceStep
            selectedProvider={selectedProvider}
            services={services}
            selectedServices={selectedServices}
            onToggle={handleToggleService}
            onContinue={confirmServicesAndGoToAddons}
          />
        )}
        {step === 4 && selectedServices.length > 0 && (
          <BookingAddonStep services={services} selectedAddons={selectedAddons} onToggle={toggleAddon} onContinue={openCalendarStep} />
        )}
        {step === 5 && selectedServices.length > 0 && (
          <BookingCalendarStep
            currentMonth={currentMonth}
            earliestBookingDate={earliestBookingDate}
            monthStatus={monthStatus}
            isMonthLoading={isMonthLoading}
            monthError={monthError}
            selectedDate={selectedDate}
            availableSlots={availableSlots}
            isSlotsLoading={isSlotsLoading}
            slotsError={slotsError}
            selectedStartTime={selectedStartTime}
            isSubmitting={isSubmitting}
            onNavigateMonth={navigateMonth}
            onToday={focusToday}
            onSelectDate={selectDate}
            onSelectSlot={selectSlot}
          />
        )}
        {step === 6 && <BookingConfirmationStep onReset={handleResetFlow} />}
      </main>

      {step === 5 && (
        <BookingSummary
          selectedServices={selectedServices}
          selectedAddons={selectedAddons}
          selectedDate={selectedDate}
          selectedSlot={selectedSlot}
          isSubmitting={isSubmitting}
          canSubmit={canSubmit}
          onSubmit={handleFinalSubmit}
        />
      )}
    </div>
  );
};

const BookingPage = ({ shopId }) => {
  const [attempt, setAttempt] = useState(0);
  return <BookingFlow key={`${shopId}:${attempt}`} shopId={shopId} onRetry={() => setAttempt(value => value + 1)} />;
};

export default BookingPage;
