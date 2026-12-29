import type { ReactNode } from "react";

type IconProps = { readonly size?: number; readonly weight?: number };

const draw = (children: ReactNode) =>
  function Icon({ size = 24, weight = 2 }: IconProps) {
    return (
      <svg
        aria-hidden="true"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
    );
  };

export const HomeIcon = draw(
  <path d="M4 11l8-7 8 7v8a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z" />,
);
export const SleepIcon = draw(<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z" />);
export const MoveIcon = draw(<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z" />);
export const TrendIcon = draw(<path d="M4 20V13M9.3 20V8M14.6 20v-6M20 20V4" />);
export const WorkIcon = draw(
  <path d="M4.5 8h15A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.500v-8A1.5 1.5 0 0 1 4.500 8zM9 8V6.500A1.500 1.500 0 0 1 10.500 5h3A1.500 1.500 0 0 1 15 6.500V8M3 13h18" />,
);
export const SettingsIcon = draw(
  <>
    <path d="M4 7.500h8M18 7.500h2M4 16.500h2M12 16.500h8" />
    <circle cx="15" cy="7.500" r="2.800" />
    <circle cx="9" cy="16.500" r="2.800" />
  </>,
);
export const BellIcon = draw(
  <>
    <path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7z" />
    <path d="M10 20.500h4" />
  </>,
);
export const ChatIcon = draw(
  <path d="M12 4.500c4.700 0 8.500 3.100 8.500 7s-3.800 7-8.500 7c-1 0-2-.1-2.900-.4L4.500 20l1.200-3.600c-1.400-1.300-2.200-3-2.200-4.900 0-3.900 3.800-7 8.500-7z" />,
);
export const SendIcon = draw(<path d="M12 19V5M5.500 11.500L12 5l6.500 6.500" />);
export const StopIcon = draw(<path d="M7 7h10v10H7z" fill="currentColor" />);
export const HistoryIcon = draw(
  <path d="M4 12a8 8 0 1 0 2.500-5.800L4 8.500M4 4v4.500h4.500M12 8v4.300l3 1.800" />,
);
export const NewChatIcon = draw(
  <path d="M12 5H6.500A1.500 1.500 0 0 0 5 6.500v11A1.500 1.500 0 0 0 6.500 19h11a1.500 1.500 0 0 0 1.500-1.500V12M10 14l.6-2.600L18 4l2 2-7.400 7.400z" />,
);
export const DeleteIcon = draw(
  <path d="M5 7h14M10 7V5h4v2M7 7l.8 12h8.400L17 7M10.500 10.500v5M13.500 10.500v5" />,
);
export const CloseIcon = draw(<path d="M6 6l12 12M18 6L6 18" />);
export const NextIcon = draw(<path d="M9 5l7 7-7 7" />);
export const PreviousIcon = draw(<path d="M15 5l-7 7 7 7" />);
export const UpIcon = draw(<path d="M6 15l6-6 6 6" />);
export const DownIcon = draw(<path d="M6 9l6 6 6-6" />);
export const HandleIcon = draw(<path d="M7 9h10M7 15h10" />);
export const HideIcon = draw(<path d="M7 12h10" />);
export const ShowIcon = draw(<path d="M12 6v12M6 12h12" />);
export const PulseIcon = draw(<path d="M3 12h4l2.500-6 4 12 2.500-6h5" />);
export const CalendarIcon = draw(<path d="M5 6h14v14H5zM5 10.500h14M9 3.500v4M15 3.500v4" />);
export const RunIcon = draw(
  <path d="M13 4.500a1.500 1.500 0 1 0 .1 0M8 9l4-1.500 2.500 3L18 11M12 8l-1.500 5 3.500 2.500V21M10.500 13L9 17H5" />,
);
export const BikeIcon = draw(
  <>
    <circle cx="6" cy="16" r="3.500" />
    <circle cx="18" cy="16" r="3.500" />
    <path d="M6 16l3.500-7h5L18 16M9 6.500h2M9.500 9L13 16l2-7" />
  </>,
);
