// The navbar's theme switch, between light and dark only. The site still
// opens in the visitor's system theme (respectPrefersColorScheme), but
// the switch does not offer "system" as a third stop: it shows the theme
// in effect and goes to the other one.

import React, {type ReactNode} from 'react';
import {useColorMode, useThemeConfig} from '@docusaurus/theme-common';
import ColorModeToggle from '@theme/ColorModeToggle';

interface Props {
  className?: string;
}

export default function NavbarColorModeToggle({className}: Props):
    ReactNode {
  const {disableSwitch} = useThemeConfig().colorMode;
  const {colorMode, setColorMode} = useColorMode();
  if (disableSwitch) {
    return null;
  }
  return (
    <ColorModeToggle className={className}
                     respectPrefersColorScheme={false}
                     value={colorMode}
                     onChange={setColorMode} />
  );
}
