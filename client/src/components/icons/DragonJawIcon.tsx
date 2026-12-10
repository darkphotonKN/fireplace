import React, { useId } from 'react';

interface DragonJawIconProps {
  width?: number | string;
  height?: number | string;
  className?: string;
}

// A flame that is also a dragon's head, read sideways. The main flame leans
// back so its tip sweeps up and left like a horn; two short tongues jut out to
// the right as the upper and lower jaw, with a wedge of negative space between
// them for the open mouth and a small rust tongue of fire inside it. An almond
// eye is cut out above the jaw. Two flat tones, both opaque, so it reads the
// same on the light and dark background: coral is the --primary token (the
// same in both themes); the rust has no token, so it is artwork-only, like the
// campfire's palette.
//
// The favicon (src/app/icon.svg) is a static copy of this artwork; change both
// together. The previous campfire mark is still in FireIcon.tsx: see Logo.tsx
// for the one-line swap back.

const RUST = '#C9473A';

// The head: one flame, tip leaning hard left.
const HEAD = 'M11 3C19.4 25.04 44 36.64 44 43A18 18 0 0 1 8 43C8 36.64 8.6 25.04 11 3Z';
// Upper and lower jaw: small flames turned to point right.
const UPPER_JAW = 'M38 8C40.1 18.64 45 24.24 45 29A7 7 0 0 1 31 29C31 24.24 35.9 18.64 38 8Z';
const LOWER_JAW = 'M38 28C39.8 36.36 44 40.76 44 44A6 6 0 0 1 32 44C32 40.76 36.2 36.36 38 28Z';
// The fire in its mouth.
const BREATH = 'M50 32C51.05 36.56 53.5 38.96 53.5 40.5A3.5 3.5 0 0 1 46.5 40.5C46.5 38.96 48.95 36.56 50 32Z';

// Cut out of everything above: the gap between the jaws, and the eye.
const MOUTH = 'M64 34L38 40.5L64 45Z';
const EYE = 'M31 26C33.5 23 37 23 39.5 26C37 27.5 33.5 27.5 31 26Z';

const DragonJawIcon: React.FC<DragonJawIconProps> = ({
  width = 36,
  height = 36,
  className = '',
}) => {
  // Several logos can share a page; a per-instance id keeps their masks apart.
  const maskId = `${useId()}-cut`;

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 64 64"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect width="64" height="64" fill="#fff" />
          <path d={MOUTH} fill="#000" />
          <path d={EYE} fill="#000" />
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        <path d={HEAD} className="fill-primary" />
        <path d={UPPER_JAW} className="fill-primary" transform="rotate(74 38 31)" />
        <path d={LOWER_JAW} className="fill-primary" transform="rotate(108 38 45)" />
        <path d={BREATH} fill={RUST} transform="rotate(90 50 41)" />
      </g>
    </svg>
  );
};

export default DragonJawIcon;
