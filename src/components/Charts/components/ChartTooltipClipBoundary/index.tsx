/** Lets a fixed header clip the root tooltip without moving its chart anchor into a new coordinate system. */
import ChartTooltipClipTopContext from '@components/Charts/context/ChartTooltipClipTopContext';

import {BoundsObserver} from '@react-ng/bounds-observer';
import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {useAnimatedReaction} from 'react-native-reanimated';
import {scheduleOnRN} from 'react-native-worklets';

import type ChartTooltipClipBoundaryProps from './types';

function ChartTooltipClipBoundary({children, enabled, topInset = 0, topInsetShift, style}: ChartTooltipClipBoundaryProps) {
    const [areaTop, setAreaTop] = useState<number>();
    // Starts from where the header is now, since it may already have slid away when the chart mounts
    const [shift, setShift] = useState(() => topInsetShift?.get() ?? 0);

    const updateClipTop = ({y}: {y: number}) => setAreaTop(y);

    // Only this boundary and the tooltips under it re-render while the header slides, not the page around them.
    useAnimatedReaction(
        () => topInsetShift?.get() ?? 0,
        (current, previous) => {
            if (current === previous) {
                return;
            }
            scheduleOnRN(setShift, current);
        },
    );

    const clipTop = areaTop === undefined ? undefined : areaTop + topInset + shift;

    return (
        <ChartTooltipClipTopContext.Provider value={enabled ? clipTop : undefined}>
            <View style={style}>
                {/* Observing a child lets the observer detect changes in the viewport when the toolbar wraps. */}
                <BoundsObserver
                    enabled={enabled}
                    onBoundsChange={updateClipTop}
                >
                    <View
                        pointerEvents="none"
                        style={StyleSheet.absoluteFill}
                    />
                </BoundsObserver>
                {children}
            </View>
        </ChartTooltipClipTopContext.Provider>
    );
}

export default ChartTooltipClipBoundary;
