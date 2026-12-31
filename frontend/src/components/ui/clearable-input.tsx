import * as React from "react"
import { X } from "lucide-react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

type InputProps = React.ComponentProps<typeof Input>

interface ClearableInputProps extends Omit<InputProps, "ref"> {
  ref?: React.Ref<HTMLInputElement>
  /** 外层容器的 className（用于控制宽度、flex 等布局） */
  wrapperClassName?: string
  /** 点击清除按钮后的额外回调 */
  onClear?: () => void
}

/**
 * 带一键清除按钮的输入框。
 * 通过原生 setter + input 事件清空值，兼容受控与非受控用法。
 */
function ClearableInput({
  ref,
  value,
  wrapperClassName,
  className,
  onClear,
  disabled,
  readOnly,
  ...props
}: ClearableInputProps) {
  const innerRef = React.useRef<HTMLInputElement>(null)

  const setRefs = React.useCallback(
    (node: HTMLInputElement | null) => {
      innerRef.current = node
      if (typeof ref === "function") {
        ref(node)
      } else if (ref) {
        ;(ref as React.RefObject<HTMLInputElement | null>).current = node
      }
    },
    [ref]
  )

  const hasValue = value !== undefined && value !== null && String(value).length > 0
  const showClear = hasValue && !disabled && !readOnly

  function handleClear() {
    const el = innerRef.current
    if (!el) return
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set
    setter?.call(el, "")
    el.dispatchEvent(new Event("input", { bubbles: true }))
    onClear?.()
    el.focus()
  }

  return (
    <div className={cn("relative", wrapperClassName)}>
      <Input
        ref={setRefs}
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        className={cn(showClear && "pr-9", className)}
        {...props}
      />
      {showClear && (
        <button
          type="button"
          aria-label="清空输入内容"
          title="清空"
          onClick={handleClear}
          className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  )
}

export { ClearableInput }
