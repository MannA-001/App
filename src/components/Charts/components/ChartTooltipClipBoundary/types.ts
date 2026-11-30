import type {ViewProps} from 'react-native';
import type {SharedValue} from 'react-native-reanimated';

type ChartTooltipClipBoundaryProps = Pick<ViewProps, 'children' | 'style'> & {
    enabled: boolean;

    /** Height of a header that floats over the top of this area (it is clipped below that header instead of at the area's own top edge) */
    topInset?: number;

    /** How far that floating header has slid from where it rests (negative while it slides out of view), so the clip edge follows it */
    topInsetShift?: SharedValue<number>;
};

export default ChartTooltipClipBoundaryProps;
