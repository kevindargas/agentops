"use client"

import * as React from "react"
import { CheckIcon } from "lucide-react"

import { UserChip } from "@/components/shared/user-chip"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { users } from "@/lib/data/users"

/**
 * User picker in a popover. `children` is the trigger element (a button);
 * the list is searchable by name and title and marks the current owner.
 */
export function OwnerPicker({
  value,
  onChange,
  children,
  align = "start",
}: {
  value: string
  onChange: (userId: string) => void
  /** Trigger element, rendered through Base UI's `render`. */
  children: React.ReactElement
  align?: "start" | "end"
}) {
  const [open, setOpen] = React.useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={children} />
      <PopoverContent
        className="w-64 p-0"
        align={align}
        onClick={(e) => e.stopPropagation()}
      >
        <Command>
          <CommandInput placeholder="Assign to…" />
          <CommandList>
            <CommandEmpty>No one matches.</CommandEmpty>
            <CommandGroup>
              {users.map((u) => (
                <CommandItem
                  key={u.id}
                  value={`${u.name} ${u.title ?? ""}`}
                  onSelect={() => {
                    onChange(u.id)
                    setOpen(false)
                  }}
                >
                  <UserChip userId={u.id} size="sm" showTitle />
                  {u.id === value && (
                    <CheckIcon aria-label="Current owner" className="ml-auto" />
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
