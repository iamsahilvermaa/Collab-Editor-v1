const base = {
  width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
};
const make = (children) => function Icon(props) {
  return <svg {...base} {...props} aria-hidden="true">{children}</svg>;
};

export const Plus = make(<path d="M12 5v14M5 12h14" />);
export const Search = make(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>);
export const File = make(<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></>);
export const Users = make(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" /></>);
export const Clock = make(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>);
export const Pulse = make(<path d="M3 12h4l3-8 4 16 3-8h4" />);
export const Share = make(<><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></>);
export const Crown = make(<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" />);
export const Menu = make(<path d="M4 7h16M4 12h16M4 17h16" />);
export const Close = make(<path d="M6 6l12 12M18 6L6 18" />);
export const Copy = make(<><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>);
export const Download = make(<path d="M12 4v11M7 11l5 5 5-5M5 20h14" />);
export const Logout = make(<path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M16 8l4 4-4 4M20 12H9" />);
export const Trash = make(<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />);
export const Check = make(<path d="M5 12.5l4.5 4.5L19 7.5" />);
export const Eye = make(<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>);
export const Pencil = make(<path d="M4 20l1-4L16.5 4.5a3.5 3.5 0 0 1 3 3L8 19z" />);
export const Panel = make(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M15 4v16" /></>);
export const Bolt = make(<path d="M13 3L5 14h6l-1 7 8-11h-6z" />);
export const Shield = make(<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z" />);
export const History = make(<><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 8v4l3 2" /></>);

export const Sun = make(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>);
export const Moon = make(<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />);
export const User = make(<><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>);
export const Key = make(<><circle cx="8" cy="15" r="4" /><path d="M10.8 12.2L20 3M16 7l3 3M14 9l2 2" /></>);

// Toolbar icons
export const Bold = make(<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" />);
export const Italic = make(<path d="M14 5h-4M14 19h-4M15 5l-6 14" />);
export const Strike = make(<><path d="M4 12h16" /><path d="M16.5 7.5C16 6 14.3 5 12 5c-2.5 0-4.5 1.2-4.5 3.2 0 1.2.7 2.1 2 2.8M7.5 16.5C8 18 9.7 19 12 19c2.5 0 4.5-1.2 4.5-3.2 0-.6-.2-1.1-.5-1.5" /></>);
export const Code = make(<path d="M8 7l-5 5 5 5M16 7l5 5-5 5" />);
export const ListBullets = make(<><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></>);
export const ListNumbers = make(<><path d="M10 6h10M10 12h10M10 18h10" /><path d="M4 5l1.2-.8V9M3.8 14.5c.4-.7 2.4-.8 2.4.5 0 1-2.4 1.8-2.4 2.8h2.6" /></>);
export const Quote = make(<path d="M5 17c0-4 1-7 4-9M13 17c0-4 1-7 4-9M4 17h5v-4H4zM12 17h5v-4h-5z" />);
export const LinkIcon = make(<><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>);
export const Rule = make(<path d="M4 12h16M8 7h8M8 17h8" />);
export const Calendar = make(<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></>);
export const Eraser = make(<path d="M8 20h12M5.5 14.5l8-8a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 20H8l-2.5-2.5a2 2 0 0 1 0-3z" />);

// More toolbar icons
export const Undo = make(<><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>);
export const Redo = make(<><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></>);
export const Scissors = make(<><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M8.1 8.1L20 20M8.1 15.9L20 4" /></>);
export const Clipboard = make(<><rect x="6" y="5" width="12" height="16" rx="2" /><path d="M9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1" /></>);
export const Printer = make(<><path d="M7 9V3h10v6" /><rect x="4" y="9" width="16" height="8" rx="2" /><path d="M7 14h10v7H7z" /></>);
export const Underline = make(<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14" />);
export const Highlighter = make(<><path d="M14 4l6 6-8 8H6v-6z" /><path d="M4 21h6" /></>);
export const IndentIcon = make(<><path d="M11 6h9M11 12h9M4 18h16" /><path d="M4 8l3 3-3 3z" /></>);
export const OutdentIcon = make(<><path d="M11 6h9M11 12h9M4 18h16" /><path d="M7 8l-3 3 3 3z" /></>);
export const CheckSquare = make(<><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8.5 12.5l2.5 2.5 4.5-5" /></>);
export const TableIcon = make(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M3 15h18M9 5v14M15 5v14" /></>);
export const AlignLeft = make(<path d="M4 6h16M4 10h10M4 14h16M4 18h10" />);
export const AlignCenter = make(<path d="M4 6h16M7 10h10M4 14h16M7 18h10" />);
export const AlignRight = make(<path d="M4 6h16M10 10h10M4 14h16M10 18h10" />);
export const AlignJustify = make(<path d="M4 6h16M4 10h16M4 14h16M4 18h16" />);
export const Minus = make(<path d="M5 12h14" />);
export const ChevronUp = make(<path d="M6 15l6-6 6 6" />);
export const ChevronDown = make(<path d="M6 9l6 6 6-6" />);
export const SelectAll = make(<><rect x="4" y="4" width="16" height="16" rx="2" strokeDasharray="3 3" /><path d="M9 12h6M12 9v6" /></>);
export const Replace = make(<><path d="M4 8h12l-3-3M20 16H8l3 3" /></>);
export const SortAZ = make(<><path d="M4 7h6M4 12h9M4 17h12" /><path d="M19 5v14M16 16l3 3 3-3" /></>);
export const SortZA = make(<><path d="M4 7h12M4 12h9M4 17h6" /><path d="M19 5v14M16 8l3-3 3 3" /></>);
export const Spaces = make(<><path d="M3 12h4M17 12h4" /><path d="M10 9l-3 3 3 3M14 9l3 3-3 3" /></>);
export const Paint = make(<><path d="M14.2 3.2l6.6 6.6-9.2 9.2a4.7 4.7 0 0 1-6.6-6.6z" /><path d="M5 21c2 0 3-1 3-2.2" /></>);
export const ImageIcon = make(<><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="M21 16l-5.5-5.5L4 19" /></>);
export const Outline = make(<><path d="M8 6h13M8 12h13M8 18h13" /><path d="M4 6h.01M4 12h.01M4 18h.01" /></>);
export const Unlink = make(<><path d="M10 14a4 4 0 0 0 5.7 0l2-2" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7" /><path d="M4 4l16 16" /></>);
export const Rtl = make(<><path d="M7 5h8a3 3 0 0 1 0 6H11M11 5v14M7 5v8" /><path d="M5 16l-2 2 2 2M3 18h7" /></>);

export const Star = make(<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8 6.8 19.6l1-5.8-4.3-4.1 5.9-.9z" />);
