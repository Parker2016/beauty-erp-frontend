import { bookingShopMessages } from '../../utils/bookingShop';

export default function BookingShopMessage({ status, onRetry }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#fcfbfa] px-5 text-center">
      <p role="alert" className="text-sm font-bold text-gray-800">{bookingShopMessages[status]}</p>
      {onRetry && <button type="button" onClick={onRetry} className="rounded-xl bg-[#8c7654] px-5 py-2.5 text-xs font-bold text-white">重試</button>}
    </div>
  );
}
