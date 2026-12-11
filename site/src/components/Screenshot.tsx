import React from 'react';
import clsx from 'clsx';
import useBaseUrl from '@docusaurus/useBaseUrl';
import Chart from '@site/src/components/Chart';

interface ScreenshotProps {
  // The file's name in static/img/console/, without .png: <name>.png is
  // the light one and <name>-dark.png the dark one. A new screenshot is
  // dropped in under the same names.
  name: string;
  alt: string;
  children?: React.ReactNode;
  wide?: boolean;
}

// A screenshot of f's console (f's docs/img/console/), in the
// visitor's theme, opening full size in the lightbox, with a caption.
export default function Screenshot({
  name,
  alt,
  children,
  wide = false,
}: ScreenshotProps): React.ReactElement {
  const light = useBaseUrl(`/img/console/${name}.png`);
  const dark = useBaseUrl(`/img/console/${name}-dark.png`);
  return (
    <figure className={clsx('e-shot', wide && 'e-shot--wide')}>
      <Chart src={light} dark={dark} alt={alt} />
      {children && <figcaption className="e-caption">{children}</figcaption>}
    </figure>
  );
}
