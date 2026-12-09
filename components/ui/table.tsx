"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

function Table({
  className,
  stickyHeader = false,
  ...props
}: React.ComponentProps<"table"> & {
  /**
   * Makes the wrapper the (only) scroll container, capped in height, so the
   * header row can stay pinned while the body scrolls. Horizontal scroll keeps
   * working because the same element scrolls on both axes. See globals.css.
   */
  stickyHeader?: boolean
}) {
  return (
    <div
      data-slot="table-container"
      data-sticky-header={stickyHeader ? "" : undefined}
      className={cn(
        "relative w-full overflow-x-auto",
        stickyHeader &&
          "max-h-[min(70vh,calc(100dvh-14rem))] overflow-y-auto overscroll-x-contain"
      )}
    >
      <table
        data-slot="table"
        data-sticky-header-table={stickyHeader ? "" : undefined}
        className={cn(
          "w-full caption-bottom text-sm",
          stickyHeader &&
            "border-separate border-spacing-0 [&_[data-slot=table-row]]:border-0 [&_[data-slot=table-head]]:border-b [&_[data-slot=table-head]]:border-border/70 [&_[data-slot=table-cell]]:border-b [&_[data-slot=table-cell]]:border-border/70 [&_[data-slot=table-body]_[data-slot=table-row]:last-child_[data-slot=table-cell]]:border-b-0",
          className
        )}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("bg-muted/60 [&_tr]:border-b", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b border-border/70 transition-colors even:bg-muted/25 hover:bg-accent/60 has-aria-expanded:bg-accent/60 data-[state=selected]:bg-accent",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-3 text-start align-middle text-xs font-semibold text-muted-foreground [&:has([role=checkbox])]:pe-0",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "px-3 py-2.5 text-start align-middle [&:has([role=checkbox])]:pe-0",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
