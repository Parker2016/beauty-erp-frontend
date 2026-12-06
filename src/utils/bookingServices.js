export const toggleBookingService = (selectedServices, service) => {
  if (selectedServices.some(item => item.id === service.id)) {
    return selectedServices.filter(item => item.id !== service.id);
  }
  if (selectedServices.length && selectedServices[0].category !== service.category) {
    return [service];
  }
  return [...selectedServices, service];
};
