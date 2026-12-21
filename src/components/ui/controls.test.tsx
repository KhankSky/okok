import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import {
  BottomSheet,
  Button,
  Checkbox,
  ConfirmDialog,
  Input,
  ProgressIndicator,
  Select,
  Textarea,
  ToastProvider,
  Toggle,
  useToast,
} from './index'

it('labels input controls and connects validation messages', async () => {
  render(
    <>
      <Input label="Tên công việc" hint="Tên ngắn" error="Không được để trống" />
      <Textarea label="Ghi chú" />
      <Select label="Mức độ ưu tiên">
        <option>Thấp</option>
        <option>Cao</option>
      </Select>
    </>,
  )
  const user = userEvent.setup()
  const input = screen.getByRole('textbox', { name: 'Tên công việc' })
  expect(input).toHaveAttribute('aria-invalid', 'true')
  expect(input).toHaveAccessibleDescription('Tên ngắn Không được để trống')
  await user.type(screen.getByRole('textbox', { name: 'Ghi chú' }), 'Buổi sáng')
  expect(screen.getByRole('textbox', { name: 'Ghi chú' })).toHaveValue('Buổi sáng')
  await user.selectOptions(screen.getByRole('combobox', { name: 'Mức độ ưu tiên' }), 'Cao')
  expect(screen.getByRole('combobox')).toHaveValue('Cao')
})

it('offers keyboard-operable switches and checkboxes', async () => {
  render(
    <>
      <Toggle label="Âm thanh" />
      <Checkbox label="Chọn công việc" />
    </>,
  )
  const user = userEvent.setup()
  await user.tab()
  expect(screen.getByRole('switch', { name: 'Âm thanh' })).toHaveFocus()
  await user.keyboard(' ')
  expect(screen.getByRole('switch', { name: 'Âm thanh' })).toBeChecked()
  await user.tab()
  await user.keyboard(' ')
  expect(screen.getByRole('checkbox', { name: 'Chọn công việc' })).toBeChecked()
})

it('opens the confirmation dialog on its safer action and restores focus', async () => {
  const confirmed = vi.fn()
  function Example() {
    const [open, setOpen] = useState(false)
    return (
      <>
        <Button onClick={() => setOpen(true)}>Xóa phiên</Button>
        <ConfirmDialog
          open={open}
          onClose={() => setOpen(false)}
          onConfirm={confirmed}
          destructive
          title="Xóa phiên tập trung?"
          description="Thao tác không thể hoàn tác."
          confirmLabel="Xóa ngay"
        />
      </>
    )
  }
  render(<Example />)
  const user = userEvent.setup()
  const trigger = screen.getByRole('button', { name: 'Xóa phiên' })
  await user.click(trigger)
  const overlay = screen.getByRole('dialog', { name: 'Xóa phiên tập trung?' })
  expect(overlay).toHaveAccessibleDescription('Thao tác không thể hoàn tác.')
  expect(within(overlay).getByRole('button', { name: 'Quay lại' })).toHaveFocus()
  fireEvent(overlay, new Event('cancel', { bubbles: true, cancelable: true }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(trigger).toHaveFocus()
  expect(confirmed).not.toHaveBeenCalled()
  await user.click(trigger)
  await user.click(screen.getByRole('button', { name: 'Xóa ngay' }))
  expect(confirmed).toHaveBeenCalledOnce()
})

it('renders and dismisses a named bottom sheet', async () => {
  function Example() {
    const [open, setOpen] = useState(true)
    return (
      <BottomSheet title="Tùy chọn" open={open} onClose={() => setOpen(false)}>
        <Input label="Tiêu đề" />
      </BottomSheet>
    )
  }
  render(<Example />)
  const user = userEvent.setup()
  const sheet = screen.getByRole('dialog', { name: 'Tùy chọn' })
  await user.type(within(sheet).getByRole('textbox', { name: 'Tiêu đề' }), 'Mục mới')
  await user.click(within(sheet).getByRole('button', { name: 'Đóng' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('announces real toast text and dismisses it on request', async () => {
  function Example() {
    const { notify } = useToast()
    return (
      <Button onClick={() => notify({ text: 'Đã cập nhật', tone: 'success' })}>Cập nhật</Button>
    )
  }
  render(
    <ToastProvider>
      <Example />
    </ToastProvider>,
  )
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Cập nhật' }))
  expect(screen.getByRole('status')).toHaveTextContent('Đã cập nhật')
  await user.click(screen.getByRole('button', { name: 'Đóng thông báo' }))
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

it('bounds progress and marks pending controls busy and disabled', () => {
  render(
    <>
      <ProgressIndicator label="Mục tiêu" value={14} max={8} />
      <Button busy>Lưu</Button>
    </>,
  )
  expect(screen.getByRole('progressbar', { name: 'Mục tiêu' })).toHaveAttribute('value', '8')
  expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Lưu' })).toHaveAttribute('aria-busy', 'true')
})
