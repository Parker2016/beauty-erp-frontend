export const toggleBookingService = (selectedServices, service) => {
  if (selectedServices.some(item => item.id === service.id)) {
    return selectedServices.filter(item => item.id !== service.id);
  }
  return [...selectedServices.filter(item => item.category !== service.category), service];
};
