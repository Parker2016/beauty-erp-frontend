import { bookingNoticeStyles } from '../../utils/bookingNotice';

const inputClass = 'block w-full min-w-0 rounded-lg border border-gray-300 bg-white p-2 text-base md:text-sm';
const controlClass = 'rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-40';
const blockLabels = { paragraph: '段落', list: '條列', callout: '醒目提醒' };
const newSegment = () => ({ text: '' });

function FieldError({ message }) {
  return message && <span className="block text-xs font-semibold text-red-700">{message}</span>;
}

function TextField({ label, value, onChange, error, multiline = false }) {
  const props = {
    value, onChange: event => onChange(event.target.value),
    className: inputClass, 'aria-invalid': Boolean(error),
  };
  return (
    <label className="block space-y-1 text-xs font-bold text-gray-700">
      <span>{label}</span>
      {multiline ? <textarea {...props} rows={2} /> : <input type="text" {...props} />}
      <FieldError message={error} />
    </label>
  );
}

function SelectField({ label, value, options, onChange, error }) {
  return (
    <label className="block space-y-1 text-xs font-bold text-gray-700">
      <span>{label}</span>
      <select
        value={value} onChange={event => onChange(event.target.value)}
        className={inputClass} aria-invalid={Boolean(error)}
      >
        {Object.entries(options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <FieldError message={error} />
    </label>
  );
}

function EditableList({ items, label, max = Infinity, onChange, add, children, error }) {
  const move = (index, offset) => {
    const reordered = items.slice();
    const destination = index + offset;
    [reordered[destination], reordered[index]] = [reordered[index], reordered[destination]];
    onChange(reordered);
  };

  return (
    <div className="min-w-0 space-y-2">
      <FieldError message={error} />
      {items.map((item, index) => (
        <div key={index} className="space-y-2 rounded-xl border border-gray-200 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-gray-700">{label} {index + 1}</span>
            <div className="flex flex-wrap gap-1">
              <button type="button" aria-label={`${label} ${index + 1} 上移`} className={controlClass}
                disabled={index === 0} onClick={() => move(index, -1)}>上移</button>
              <button type="button" aria-label={`${label} ${index + 1} 下移`} className={controlClass}
                disabled={index === items.length - 1} onClick={() => move(index, 1)}>下移</button>
              <button type="button" aria-label={`移除 ${label} ${index + 1}`} className={controlClass}
                disabled={items.length === 1} onClick={() => onChange(items.filter((_, position) => position !== index))}>移除</button>
            </div>
          </div>
          {children(item, index, value => onChange(items.map((entry, position) => index === position ? value : entry)))}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {Object.entries(add).map(([label, createItem]) => (
          <button key={label} type="button" className={controlClass} disabled={items.length >= max}
            onClick={() => onChange([...items, createItem()])}>{label}</button>
        ))}
      </div>
    </div>
  );
}

function SegmentsEditor({ segments, path, onChange, errors }) {
  return (
    <EditableList items={segments} label="文字段" onChange={onChange} error={errors[path]} add={{ 新增文字段: newSegment }}>
      {(segment, index, update) => {
        const key = path + '.' + index;
        return (
          <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_8rem]">
            <TextField label="文字" value={segment.text} multiline
              onChange={text => update({ ...segment, text })} error={errors[key + '.text']} />
            <SelectField label="文字樣式" value={segment.style ?? ''} options={{ '': '一般文字', ...bookingNoticeStyles }}
              onChange={style => update(style ? { ...segment, style } : { text: segment.text })} error={errors[key + '.style']} />
          </div>
        );
      }}
    </EditableList>
  );
}

function BlockEditor({ block, path, onChange, errors, limits }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-bold text-gray-700">{blockLabels[block.type]}</p>
      <FieldError message={errors[path] || errors[path + '.type']} />
      {block.type === 'list' ? (
        <EditableList items={block.items} label="條列項目" max={limits.max_list_items} error={errors[path + '.items']}
          onChange={items => onChange({ ...block, items })} add={{ 新增條列項目: () => [newSegment()] }}>
          {(segments, index, update) => (
            <SegmentsEditor segments={segments} path={path + '.items.' + index} onChange={update} errors={errors} />
          )}
        </EditableList>
      ) : (
        <SegmentsEditor segments={block.segments} path={path + '.segments'}
          onChange={segments => onChange({ ...block, segments })} errors={errors} />
      )}
    </div>
  );
}

const newParagraph = () => ({ type: 'paragraph', segments: [newSegment()] });

function SectionEditor({ section, path, onChange, errors, limits }) {
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <TextField label="區塊標題" value={section.title}
          onChange={title => onChange({ ...section, title })} error={errors[path + '.title']} />
        <SelectField label="卡片樣式" value={section.tone} options={{ neutral: '一般卡片', accent: '粉色卡片' }}
          onChange={tone => onChange({ ...section, tone })} error={errors[path + '.tone']} />
      </div>
      <EditableList items={section.blocks} label="內容區塊" max={limits.max_blocks} error={errors[path + '.blocks']}
        onChange={blocks => onChange({ ...section, blocks })}
        add={{
          新增段落: newParagraph,
          新增條列: () => ({ type: 'list', items: [[newSegment()]] }),
          新增醒目提醒: () => ({ type: 'callout', segments: [newSegment()] }),
        }}>
        {(block, index, update) => (
          <BlockEditor block={block} path={path + '.blocks.' + index} onChange={update} errors={errors} limits={limits} />
        )}
      </EditableList>
    </div>
  );
}

export default function BookingNoticeEditorFields({ content, onChange, errors, limits }) {
  return (
    <div className="min-w-0 space-y-3">
      <TextField label="彈窗標題" value={content.title} onChange={title => onChange({ ...content, title })} error={errors['content.title']} />
      <EditableList items={content.sections} label="區塊" max={limits.max_sections} error={errors['content.sections']}
        onChange={sections => onChange({ ...content, sections })}
        add={{ 新增區塊: () => ({ title: '', tone: 'neutral', blocks: [newParagraph()] }) }}>
        {(section, index, update) => (
          <SectionEditor section={section} path={`content.sections.${index}`} onChange={update} errors={errors} limits={limits} />
        )}
      </EditableList>
    </div>
  );
}
