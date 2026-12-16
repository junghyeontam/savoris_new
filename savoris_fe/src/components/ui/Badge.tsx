import type { ReactNode } from 'react'

export type Tone = 'accent' | 'info' | 'warning' | 'success' | 'danger' | 'violet' | 'neutral'

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}

/** Placeholder bar shown while data loads. */
export function Skeleton({ width = '100%', height = 14, style }: { width?: number | string; height?: number; style?: React.CSSProperties }) {
  return <span className="skel" style={{ width, height, ...style }} aria-hidden="true" />
}
