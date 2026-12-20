import type { FormInstance } from 'antd'

export function focusFormError(form: FormInstance, field: (string | number)[]) {
  const control = form.getFieldInstance(field)
  control?.focus()
  const input: HTMLElement | undefined = control?.input ?? control?.nativeElement
  if (!input || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const frame = input.closest('.ant-input-password') ?? input
  frame.getAnimations().forEach(animation => animation.cancel())
  frame.animate([0, -4, 4, -2, 2, 0].map(distance => ({ transform: `translateX(${distance}px)` })),
    { duration: 240, easing: 'ease-out' })
}
