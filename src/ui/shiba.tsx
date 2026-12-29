/** The dog of the app icon, without its background and cropped to the head. */
export function Shiba({ height }: { readonly height: number }) {
  return (
    <svg aria-hidden="true" height={height} width={height * 0.88} viewBox="100 90 730 830">
      <defs>
        <linearGradient
          id="shiba-line"
          x1="300"
          y1="100"
          x2="620"
          y2="890"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#343a9e" />
          <stop offset="0.45" stopColor="#5b46b4" />
          <stop offset="0.78" stopColor="#a63d94" />
          <stop offset="1" stopColor="#c93468" />
        </linearGradient>
        <linearGradient id="shiba-fur" x1="0.2" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#c3caf9" />
          <stop offset="1" stopColor="#f6d3df" />
        </linearGradient>
        <clipPath id="shiba-head">
          <path d={HEAD} />
        </clipPath>
        <mask
          id="shiba-collar"
          maskUnits="userSpaceOnUse"
          x="-200"
          y="-200"
          width="1424"
          height="1424"
        >
          <path fill="#fff" d="M-200 -200H1224V1224H-200Z" />
          <rect {...COLLAR} stroke="#000" strokeWidth="62" strokeLinejoin="round" />
        </mask>
      </defs>
      <g transform="translate(56 58) scale(.89)">
        <path fill="url(#shiba-fur)" d={HEAD} />
        <path
          clipPath="url(#shiba-head)"
          fill="#fff"
          d="M100 520C230 512 300 470 372 436C460 400 528 452 508 540C490 620 440 690 330 760L100 700Z"
        />
        <g mask="url(#shiba-collar)">
          <path
            d="M338 748C356 838 440 880 560 880C684 880 786 824 796 700C770 480 690 296 546 258L448 122Q410 74 391 130L366 262C296 286 254 342 246 418L146 454Q106 470 118 510L136 560Q150 600 196 602H392"
            fill="none"
            stroke="url(#shiba-line)"
            strokeWidth="70"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>
        <rect {...COLLAR} fill="#1f2154" />
      </g>
    </svg>
  );
}

const HEAD =
  "M796 700C770 480 690 296 546 258L448 122Q410 74 391 130L366 262C296 286 254 342 246 418L146 454Q106 470 118 510L136 560Q150 600 196 602H392L338 748C356 838 440 880 560 880C684 880 786 824 796 700Z";
const COLLAR = { x: 454, y: 824, width: 212, height: 112, rx: 47 };
