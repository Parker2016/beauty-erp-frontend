const PendingAppointmentBadge = ({ count = 0, className = '' }) => {
  if (count === 0) return null;

  return (
    <span
      role="img"
      aria-label={`待確認預約 ${count} 筆`}
      className={`pointer-events-none absolute inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white ${className}`}
    >
      {count >= 100 ? '99+' : count}
    </span>
  );
};

export default PendingAppointmentBadge;
