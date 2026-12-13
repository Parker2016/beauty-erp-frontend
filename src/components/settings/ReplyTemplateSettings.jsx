import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useReplyTemplates } from '../../hooks/useReplyTemplates';
import {
  getAppointmentReplyValues, getUnknownReplyVariables, insertReplyVariable,
  normalizeReplyContent, renderReplyTemplate,
} from '../../utils/appointmentReply';
import { getApiErrorMessage } from '../../utils/error';
import { replyTemplates } from '../../utils/replyTemplates';

const sampleValues = getAppointmentReplyValues({
  customer: { name: '林小姐' },
  provider_name: '小安',
  services: [{ name: '手部單色' }],
  addons: [{ name: '延甲' }],
  final_price: 1280,
  memo: '[客人客製備註]\n希望保留短方形。',
}, '2030-02-15T13:30', { shopName: '範例工作室' });

function ReplyTemplateEditor({ scopeKey, template, pendingKey }) {
  const inputId = useId();
  const textarea = useRef(null);
  const [draft, setDraft] = useState(null);
  const [message, setMessage] = useState(null);
  const content = draft?.content ?? template.content;
  const normalized = normalizeReplyContent(content);
  const charCount = [...normalized].length;
  const unknownVariables = getUnknownReplyVariables(normalized, template.variables);
  const hasChanges = normalized !== template.content;
  const tooLong = charCount > template.max_length;
  const containsNul = normalized.includes('\0');
  const invalid = !normalized.trim() || tooLong || containsNul || unknownVariables.length > 0;
  const writing = pendingKey === template.template_key;
  const preview = renderReplyTemplate(normalized, sampleValues, template.variables);

  useLayoutEffect(() => {
    if (draft?.caret == null) return;
    textarea.current.focus();
    textarea.current.setSelectionRange(draft.caret, draft.caret);
  }, [draft]);

  const insertVariable = (key) => {
    const input = textarea.current;
    setDraft(insertReplyVariable(input.value, key, input.selectionStart, input.selectionEnd));
    setMessage(null);
  };

  const writeTemplate = async (write, successMessage, errorMessage) => {
    setMessage(null);
    try {
      if (await write()) {
        setDraft(null);
        setMessage({ text: successMessage });
      }
    } catch (error) {
      setMessage({ error: true, text: getApiErrorMessage(error, errorMessage) });
    }
  };

  const save = (event) => {
    event.preventDefault();
    if (pendingKey || invalid || !hasChanges) return;
    void writeTemplate(
      () => replyTemplates.save(scopeKey, template.template_key, normalized),
      '已儲存回覆範本。', '無法儲存回覆範本，請再試一次。',
    );
  };

  const reset = () => {
    if (pendingKey || !window.confirm('恢復系統預設會刪除本店的客製文案，並放棄此範本未儲存的草稿。確定要恢復嗎？')) return;
    void writeTemplate(
      () => replyTemplates.reset(scopeKey, template.template_key),
      '已恢復系統預設。', '無法恢復系統預設，請再試一次。',
    );
  };

  return (
    <form onSubmit={save} className="space-y-4 rounded-2xl border border-gray-200 p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-black text-gray-900">{template.label}</h3>
        <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-700">
          {template.is_customized ? '已自訂' : '使用系統預設'}
        </span>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <div className="flex justify-between gap-2 text-xs font-bold">
            <label htmlFor={inputId} className="text-gray-700">範本文案</label>
            <span id={inputId + '-count'} className={tooLong ? 'text-red-700' : 'text-gray-500'}>
              {charCount.toLocaleString('zh-TW')} / {template.max_length.toLocaleString('zh-TW')} 字
            </span>
          </div>
          <textarea
            id={inputId}
            ref={textarea}
            value={content}
            onChange={(event) => {
              setDraft({ content: event.target.value });
              setMessage(null);
            }}
            rows={11}
            readOnly={writing}
            aria-describedby={inputId + '-count'}
            aria-invalid={tooLong || containsNul || unknownVariables.length > 0}
            className="block w-full min-w-0 resize-y rounded-xl border border-gray-300 p-3 text-base leading-relaxed text-gray-900 md:text-sm"
          />
          <div className="flex flex-wrap gap-2" role="group" aria-label="插入變數">
            {Object.entries(template.variables).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => insertVariable(key)}
                disabled={writing}
                className="rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-200 disabled:opacity-50"
              >
                插入{label}
              </button>
            ))}
          </div>
          {unknownVariables.length > 0 && (
            <p role="status" className="break-words text-xs font-bold text-red-700">
              請修正未知變數 {unknownVariables.map(key => '{{' + key + '}}').join('、')}
            </p>
          )}
          {containsNul && <p role="status" className="text-xs font-bold text-red-700">文案含有無效字元。</p>}
        </div>
        <div className="min-w-0 space-y-2">
          <h4 className="text-xs font-bold text-gray-700">即時預覽（範例預約）</h4>
          <div className="min-h-32 whitespace-pre-wrap break-words rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm leading-relaxed text-gray-800">
            {preview}
          </div>
        </div>
      </div>
      {message && (
        <p role={message.error ? 'alert' : 'status'} className={message.error ? 'text-sm text-red-700' : 'text-sm text-emerald-700'}>
          {message.text}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={reset}
          disabled={Boolean(pendingKey) || (!template.is_customized && !hasChanges)}
          className="rounded-xl border border-gray-300 px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
        >
          恢復系統預設
        </button>
        <button
          type="submit"
          disabled={Boolean(pendingKey) || invalid || !hasChanges}
          className="rounded-xl bg-gray-900 px-4 py-2 text-xs font-bold text-white hover:bg-gray-700 disabled:opacity-50"
        >
          {writing ? '處理中…' : '儲存變更'}
        </button>
      </div>
    </form>
  );
}

export default function ReplyTemplateSettings() {
  const { scopeKey, templates, isLoading, error, pendingKey } = useReplyTemplates();

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {getApiErrorMessage(error, '無法載入回覆範本，請再試一次。')}
          <button type="button" onClick={replyTemplates.reload} disabled={isLoading} className="font-bold underline disabled:opacity-50">
            {isLoading ? '重新載入中…' : '重試'}
          </button>
        </div>
      )}
      {!templates.length && !error && <p role="status" className="p-3 text-sm text-gray-600">載入回覆範本中…</p>}
      {templates.map(template => (
        <ReplyTemplateEditor
          key={scopeKey + ':' + template.template_key}
          scopeKey={scopeKey}
          template={template}
          pendingKey={pendingKey}
        />
      ))}
    </div>
  );
}
