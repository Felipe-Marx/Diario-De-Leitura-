import Svg, { Path, type SvgProps } from 'react-native-svg';

import artwork from '@/assets/icons/shelf-icons.json';

export type ReadingIconName = keyof typeof artwork;

export const readingIconOptions = Object.entries(artwork).map(([name, { label }]) => ({ name, label }));

export function isReadingIconName(name: string): name is ReadingIconName {
  return Object.prototype.hasOwnProperty.call(artwork, name);
}

type ReadingIconProps = {
  name: ReadingIconName;
  color: string;
  size: number;
  toneOpacity?: number;
  style?: SvgProps['style'];
};

export function ReadingIcon({ name, color, size, toneOpacity = 0.2, style }: ReadingIconProps) {
  const icon = artwork[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" aria-hidden={true} style={style}>
      <Path d={icon.tone} fill={color} opacity={toneOpacity} />
      <Path d={icon.outline} fill={color} />
    </Svg>
  );
}
