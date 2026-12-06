export default function CalendarStatusBadge({ status }) {
  const mapping = {
    'CONFIRMED': 'bg-emerald-50 text-emerald-600 border-emerald-100',
    'PENDING': 'bg-amber-50 text-amber-600 border-amber-100',
    'COMPLETED': 'bg-blue-50 text-blue-600 border-blue-100',
    'CANCELLED': 'bg-gray-50 text-gray-400 border-gray-100',
  };
  const labelMapping = { 'CONFIRMED': '已確認', 'PENDING': '待確認', 'COMPLETED': '已完成', 'CANCELLED': '已取消' };
  return (
    <span className={`text-[9px] md:text-[10px] px-1.5 py-0.5 rounded-md font-bold border ${mapping[status] || mapping['PENDING']}`}>
      {labelMapping[status] || '待確認'}
    </span>
  );
}
