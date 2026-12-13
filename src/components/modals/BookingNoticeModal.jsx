import { useId, useState } from 'react';
import { BookingNoticeConfirmation, BookingNoticeContent } from '../booking/BookingNoticeContent';
import { defaultBookingNotice } from '../../utils/bookingNotice';

export const BookingNoticeModal = ({ content, onConfirm }) => {
  const titleId = useId();
  const [displayContent] = useState(() => content ?? defaultBookingNotice);
  const [isAgreed, setIsAgreed] = useState(false);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm transition-opacity sm:items-center sm:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl animate-in fade-in slide-in-from-bottom duration-200 sm:rounded-3xl">
        <BookingNoticeContent content={displayContent} titleId={titleId} />
        <BookingNoticeConfirmation agreed={isAgreed} onAgreementChange={setIsAgreed} onConfirm={onConfirm} />
      </div>
    </div>
  );
};
