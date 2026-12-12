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

export const getShiftPermissions = (user, managerProviderId = 'all') => {
  const { shopId, canAccessBackOffice, canManageShop, staffProviderId } = getAdminPermissions(user);
  const providerId = canManageShop ? managerProviderId : staffProviderId;

  return {
    shopId,
    providerId,
    canAccessShifts: canAccessBackOffice,
    canSwitchProvider: canManageShop,
    canWriteShifts: Boolean(providerId && providerId !== 'all')
  };
};

const staffAppointmentFields = Object.freeze(['status', 'start_time', 'final_price', 'payment_method', 'record']);
const managerAppointmentFields = Object.freeze([...staffAppointmentFields, 'memo', 'service_ids']);
const noAppointmentFields = Object.freeze([]);

export const getAppointmentEditableFields = (user, appointment) => {
  const { shopId, canManageShop, staffProviderId } = getAdminPermissions(user);
  if (!shopId || appointment?.shop_id !== shopId || !appointment.provider_id) return noAppointmentFields;
  if (canManageShop) return managerAppointmentFields;
  return appointment.provider_id === staffProviderId ? staffAppointmentFields : noAppointmentFields;
};

export const canEditCalendarAppointment = (user, appointment) => {
  const { canManageShop, staffProviderId } = getAdminPermissions(user);
  if (appointment?.kind === 'busy' || !Number.isInteger(appointment?.id) || appointment.id <= 0) return false;
  return canManageShop || (
    Boolean(staffProviderId) && appointment.kind === 'appointment' &&
    appointment.can_edit === true && appointment.provider_id === staffProviderId
  );
};
