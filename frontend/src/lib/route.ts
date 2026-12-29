import { useSyncExternalStore } from "react"

const subscribe = (notify: () => void) => {
  window.addEventListener("popstate", notify)
  return () => window.removeEventListener("popstate", notify)
}

export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname)

export function navigate(path: string, replace = false): void {
  history[replace ? "replaceState" : "pushState"](null, "", path)
  window.dispatchEvent(new PopStateEvent("popstate"))
}
