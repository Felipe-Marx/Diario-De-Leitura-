import { ReadingIcon } from '@/components/reading-icon';

type ClockIconProps = {
  color: string;
  size?: number;
};

export function ClockIcon({ color, size = 24 }: ClockIconProps) {
  return <ReadingIcon name="clock" color={color} size={size} />;
}
