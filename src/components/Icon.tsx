interface IconProps {
  name: 'import' | 'library' | 'settings' | 'browser' | 'back' | 'camera'
  size?: number
}

export function Icon({ name, size = 22 }: IconProps) {
  const path = {
    import: 'M12 3v12m0 0 4-4m-4 4-4-4M5 15v4h14v-4',
    library: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 1 4 16.5v-11Zm0 0v11M8 7h8M8 10h6',
    settings:
      'M12 15.5A3.5 3.5 0 1 0 12 8a3.5 3.5 0 0 0 0 7.5Zm0-12v2m0 13v2M3.5 12h2m13 0h2M6 6l1.4 1.4m9.2 9.2L18 18M18 6l-1.4 1.4M7.4 16.6 6 18',
    browser:
      'M4 5h16v14H4V5Zm0 4h16M7 7h.01M10 7h.01M13 7h.01M8 13h8m-8 3h5',
    back: 'm15 5-7 7 7 7',
    camera:
      'M5 7h3l1.5-2h5L16 7h3v12H5V7Zm7 9a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  }[name]
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  )
}
