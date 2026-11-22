"use client"

import * as React from "react"

/** What the deploy flow should open with. */
export interface DeployRequest {
  repoId: string
  targetEnvId: string
  /** Environment the build is promoted from; absent when deploying from the registry. */
  sourceEnvId?: string
  /** Build to ship. Defaults to what the source runs, else the newest image. */
  artifactId?: string
}

export interface RollbackRequest {
  envId: string
  repoId?: string
  /** Preselected deployment to return to. */
  deploymentId?: string
}

export interface EnvironmentActions {
  deploy: (request: DeployRequest) => void
  rollback: (request: RollbackRequest) => void
  /** Opens the lock dialog, or the unlock confirmation when already locked. */
  toggleLock: (envId: string) => void
  openEnvironment: (envId: string, panel?: string) => void
  openDeployment: (deploymentId: string) => void
}

const ActionsContext = React.createContext<EnvironmentActions | null>(null)

export const EnvironmentActionsProvider = ActionsContext.Provider

/** Page-level dialogs and sheets, opened from anywhere under the view. */
export function useEnvironmentActions() {
  const actions = React.useContext(ActionsContext)
  if (!actions)
    throw new Error(
      "useEnvironmentActions must be used inside EnvironmentsView"
    )
  return actions
}

/**
 * The last non-null value: lets a sheet keep rendering its record while it
 * animates out after the id in the URL is cleared.
 */
export function useLatched<T>(value: T | null): T | null {
  const [last, setLast] = React.useState(value)
  if (value !== null && value !== last) setLast(value)
  return value ?? last
}
