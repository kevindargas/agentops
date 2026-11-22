"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"

import { setQueryParams, type QueryParamValue } from "@/hooks/use-query-param"

/**
 * URL state for the CI/CD pages: the same contract as
 * `hooks/use-query-param.ts`, read synchronously.
 *
 * `useSearchParams` learns about a `history.replaceState` write inside a
 * React transition. Every CI/CD page re-renders from the engine stores once a
 * second with a synchronous update, and each of those restarts a transition
 * that is still rendering, so on a heavy page a click on a tab, a saved view
 * or the period control changes the address bar seconds before it changes
 * the view. Reading `location.search` through `useSyncExternalStore` makes
 * the write land on the same frame.
 *
 * `useSearchParams` is still called: it supplies the value for the server
 * render and hydration, keeps the Suspense contract (callers must sit inside
 * `<Suspense>`), and re-renders readers on router navigations.
 */

const EVENT = "cicd:url-state"

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange)
  window.addEventListener(EVENT, onChange)
  return () => {
    window.removeEventListener("popstate", onChange)
    window.removeEventListener(EVENT, onChange)
  }
}

const readSearch = () => window.location.search
const serverSearch = () => null

/** The current query string as `URLSearchParams`. */
export function useUrlSearch(): URLSearchParams {
  const fromRouter = useSearchParams()
  const search = React.useSyncExternalStore(subscribe, readSearch, serverSearch)
  const routerSearch = fromRouter.toString()
  return React.useMemo(
    () => new URLSearchParams(search ?? routerSearch),
    [search, routerSearch]
  )
}

/** Merge params into the URL without a navigation; `null` removes a key. */
export function setUrlParams(patch: Record<string, QueryParamValue>) {
  setQueryParams(patch)
  window.dispatchEvent(new Event(EVENT))
}

/**
 * Read one query param and write it back without a navigation.
 *
 * @example
 * const [runnerId, setRunnerId] = useUrlParam("runner")
 */
export function useUrlParam(key: string) {
  const value = useUrlSearch().get(key)
  const set = React.useCallback(
    (next: QueryParamValue) => setUrlParams({ [key]: next }),
    [key]
  )
  return [value, set] as const
}
