// LINE 暱稱備援解析器
export const getAppointmentLineName = (app) => {
  if (!app) return null;
  if (app.line_display_name) return app.line_display_name;
  if (app.customer?.line_display_name) return app.customer.line_display_name;
  if (app.memo) {
    const match = app.memo.match(/LINE 暱稱:\s*([^\n\r]+)/);
    if (match && match[1] && match[1].trim() !== '無') {
      return match[1].trim();
    }
  }
  return null;
};
