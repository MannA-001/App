import ChartTooltipClipTopContext from '@components/Charts/context/ChartTooltipClipTopContext';

import useThemeStyles from '@hooks/useThemeStyles';

import variables from '@styles/variables';

import type ChildrenProps from '@src/types/utils/ChildrenProps';

import {Portal} from '@gorhom/portal';
import React, {useContext} from 'react';
import {StyleSheet, View} from 'react-native';

/** Renders the chart tooltip in the root portal host so no clipping ancestor (e.g. a ScrollView) can cut it off, except the top edge of a fixed header's boundary */
function ChartTooltipPortal({children}: ChildrenProps) {
    const styles = useThemeStyles();
    const clipTop = useContext(ChartTooltipClipTopContext);

    if (clipTop === undefined) {
        return <Portal>{children}</Portal>;
    }

    const top = Math.max(0, clipTop);

    // The outer layer hides what is above the edge, and the inner one moves back up so the tooltip keeps the host's coordinates
    return (
        <Portal>
            <View
                pointerEvents="box-none"
                style={[StyleSheet.absoluteFill, styles.overflowHidden, {top, zIndex: variables.tooltipZIndex}]}
            >
                <View
                    pointerEvents="box-none"
                    style={[StyleSheet.absoluteFill, {top: -top}]}
                >
                    {children}
                </View>
            </View>
        </Portal>
    );
}

export default ChartTooltipPortal;
