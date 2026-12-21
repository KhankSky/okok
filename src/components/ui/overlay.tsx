import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button, cx } from './controls'

export interface OverlayProps {
  open: boolean
  title: string
  description?: string
  children: ReactNode
  onClose: () => void
  dismissible?: boolean
}

function Overlay({
  open,
  title,
  description,
  children,
  onClose,
  dismissible = true,
  sheet = false,
}: OverlayProps & { sheet?: boolean }) {
  const titleId = useId()
  const descriptionId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const triggerRef = useRef<HTMLElement | null>(null)
  const pointerBeganOutside = useRef(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !open) return
    triggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
    const preferredFocus = dialog.querySelector<HTMLElement>('[data-initial-focus]')
    ;(preferredFocus ?? dialog.querySelector<HTMLElement>('.ff-overlay-heading'))?.focus({
      preventScroll: true,
    })

    const viewport = window.visualViewport
    const syncViewport = () => {
      if (!viewport) return
      dialog.style.setProperty('--ff-overlay-height', `${viewport.height}px`)
      dialog.style.setProperty(
        '--ff-keyboard-offset',
        `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`,
      )
    }
    syncViewport()
    viewport?.addEventListener('resize', syncViewport)
    viewport?.addEventListener('scroll', syncViewport)
    return () => {
      viewport?.removeEventListener('resize', syncViewport)
      viewport?.removeEventListener('scroll', syncViewport)
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
      if (triggerRef.current?.isConnected) triggerRef.current.focus({ preventScroll: true })
      triggerRef.current = null
    }
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      className={cx('ff-overlay', sheet && 'ff-overlay--sheet')}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault()
        if (dismissible) onClose()
      }}
      onPointerDown={(event) => {
        pointerBeganOutside.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        if (dismissible && pointerBeganOutside.current && event.target === event.currentTarget)
          onClose()
        pointerBeganOutside.current = false
      }}
    >
      <div className="ff-overlay-inner">
        {sheet && <div className="ff-sheet-handle" aria-hidden="true" />}
        <header className="ff-overlay-header">
          <h2 id={titleId} className="ff-overlay-heading" tabIndex={-1}>
            {title}
          </h2>
          {dismissible && (
            <Button variant="ghost" className="ff-icon-button" aria-label="Đóng" onClick={onClose}>
              <X size={20} aria-hidden="true" />
            </Button>
          )}
        </header>
        {description && (
          <p id={descriptionId} className="ff-overlay-description">
            {description}
          </p>
        )}
        <div className="ff-overlay-content">{children}</div>
      </div>
    </dialog>
  )
}

export function Modal(props: OverlayProps) {
  return <Overlay {...props} />
}

export function BottomSheet(props: OverlayProps) {
  return <Overlay {...props} sheet />
}

export interface ConfirmDialogProps extends Omit<OverlayProps, 'children'> {
  onConfirm: () => void
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
  busy?: boolean
}

export function ConfirmDialog({
  onConfirm,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Quay lại',
  destructive = false,
  busy = false,
  ...props
}: ConfirmDialogProps) {
  return (
    <Modal {...props} dismissible={!busy && props.dismissible !== false}>
      <div className="ff-dialog-actions">
        <Button variant="secondary" data-initial-focus="" onClick={props.onClose} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button variant={destructive ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
