import type { ReactNode } from 'react'

type Props = { size?: number }

function Svg({ size = 20, children }: Props & { children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export const SelectIcon = () => (
  <Svg>
    <path d="M5 4.5 10.8 19l2.1-6.1L19 10.8 5 4.5Z" />
  </Svg>
)
export const HandIcon = () => (
  <Svg>
    <path d="M8 11V6.5a1.5 1.5 0 0 1 3 0V11" />
    <path d="M11 10.5V5.5a1.5 1.5 0 0 1 3 0V11" />
    <path d="M14 11V7.5a1.5 1.5 0 0 1 3 0V13c0 3.2-2 6.5-5.2 6.5H11c-2.4 0-4.2-1.2-5.2-3L4.6 14a1.6 1.6 0 0 1 2.4-2.1L8 13" />
  </Svg>
)
export const StickyIcon = () => (
  <Svg>
    <path d="M7 5.5h8.2L19 9.2V18a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 6 18V7a1.5 1.5 0 0 1 1-1.5Z" />
    <path d="M15 5.6V9h3.4" />
  </Svg>
)
export const TextIcon = () => (
  <Svg>
    <path d="M6 6.5h12" />
    <path d="M12 6.5V18" />
    <path d="M9 18h6" />
  </Svg>
)
export const RectIcon = () => (
  <Svg>
    <rect x="5" y="6.5" width="14" height="11" rx="2" />
  </Svg>
)
export const EllipseIcon = () => (
  <Svg>
    <ellipse cx="12" cy="12" rx="7" ry="5.5" />
  </Svg>
)
export const DiamondIcon = () => (
  <Svg>
    <path d="M12 4.5 19.5 12 12 19.5 4.5 12 12 4.5Z" />
  </Svg>
)
export const TableIcon = () => (
  <Svg>
    <rect x="4" y="5" width="16" height="14" rx="1.5" />
    <path d="M4 9.5h16" />
    <path d="M4 14h16" />
    <path d="M9.5 5v14" />
    <path d="M14.5 5v14" />
  </Svg>
)
export const MindIcon = () => (
  <Svg>
    <circle cx="7" cy="12" r="2.3" fill="currentColor" stroke="none" />
    <path d="M9.2 12H13" />
    <path d="M13 12c2.2-2.2 2.6-3.2 3.6-4.4" />
    <path d="M13 12c2.2 2.2 2.6 3.2 3.6 4.4" />
    <circle cx="17.4" cy="7" r="1.45" />
    <circle cx="17.4" cy="17" r="1.45" />
  </Svg>
)
export const ArrowIcon = () => (
  <Svg>
    <path d="M5 12h12" />
    <path d="M13 7.5 18.5 12 13 16.5" />
  </Svg>
)
export const PenIcon = () => (
  <Svg>
    <path d="M13.5 6.5 17.5 10.5 9 19H5v-4L13.5 6.5Z" />
    <path d="M12 8 16 12" />
  </Svg>
)
export const FrameIcon = () => (
  <Svg>
    <path d="M8 5H5.5A1.5 1.5 0 0 0 4 6.5V9" />
    <path d="M16 5h2.5A1.5 1.5 0 0 1 20 6.5V9" />
    <path d="M8 19H5.5A1.5 1.5 0 0 1 4 17.5V15" />
    <path d="M16 19h2.5a1.5 1.5 0 0 0 1.5-1.5V15" />
  </Svg>
)
export const EraserIcon = () => (
  <Svg>
    <path d="M14 6.2 20 12.2a1.5 1.5 0 0 1 0 2.1L15.2 19H8L4.8 15.8a1.5 1.5 0 0 1 0-2.1L12 6.2a1.5 1.5 0 0 1 2 0Z" />
    <path d="M8.5 19h10" />
  </Svg>
)
export const UndoIcon = () => (
  <Svg size={18}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5A5.5 5.5 0 0 1 14.5 20H11" />
  </Svg>
)
export const RedoIcon = () => (
  <Svg size={18}>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13" />
  </Svg>
)
export const TrashIcon = ({ size = 18 }: { size?: number }) => (
  <Svg size={size}>
    <path d="M5 8h14" />
    <path d="M9 8V6h6v2" />
    <path d="M7.5 8 8 18h8l.5-10" />
  </Svg>
)
export const CopyIcon = () => (
  <Svg size={18}>
    <rect x="8" y="8" width="10" height="11" rx="1.5" />
    <path d="M16 8V6.5A1.5 1.5 0 0 0 14.5 5h-8A1.5 1.5 0 0 0 5 6.5v9A1.5 1.5 0 0 0 6.5 17H8" />
  </Svg>
)
export const FrontIcon = () => (
  <Svg size={18}>
    <rect x="8" y="4" width="11" height="9" rx="1.5" />
    <path d="M6 9H5.5A1.5 1.5 0 0 0 4 10.5v8A1.5 1.5 0 0 0 5.5 20H14a1.5 1.5 0 0 0 1.5-1.5V17" />
  </Svg>
)
export const BackIcon = () => (
  <Svg size={18}>
    <rect x="4" y="8" width="11" height="9" rx="1.5" />
    <path d="M9 8V5.5A1.5 1.5 0 0 1 10.5 4H19a1.5 1.5 0 0 1 1.5 1.5V14a1.5 1.5 0 0 1-1.5 1.5H17" />
  </Svg>
)
export const AlignLeftIcon = () => (
  <Svg size={18}>
    <path d="M4 7h16" />
    <path d="M4 12h10" />
    <path d="M4 17h13" />
  </Svg>
)
export const AlignCenterIcon = () => (
  <Svg size={18}>
    <path d="M4 7h16" />
    <path d="M7 12h10" />
    <path d="M5.5 17h13" />
  </Svg>
)
export const AlignRightIcon = () => (
  <Svg size={18}>
    <path d="M4 7h16" />
    <path d="M10 12h10" />
    <path d="M7 17h13" />
  </Svg>
)
export const AlignTopIcon = () => (
  <Svg size={18}>
    <rect x="5" y="4" width="14" height="16" rx="1.5" />
    <path d="M8 8h8" />
  </Svg>
)
export const AlignMiddleIcon = () => (
  <Svg size={18}>
    <rect x="5" y="4" width="14" height="16" rx="1.5" />
    <path d="M8 12h8" />
  </Svg>
)
export const AlignBottomIcon = () => (
  <Svg size={18}>
    <rect x="5" y="4" width="14" height="16" rx="1.5" />
    <path d="M8 16h8" />
  </Svg>
)
export const FitIcon = () => (
  <Svg size={18}>
    <path d="M9 5H5.5A1.5 1.5 0 0 0 4 6.5V10" />
    <path d="M15 5h3.5A1.5 1.5 0 0 1 20 6.5V10" />
    <path d="M9 19H5.5A1.5 1.5 0 0 1 4 17.5V14" />
    <path d="M15 19h3.5a1.5 1.5 0 0 0 1.5-1.5V14" />
  </Svg>
)
export const LockIcon = () => (
  <Svg size={18}>
    <rect x="6" y="11" width="12" height="9" rx="1.6" />
    <path d="M8.5 11V8.2a3.5 3.5 0 0 1 7 0V11" />
  </Svg>
)
export const UnlockIcon = () => (
  <Svg size={18}>
    <rect x="6" y="11" width="12" height="9" rx="1.6" />
    <path d="M8.5 11V8.2a3.5 3.5 0 0 1 6.4-1.9" />
  </Svg>
)
export const GroupIcon = () => (
  <Svg size={18}>
    <rect x="4" y="7" width="10" height="10" rx="1.5" />
    <rect x="10" y="4" width="10" height="10" rx="1.5" />
  </Svg>
)
export const UngroupIcon = () => (
  <Svg size={18}>
    <rect x="4" y="8" width="8" height="8" rx="1.4" />
    <rect x="12" y="5" width="8" height="8" rx="1.4" />
  </Svg>
)
export const DistributeHIcon = () => (
  <Svg size={18}>
    <path d="M5 5v14" />
    <path d="M19 5v14" />
    <rect x="9" y="8" width="6" height="8" rx="1.2" />
  </Svg>
)
export const DistributeVIcon = () => (
  <Svg size={18}>
    <path d="M5 5h14" />
    <path d="M5 19h14" />
    <rect x="8" y="9" width="8" height="6" rx="1.2" />
  </Svg>
)
