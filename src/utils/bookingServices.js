export const getServiceGroup = (service) => service.is_addon || service.category === 'ADDON' ? 'ADDON' : service.category;

export const groupServiceItems = (services) => {
  const groups = new Map();
  for (const service of services) {
    const category = getServiceGroup(service);
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(service);
  }
  return groups;
};

export const toggleBookingService = (selectedServices, service) => {
  if (selectedServices.some(item => item.id === service.id)) {
    return selectedServices.filter(item => item.id !== service.id);
  }
  return [...selectedServices.filter(item => item.category !== service.category), service];
};
