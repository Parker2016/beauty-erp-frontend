const textStyles = {
  strong: 'font-bold text-gray-800',
  alert: 'font-bold text-red-500',
  underline: 'font-bold text-gray-900 underline',
  warning: 'font-medium text-red-500',
  muted: 'text-gray-500',
  muted_strong: 'font-bold text-gray-500',
};

function NoticeText({ segments }) {
  return segments.map((segment, index) => (
    <span key={index} className={textStyles[segment.style]}>{segment.text}</span>
  ));
}

export function BookingNoticeContent({ content, titleId }) {
  return (
    <>
      <header className="shrink-0 border-b border-gray-100 px-6 pb-3 pt-5 text-center">
        <h3 id={titleId} className="text-lg font-bold tracking-wide text-gray-800 [overflow-wrap:anywhere]">
          {content.title}
        </h3>
      </header>
      <div tabIndex={0} aria-label="預約注意事項內容" className="min-h-0 overflow-y-auto space-y-6 p-6 font-sans text-sm leading-relaxed text-gray-700">
        {content.sections.map((section, index) => {
          const accent = section.tone === 'accent';
          return (
            <section
              key={index}
              className={`space-y-3 rounded-2xl border p-4 text-xs [overflow-wrap:anywhere] ${accent ? 'border-[#FFE4E4] bg-[#FFF8F8]' : 'border-gray-100 bg-gray-50'}`}
            >
              <h4 className={`!mt-0 -mb-1 flex items-start gap-1.5 text-base font-bold ${accent ? 'text-[#D88A8A]' : 'text-gray-800'}`}>
                <span aria-hidden="true">{String.fromCodePoint(0x2460 + index)}</span>
                <span className="min-w-0">{section.title}</span>
              </h4>
              {section.blocks.map((block, blockIndex) => {
                if (block.type === 'list') {
                  return (
                    <ul key={blockIndex} className="space-y-2">
                      {block.items.map((item, itemIndex) => (
                        <li key={itemIndex} className="flex items-start gap-1.5">
                          <span aria-hidden="true" className={accent ? 'text-[#D88A8A]' : 'text-gray-500'}>⸝⋆</span>
                          <div className="min-w-0 whitespace-pre-wrap"><NoticeText segments={item} /></div>
                        </li>
                      ))}
                    </ul>
                  );
                }
                return (
                  <p key={blockIndex} className={`whitespace-pre-wrap ${block.type === 'callout'
                    ? 'font-medium leading-relaxed text-red-500'
                    : `text-gray-600 ${accent ? '' : 'leading-normal'}`}`}>
                    <NoticeText segments={block.segments} />
                  </p>
                );
              })}
            </section>
          );
        })}
      </div>
    </>
  );
}

export function BookingNoticeConfirmation({ agreed = false, onAgreementChange, onConfirm }) {
  return (
    <footer className="shrink-0 space-y-3 border-t border-gray-100 bg-white p-5">
      <label className="flex cursor-pointer select-none items-center gap-2.5 px-1">
        <input
          type="checkbox"
          checked={agreed}
          disabled={!onAgreementChange}
          onChange={event => onAgreementChange?.(event.target.checked)}
          className="h-4 w-4 shrink-0 rounded border-gray-300 text-[#D88A8A] focus:ring-[#D88A8A]"
        />
        <span className="text-xs font-medium text-gray-700 sm:text-sm">我已詳閱並同意以上預約注意事項與規範</span>
      </label>
      <button
        type="button"
        disabled={!agreed || !onConfirm}
        onClick={onConfirm}
        className={`w-full rounded-2xl px-4 py-3.5 text-xs font-bold tracking-wide transition duration-200 sm:text-sm ${agreed && onConfirm
          ? 'bg-[#D88A8A] text-white shadow-md hover:bg-[#c67676] active:scale-[0.99]'
          : 'cursor-not-allowed bg-gray-200 text-gray-400'}`}
      >
        預約前請詳閱注意事項，送出預約即視同同意相關規範
      </button>
    </footer>
  );
}
