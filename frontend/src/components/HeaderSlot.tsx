import { createContext, useContext, type ReactNode } from "react"
import { createPortal } from "react-dom"

const HeaderSlotContext = createContext<HTMLDivElement | null>(null)

export function HeaderSlotProvider({
  value,
  children,
}: {
  value: HTMLDivElement | null
  children: ReactNode
}) {
  return <HeaderSlotContext.Provider value={value}>{children}</HeaderSlotContext.Provider>
}

export function HeaderSlot({ children }: { children: ReactNode }) {
  const target = useContext(HeaderSlotContext)
  if (!target) return null
  return createPortal(children, target)
}
