/** The dog of the app icon as one line, drawn as thick as the icons of the tabs. */
export function Shiba({
  height,
  weight = 2,
}: {
  readonly height: number;
  readonly weight?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      height={height}
      width={height * 0.87}
      viewBox="60 40 780 890"
      fill="none"
      stroke="currentColor"
      strokeWidth={(weight * 890) / height}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d="M338 748C356 838 440 880 560 880C684 880 786 824 796 700C770 480 690 296 546 258L448 122Q410 74 391 130L366 262C296 286 254 342 246 418L146 454Q106 470 118 510L136 560Q150 600 196 602H392" />
    </svg>
  );
}
