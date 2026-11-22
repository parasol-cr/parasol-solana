import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

/** Props a Field hands to its control so label, hint and error are wired for screen readers. */
export type FieldControlProps = {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
};

/**
 * A labelled form control with optional hint and error.
 * `children` is a render function that receives the id and ARIA props for the control:
 *   <Field label="Limit">{(p) => <Input {...p} value={v} onChange={…} />}</Field>
 */
export function Field({
  label,
  hint,
  error,
  optional,
  id: idProp,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  optional?: boolean;
  id?: string;
  className?: string;
  children: (props: FieldControlProps) => ReactNode;
}) {
  const auto = useId();
  const id = idProp ?? `f${auto.replace(/:/g, '')}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={['ps-field', error ? 'ps-field--error' : '', className].filter(Boolean).join(' ')}>
      <label className="ps-field__label" htmlFor={id}>
        {label}
        {optional ? <span className="ps-field__optional"> (optional)</span> : null}
      </label>
      {hint ? (
        <p className="ps-field__hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {children({ id, 'aria-describedby': describedBy, ...(error ? { 'aria-invalid': true as const } : {}) })}
      {error ? (
        <p className="ps-field__error" id={errorId}>
          <span aria-hidden="true">⚠ </span>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input suppressHydrationWarning {...rest} className={['ps-input', className].filter(Boolean).join(' ')} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="ps-select">
      <select suppressHydrationWarning {...rest} className={['ps-input', className].filter(Boolean).join(' ')}>
        {children}
      </select>
    </span>
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea suppressHydrationWarning {...rest} className={['ps-input', className].filter(Boolean).join(' ')} />;
}

/** A checkbox with its label to the right; the whole row is clickable. */
export function Checkbox({ label, className, ...rest }: { label: ReactNode } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return (
    <label className={['ps-check', className].filter(Boolean).join(' ')}>
      <input suppressHydrationWarning {...rest} type="checkbox" />
      <span>{label}</span>
    </label>
  );
}

/** Groups related fields under a legend. */
export function Fieldset({ legend, hint, children, className }: { legend: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <fieldset className={['ps-fieldset', className].filter(Boolean).join(' ')}>
      <legend className="ps-fieldset__legend">{legend}</legend>
      {hint ? <p className="ps-field__hint">{hint}</p> : null}
      {children}
    </fieldset>
  );
}
