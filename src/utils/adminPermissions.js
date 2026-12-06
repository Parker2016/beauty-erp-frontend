export const getAdminPermissions = (user) => {
  const shopId = user?.shop_id ?? null;
  const canManageShop = Boolean(shopId && user.role === 'MANAGER');
  const staffProviderId = shopId && user.role === 'STAFF' ? user.provider_id || null : null;

  return {
    shopId,
    canAccessBackOffice: canManageShop || Boolean(staffProviderId),
    canManageShop,
    staffProviderId
  };
};
