import { useId, useRef, useState } from 'react';
import { Check, FileText, LoaderCircle, Upload, X } from 'lucide-react';
import { ACCEPTED_FILES, MAX_DOCUMENT_CHARS, readDocument } from './documents';

interface Props {
  title: string;
  value: string;
  onChange: (text: string) => void;
  onBusy: (busy: boolean) => void;
}

export default function DocumentInput({ title, value, onChange, onBusy }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const [name, setName] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const ready = !!value.trim();

  async function load(files: FileList | null) {
    if (busy || !files?.length) return;
    if (files.length !== 1) {
      setError('Choose one file at a time.');
      return;
    }
    const file = files[0];
    setError('');
    setBusy(true);
    onBusy(true);
    try {
      const text = await readDocument(file);
      onChange(text);
      setName(file.name);
      setExpanded(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t read the file.');
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }

  function remove() {
    setName('');
    setExpanded(false);
    setError('');
    onChange('');
  }

  const compact = !ready && !expanded && !error && !busy;
  return (
    <div
      className={'document-field' + (dragging ? ' dragging' : '') + (compact ? ' empty' : '')}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget))
          setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        void load(event.dataTransfer.files);
      }}
    >
      <input
        ref={fileInput}
        type="file"
        hidden
        accept={ACCEPTED_FILES}
        aria-label={title + ' file'}
        onChange={(event) => {
          void load(event.target.files);
          event.target.value = '';
        }}
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="document-pick"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
          aria-label={(ready ? 'Replace ' : 'Upload ') + title}
        >
          {busy ? (
            <LoaderCircle size={18} className="animate-spin" />
          ) : ready ? (
            <Check size={18} className="text-primary" />
          ) : (
            <Upload size={17} />
          )}
          <span className="document-title">{title}</span>
          {compact && <span className="document-mobile">Upload {title.toLowerCase()}</span>}
        </button>
        {ready && (
          <button
            type="button"
            className="document-remove"
            aria-label={'Remove ' + title}
            onClick={remove}
            disabled={busy}
          >
            <X size={15} />
          </button>
        )}
      </div>
      <div role="status" className="document-info" title={name}>
        {busy ? (
          'Reading file…'
        ) : ready ? (
          <>
            <FileText size={13} />
            <span className="truncate">{name || 'Pasted text'}</span>
          </>
        ) : (
          'Drop a file here'
        )}
      </div>
      <div className="document-actions flex flex-wrap gap-x-3">
        <button
          type="button"
          className="document-action"
          disabled={busy}
          aria-label={(ready ? 'Replace file for ' : 'Upload file for ') + title}
          onClick={() => fileInput.current?.click()}
        >
          {ready ? 'Replace file' : 'Upload file'}
        </button>
        <button
          type="button"
          className="document-action"
          disabled={busy}
          aria-controls={fieldId}
          aria-expanded={expanded}
          aria-label={(expanded ? 'Close text for ' : ready ? 'Review & edit ' : 'Paste text for ') + title}
          onClick={() => {
            setExpanded(!expanded);
            if (!expanded) requestAnimationFrame(() => editor.current?.focus());
          }}
        >
          {expanded ? 'Close text' : ready ? 'Review & edit' : 'Paste text'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-warning mt-1">
          {error}
          {ready && ' Previous text kept.'}
        </p>
      )}
      <div id={fieldId} hidden={!expanded}>
        <textarea
          ref={editor}
          aria-label={title + ' text'}
          rows={7}
          readOnly={busy}
          placeholder={'Paste your ' + title.toLowerCase() + ' here…'}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            if (!event.target.value.trim()) setName('');
            setError('');
          }}
        />
        <p className="hint">
          {value.length.toLocaleString()} / {MAX_DOCUMENT_CHARS.toLocaleString()} characters
        </p>
      </div>
    </div>
  );
}
