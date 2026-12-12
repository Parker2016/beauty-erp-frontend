import { getServiceGroup } from './bookingServices.js';

const serviceGroupTitles = new Map([
  ['HAND', '手部美甲'],
  ['FOOT', '足部美甲'],
  ['PURE_REMOVAL', '純保養／純卸甲'],
  ['EAR', '采耳'],
  ['ADDON', '加購項目'],
]);

export const getServiceCategoryLabel = (service) => serviceGroupTitles.get(getServiceGroup(service)) ?? null;

export const getServiceSections = (servicesByGroup) => {
  const sections = [];
  for (const [category, title] of serviceGroupTitles) {
    const items = servicesByGroup.get(category);
    if (items?.length) sections.push({ category, title, items });
  }
  for (const [category, items] of servicesByGroup) {
    if (!serviceGroupTitles.has(category) && items.length) {
      sections.push({ category, title: category ? `其他分類（${category}）` : '其他分類', items });
    }
  }
  return sections;
};

export const getServiceMoveBounds = (group, id) => {
  const index = group.findIndex(service => service.id === id);
  return { canMoveUp: index > 0, canMoveDown: index >= 0 && index < group.length - 1 };
};

export const buildServiceReorderItems = (group, id, direction) => {
  const index = group.findIndex(service => service.id === id);
  const target = index + direction;
  if (index < 0 || Math.abs(direction) !== 1 || target < 0 || target >= group.length) return [];

  const reordered = [...group];
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
  return reordered.flatMap((service, position) => {
    const sort_order = position + 1;
    return service.sort_order === sort_order ? [] : [{ id: service.id, sort_order }];
  });
};

export const startServiceReorder = (items, lock, saveOrder, loadServices) => {
  if (lock.current || items.length === 0) return null;
  lock.current = true;

  const saveAndReload = async () => {
    try {
      await saveOrder(items);
      return await loadServices();
    } finally {
      lock.current = false;
    }
  };
  return saveAndReload();
};
