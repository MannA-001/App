import {render, screen} from '@testing-library/react-native';

import ChartTooltipPortal from '@components/Charts/components/ChartTooltipPortal/index.native';
import ChartTooltipClipTopContext from '@components/Charts/context/ChartTooltipClipTopContext';

import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';

import {StyleSheet, View} from 'react-native';

// The root portal host isn't mounted in this test, so portaled content renders in place
jest.mock('@gorhom/portal', () => ({
    Portal: ({children}: {children: React.ReactNode}) => children,
}));

const TOOLTIP = 'Airfare';

function renderPortal(clipTop?: number) {
    const portal = (
        <ChartTooltipPortal>
            <View testID={TOOLTIP} />
        </ChartTooltipPortal>
    );
    render(clipTop === undefined ? portal : <ChartTooltipClipTopContext.Provider value={clipTop}>{portal}</ChartTooltipClipTopContext.Provider>);
}

/** Styles of the host views between the tooltip and the portal, innermost first */
function getWrapperStyles() {
    const wrappers: ViewStyle[] = [];
    let element = screen.getByTestId(TOOLTIP).parent;
    while (element) {
        const style = StyleSheet.flatten((element.props as {style?: StyleProp<ViewStyle>}).style);
        // Only host views, since each composite View passes the same style to the host view it renders
        if (typeof element.type === 'string' && style && typeof style.top === 'number') {
            wrappers.push(style);
        }
        element = element.parent;
    }
    return wrappers;
}

describe('ChartTooltipPortal on native', () => {
    it('renders the tooltip straight into the root portal when no toolbar clips it', () => {
        // Given a chart that is not under a fixed toolbar
        // When its tooltip is portaled
        renderPortal();

        // Then no clipping layer wraps it, as today
        expect(getWrapperStyles()).toHaveLength(0);
    });

    it('clips the tooltip at the toolbar edge while keeping the host coordinates', () => {
        // Given a chart under a toolbar whose bottom edge is 120px below the portal host's top
        // When its tooltip is portaled
        renderPortal(120);

        // Then an outer layer starting at the edge hides what is above it, and an inner layer moves back up by the same amount
        const [inner, outer] = getWrapperStyles();
        expect(outer).toMatchObject({top: 120, overflow: 'hidden'});
        expect(inner).toMatchObject({top: -120});
    });
});
