import { useState } from 'react';
import { useBookingNoticeSettings } from '../../hooks/useBookingNoticeSettings';
import { validateBookingNotice } from '../../utils/bookingNotice';
import { BookingNoticeConfirmation, BookingNoticeContent } from '../booking/BookingNoticeContent';
import BookingNoticeEditorFields from './BookingNoticeEditorFields';

export default function BookingNoticeSettings() {
  const { data, error, isLoading, pending, feedback, clearFeedback, reload, save, reset } = useBookingNoticeSettings();
  const [draft, setDraft] = useState(null);

  if (isLoading) return <p role="status" className="p-3 text-sm text-gray-600">載入預約注意事項中…</p>;
  if (error) return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">
      {error}
      <button type="button" onClick={reload} className="font-bold underline">重試</button>
    </div>
  );

  const { limits } = data;
  const content = draft ?? data.content;
  const { count, errors, content: normalized } = validateBookingNotice(content, limits);
  const fieldErrors = { ...errors, ...feedback?.fields };
  const changed = draft !== null && JSON.stringify(normalized) !== JSON.stringify(validateBookingNotice(data.content, limits).content);
  const invalid = Object.keys(errors).length > 0;

  const changeDraft = next => {
    setDraft(next);
    clearFeedback();
  };

  const saveDraft = async event => {
    event.preventDefault();
    if (!pending && changed && !invalid && await save(normalized)) setDraft(null);
  };

  const restore = async () => {
    if (pending || (!data.is_customized && !changed)) return;
    if (window.confirm('恢復系統預設會移除已發布的本店自訂文案，並清除未儲存的草稿。確定要恢復嗎？')
      && await reset()) setDraft(null);
  };

  return (
    <form onSubmit={saveDraft} className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-gray-700">
        <span className="rounded-full bg-gray-100 px-3 py-1">{data.is_customized ? '已自訂' : '使用系統預設'}</span>
        <output aria-label="已輸入字數" className={count > limits.max_length ? 'text-red-700' : 'text-gray-500'}>
          {count.toLocaleString('zh-TW')} / {limits.max_length.toLocaleString('zh-TW')} 字
        </output>
        {fieldErrors.content && <p role="alert" className="text-red-700">{fieldErrors.content}</p>}
      </div>
      <fieldset disabled={Boolean(pending)} className="min-w-0 space-y-4">
        <div className="grid gap-4 xl:grid-cols-2">
          <BookingNoticeEditorFields content={content} onChange={changeDraft} errors={fieldErrors} limits={limits} />
          <section aria-label="即時預覽" className="min-w-0 self-start xl:sticky xl:top-4">
            <h3 className="mb-2 text-sm font-bold text-gray-700">即時預覽</h3>
            <div className="mx-auto flex max-h-[min(88vh,38rem)] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-sm">
              <BookingNoticeContent content={content} />
              <BookingNoticeConfirmation />
            </div>
          </section>
        </div>
        {feedback && (
          <p role={feedback.error ? 'alert' : 'status'} className={feedback.error ? 'text-sm text-red-700' : 'text-sm text-emerald-700'}>
            {feedback.text}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={restore} disabled={Boolean(pending) || (!data.is_customized && !changed)}
            className="rounded-xl border border-gray-300 px-4 py-2 text-xs font-bold text-gray-700 disabled:opacity-50">
            {pending === 'reset' ? '恢復中…' : '恢復系統預設'}
          </button>
          <button type="submit" disabled={Boolean(pending) || !changed || invalid}
            className="rounded-xl bg-gray-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
            {pending === 'save' ? '儲存中…' : '儲存變更'}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
