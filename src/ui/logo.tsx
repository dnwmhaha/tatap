import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';

import { brand } from './theme';

/** The taTap bubble. Needs a navy background: the ring around it is a faint tint. */
export function Logo({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="56 55 492 492" role="img" aria-label="taTap">
      <Circle cx={301} cy={298} r={243} fill={brand.coral} fillOpacity={0.15} />
      <Path
        d="M301 106.5a192.5 192.5 0 1 1-20 384l-61 51.5c-7 6-16 3-16-6l-1-72A192.5 192.5 0 0 1 301 106.5z"
        fill={brand.coral}
      />
      <G stroke="#FFFFFF" strokeWidth={12.4} fill="none">
        {[0, 112].map((x) => (
          <G key={x} translateX={x}>
            <Path d="M176.2 260v58c0 11 6 16 21.3 14.6M159 285.4h38.4" />
            <Ellipse cx={233.4} cy={308.8} rx={23.4} ry={24.6} />
            <Path d="M256.9 279.8V338" />
          </G>
        ))}
        <Path d="M390.3 279.8V367" />
        <Ellipse cx={413.4} cy={308.8} rx={23.2} ry={24.6} />
      </G>
    </Svg>
  );
}
