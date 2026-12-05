import ChartTooltipClipTopContext from '@components/Charts/context/ChartTooltipClipTopContext';

import useThemeStyles from '@hooks/useThemeStyles';

import type {ComponentRef} from 'react';

import {Portal} from '@gorhom/portal';
import React, {useRef, useState} from 'react';
import {View} from 'react-native';

import type ChartTooltipClipBoundaryProps from './types';

import useHeaderShift from './useHeaderShift';

/** Lets a fixed header clip the root portal tooltip at this area's top edge, measured in the portal host's coordinates the tooltip is drawn in */
function ChartTooltipClipBoundary({children, enabled, topInset = 0, topInsetShift, style}: ChartTooltipClipBoundaryProps) {
    const styles = useThemeStyles();
    const areaRef = useRef<ComponentRef<typeof View>>(null);
    const hostOriginRef = useRef<ComponentRef<typeof View>>(null);
    const [areaTop, setAreaTop] = useState<number>();
    const shift = useHeaderShift(topInsetShift);

    // On Android the window coordinates can leave out the status bar, so the edge is taken relative to the portal host, like the tooltip anchor
    const measureAreaTop = () => hostOriginRef.current?.measureInWindow((hostX, hostY) => areaRef.current?.measureInWindow((x, y) => setAreaTop(y - hostY)));

    const clipTop = areaTop === undefined ? undefined : areaTop + topInset + shift;

    return (
        <ChartTooltipClipTopContext.Provider value={enabled ? clipTop : undefined}>
            <View
                ref={areaRef}
                style={style}
                onLayout={measureAreaTop}
            >
                {enabled && (
                    <Portal>
                        <View
                            ref={hostOriginRef}
                            style={styles.chartTooltipOrigin}
                            pointerEvents="none"
                            onLayout={measureAreaTop}
                        />
                    </Portal>
                )}
                {children}
            </View>
        </ChartTooltipClipTopContext.Provider>
    );
}

export default ChartTooltipClipBoundary;
