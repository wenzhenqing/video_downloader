import { createContext, useContext, useMemo, type ReactNode } from "react"
import { createPortal } from "react-dom"

interface HeaderSlots {
  slot: HTMLDivElement | null
  subSlot: HTMLDivElement | null
}

const HeaderSlotContext = createContext<HeaderSlots>({ slot: null, subSlot: null })

export function HeaderSlotProvider({
  slot,
  subSlot,
  children,
}: {
  slot: HTMLDivElement | null
  subSlot?: HTMLDivElement | null
  children: ReactNode
}) {
  const value = useMemo(() => ({ slot, subSlot: subSlot ?? null }), [slot, subSlot])
  return <HeaderSlotContext.Provider value={value}>{children}</HeaderSlotContext.Provider>
}

export function HeaderSlot({ children }: { children: ReactNode }) {
  const { slot } = useContext(HeaderSlotContext)
  if (!slot) return null
  return createPortal(children, slot)
}

/** 移动端导航栏第二行插槽：位于标题行下方，横向铺满 */
export function HeaderSubSlot({ children }: { children: ReactNode }) {
  const { subSlot } = useContext(HeaderSlotContext)
  if (!subSlot) return null
  return createPortal(children, subSlot)
}
