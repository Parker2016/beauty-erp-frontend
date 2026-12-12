import { getAppointmentStatus } from '../../utils/appointmentStatus';

export default function CalendarStatusBadge({ status }) {
  const { label, className } = getAppointmentStatus(status);
  return (
    <span className={`inline-block whitespace-nowrap text-[9px] md:text-[10px] px-1.5 py-0.5 rounded-md font-bold border ${className}`}>
      {label}
    </span>
  );
}
