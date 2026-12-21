import { useId } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { CircleAlert, LoaderCircle } from 'lucide-react'

export function cx(...values: (string | undefined | false)[]) {
  return values.filter(Boolean).join(' ')
}

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

export function Button({
  variant = 'primary',
  busy = false,
  className,
  children,
  type = 'button',
  disabled,
  ...props
}: ComponentProps<'button'> & { variant?: ButtonVariant; busy?: boolean }) {
  return (
    <button
      {...props}
      type={type}
      className={cx('ff-button', `ff-button--${variant}`, className)}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {busy && <LoaderCircle size={17} className="ff-spin" aria-hidden="true" />}
      {children}
    </button>
  )
}

interface FieldDetails {
  label: string
  hint?: string | undefined
  error?: string | undefined
}

function FieldFrame({
  label,
  hint,
  error,
  id,
  children,
}: FieldDetails & { id: string; children: ReactNode }) {
  return (
    <div className="ff-field-frame">
      <label htmlFor={id} className="ff-label">
        {label}
      </label>
      {children}
      {hint && (
        <span id={`${id}-hint`} className="ff-field-hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} className="ff-field-error">
          <CircleAlert size={14} aria-hidden="true" />
          {error}
        </span>
      )}
    </div>
  )
}

function describe(id: string, hint: string | undefined, error: string | undefined, extra?: string) {
  return (
    [extra, hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  )
}

export function Input({
  id,
  label,
  hint,
  error,
  className,
  ...props
}: ComponentProps<'input'> & FieldDetails) {
  const generated = useId()
  const fieldId = id || generated
  return (
    <FieldFrame id={fieldId} label={label} hint={hint} error={error}>
      <input
        {...props}
        id={fieldId}
        className={cx('ff-field', className)}
        aria-invalid={error ? true : props['aria-invalid']}
        aria-describedby={describe(fieldId, hint, error, props['aria-describedby'])}
      />
    </FieldFrame>
  )
}

export function Textarea({
  id,
  label,
  hint,
  error,
  className,
  ...props
}: ComponentProps<'textarea'> & FieldDetails) {
  const generated = useId()
  const fieldId = id || generated
  return (
    <FieldFrame id={fieldId} label={label} hint={hint} error={error}>
      <textarea
        {...props}
        id={fieldId}
        className={cx('ff-field', 'ff-textarea', className)}
        aria-invalid={error ? true : props['aria-invalid']}
        aria-describedby={describe(fieldId, hint, error, props['aria-describedby'])}
      />
    </FieldFrame>
  )
}

export function Select({
  id,
  label,
  hint,
  error,
  className,
  children,
  ...props
}: ComponentProps<'select'> & FieldDetails) {
  const generated = useId()
  const fieldId = id || generated
  return (
    <FieldFrame id={fieldId} label={label} hint={hint} error={error}>
      <select
        {...props}
        id={fieldId}
        className={cx('ff-field', className)}
        aria-invalid={error ? true : props['aria-invalid']}
        aria-describedby={describe(fieldId, hint, error, props['aria-describedby'])}
      >
        {children}
      </select>
    </FieldFrame>
  )
}

type ChoiceProps = Omit<ComponentProps<'input'>, 'type' | 'children'> & {
  label: string
  hint?: string | undefined
}

function Choice({
  label,
  hint,
  className,
  id,
  kind,
  ...props
}: ChoiceProps & { kind: 'toggle' | 'checkbox' }) {
  const generated = useId()
  const fieldId = id || generated
  return (
    <label
      className={cx('ff-choice', `ff-choice--${kind}`, props.disabled && 'ff-disabled', className)}
      htmlFor={fieldId}
    >
      <span className="ff-choice-copy">
        <span>{label}</span>
        {hint && (
          <span className="ff-field-hint" id={`${fieldId}-hint`}>
            {hint}
          </span>
        )}
      </span>
      <input
        {...props}
        id={fieldId}
        type="checkbox"
        role={kind === 'toggle' ? 'switch' : undefined}
        aria-label={label}
        aria-describedby={describe(fieldId, hint, undefined, props['aria-describedby'])}
      />
      <span className="ff-choice-indicator" aria-hidden="true" />
    </label>
  )
}

export function Toggle(props: ChoiceProps) {
  return <Choice {...props} kind="toggle" />
}

export function Checkbox(props: ChoiceProps) {
  return <Choice {...props} kind="checkbox" />
}
