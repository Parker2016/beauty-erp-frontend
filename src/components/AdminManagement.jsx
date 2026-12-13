// src/components/AdminManagement.jsx
import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { getAdminPermissions } from '../utils/adminPermissions';
import AppointmentWithRecordEditor from './AppointmentWithRecordEditor';
import PendingAppointmentBadge from './PendingAppointmentBadge';
import ServiceManagement from './ServiceManagement';
import ProviderManagement from './ProviderManagement';
import DesignPriceSettings from './settings/DesignPriceSettings'; 
import ReplyTemplateSettings from './settings/ReplyTemplateSettings';
import BookingNoticeSettings from './settings/BookingNoticeSettings';

const AdminManagement = ({ pendingCount, refreshPendingCount }) => {
  const { user } = useAuth();
  const { canAccessBackOffice, canManageShop, shopId } = getAdminPermissions(user);
  const [selectedTab, setActiveTab] = useState('appointments');
  const activeTab = canManageShop || selectedTab === 'design_prices' ? selectedTab : 'appointments';

  const selectTab = (tab) => {
    if (tab === activeTab) return;
    setActiveTab(tab);
    refreshPendingCount();
  };

  if (!canAccessBackOffice) return null;

  return (
    <div className="bg-white border border-gray-100 rounded-2xl md:rounded-3xl p-4 md:p-6 shadow-sm min-h-[600px] text-left">
      
      <div className="border-b border-gray-100 pb-4 mb-6">
        <h2 className="text-lg md:text-xl font-black text-gray-900">後台資料管理</h2>
        <p className="text-xs text-gray-400 mt-1">{canManageShop ? '管理店內人員、上架服務品項以及審查客製化服務紀錄' : '管理本人預約的施作紀錄與查看店內設計價目'}</p>
      </div>

      <div className="flex space-x-2 bg-gray-50 p-1.5 rounded-xl w-full overflow-x-auto whitespace-nowrap mb-6 scrollbar-none">
        <button 
          onClick={() => selectTab('appointments')}
          className={`relative px-4 py-2 rounded-lg font-bold text-xs transition-all shrink-0 ${pendingCount > 0 ? 'pr-11' : ''} ${activeTab === 'appointments' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
        >
          預約單與服務紀錄
          <PendingAppointmentBadge count={pendingCount} className="right-2 top-1" />
        </button>
        {canManageShop && <button
          onClick={() => selectTab('providers')}
          className={`px-4 py-2 rounded-lg font-bold text-xs transition-all shrink-0 ${activeTab === 'providers' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
        >
          人員管理
        </button>}
        {canManageShop && <button
          onClick={() => selectTab('services')}
          className={`px-4 py-2 rounded-lg font-bold text-xs transition-all shrink-0 ${activeTab === 'services' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
        >
          服務品項上架
        </button>}
        <button 
          onClick={() => selectTab('design_prices')}
          className={`px-4 py-2 rounded-lg font-bold text-xs transition-all shrink-0 ${activeTab === 'design_prices' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
        >
          {canManageShop ? '設計款價目設定' : '設計款價目'}
        </button>
        {canManageShop && <button
          type="button"
          onClick={() => selectTab('reply_templates')}
          className={`px-4 py-2 rounded-lg font-bold text-xs transition-all shrink-0 ${activeTab === 'reply_templates' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
        >
          回覆範本
        </button>}
        {canManageShop && <button
          type="button"
          onClick={() => selectTab('booking_notice')}
          className={`px-4 py-2 rounded-lg font-bold text-xs transition-all shrink-0 ${activeTab === 'booking_notice' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
        >
          預約注意事項
        </button>}
      </div>

      {/* 分流渲染區塊 */}
      <div className="mt-4">
        {activeTab === 'appointments' && <AppointmentWithRecordEditor pendingCount={pendingCount} refreshPendingCount={refreshPendingCount} />}
        {canManageShop && activeTab === 'providers' && <ProviderManagement shopId={shopId} />}
        {canManageShop && activeTab === 'services' && <ServiceManagement />}
        {activeTab === 'design_prices' && <DesignPriceSettings canManageShop={canManageShop} />}
        {canManageShop && activeTab === 'reply_templates' && <ReplyTemplateSettings />}
        {canManageShop && activeTab === 'booking_notice' && <BookingNoticeSettings key={`${shopId}:${user.id}`} />}
      </div>
    </div>
  );
};

export default AdminManagement;
