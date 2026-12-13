// src/routes/AppRoutes.jsx
import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import BookingShopMessage from '../components/booking/BookingShopMessage';
import { ProtectedRoute } from './ProtectedRoute';
import { useAuth } from '../hooks/useAuth';
import { defaultBookingShopId, parseBookingShopId } from '../utils/bookingShop';

const BookingPage = lazy(() => import('../pages/BookingPage'));
const LoginPage = lazy(() => import('../pages/LoginPage'));
const AdminDashboard = lazy(() => import('../pages/AdminDashboard'));

function ShopBookingRoute() {
  const { shopId: routeShopId } = useParams();
  const shopId = parseBookingShopId(routeShopId);
  return shopId ? <BookingPage key={shopId} shopId={shopId} /> : <BookingShopMessage status="missing" />;
}

export const AppRoutes = () => {
  const { isAuthenticated, user } = useAuth();

  return (
    <Suspense fallback={
      <div role="status" className="flex h-screen items-center justify-center bg-gray-50">
        <div className="text-center text-sm font-medium text-gray-400 animate-pulse">載入頁面中...</div>
      </div>
    }>
      <Routes>
        {/* ================================================================= */}
        {/* 1. 顧客預約頁 (公開路由：LINE 打開或普通用戶造訪的預設首頁)       */}
        {/* ================================================================= */}
        <Route path="/" element={<BookingPage shopId={defaultBookingShopId} />} />
        <Route path="/appointment/:shopId" element={<ShopBookingRoute />} />
        <Route path="/appointment/*" element={<BookingShopMessage status="missing" />} />

        {/* ================================================================= */}
        {/* 2. 工作人員登入頁                                                 */}
        {/* ================================================================= */}
        <Route
          path="/login"
          element={
            isAuthenticated && user
              ? <Navigate to={`/admin/${user.shop_id}`} replace />
              : <LoginPage />
          }
        />

        {/* ================================================================= */}
        {/* 3. 業主後台受保護路由 (網址為 /admin/:shopId)                       */}
        {/* ================================================================= */}
        <Route element={<ProtectedRoute />}>
          {/* 當店長直接輸入 /admin 時，自動導向他專屬的分店網址 /admin/1 */}
          <Route
            path="/admin"
            element={
              isAuthenticated && user
                ? <Navigate to={`/admin/${user.shop_id}`} replace />
                : <Navigate to="/login" replace />
            }
          />

          {/* 核心後台 (對應你的 AdminDashboard) */}
          <Route path="/admin/:shopId/*" element={<AdminDashboard />} />
        </Route>

        {/* ================================================================= */}
        {/* 4. 通用降級導向：找不到網址時回首頁                              */}
        {/* ================================================================= */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
};
