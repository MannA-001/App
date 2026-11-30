import {render, screen} from '@testing-library/react-native';

import ChartTooltip from '@components/Charts/components/ChartTooltip';
import ChartTooltipClipTopContext from '@components/Charts/context/ChartTooltipClipTopContext';

import type ReactNative from 'react-native';

import React from 'react';
import {StyleSheet} from 'react-native';

import createSharedValueMock from '../utils/createSharedValueMock';

jest.mock('@react-navigation/native', () => ({
    ...jest.requireActual<Record<string, unknown>>('@react-navigation/native'),
    useIsFocused: () => true,
}));

// The portal only moves the tooltip in the DOM; the placement under test is the tooltip's own window position.
jest.mock('@components/Charts/components/ChartTooltipPortal', () => {
    const {View} = jest.requireActual<typeof ReactNative>('react-native');
    return ({children}: {children: React.ReactNode}) => <View>{children}</View>;
});
jest.mock('@components/Charts/components/ChartTooltipAnchor', () => () => null);

const LABEL = 'Airfare';

// A point that has scrolled 20px above the top of the window, where the fixed toolbar sits
const POINT_ABOVE_WINDOW = createSharedValueMock({x: 0, y: -20});

function renderTooltip(clipTop?: number) {
    const tooltip = (
        <ChartTooltip
            label={LABEL}
            chartWidth={300}
            initialTooltipPosition={POINT_ABOVE_WINDOW}
            onDismiss={() => {}}
        >
            {null}
        </ChartTooltip>
    );
    render(clipTop === undefined ? tooltip : <ChartTooltipClipTopContext.Provider value={clipTop}>{tooltip}</ChartTooltipClipTopContext.Provider>);
}

/** The window `top` of the positioned tooltip: the closest view above the label that is placed with a `top` */
function getTooltipTop(): number | undefined {
    let element: ReturnType<typeof screen.getByText> | null = screen.getByText(LABEL);
    while (element) {
        const style = StyleSheet.flatten((element.props as {style?: ReactNative.StyleProp<ReactNative.ViewStyle>}).style);
        if (typeof style?.top === 'number') {
            return style.top;
        }
        element = element.parent;
    }
    return undefined;
}

describe('ChartTooltip placement under a fixed toolbar', () => {
    it('keeps the tooltip inside the window when no toolbar clips it', () => {
        // Given a chart that is not under a fixed toolbar
        // When the hovered point has scrolled above the top of the window
        renderTooltip();

        // Then the tooltip is pushed back into the window, as it is today
        expect(getTooltipTop()).toBeGreaterThanOrEqual(0);
    });

    it('lets the tooltip follow its point under the toolbar instead of flipping back into view', () => {
        // Given a chart under a fixed toolbar that clips its tooltips
        // When the hovered point has scrolled up under the toolbar
        renderTooltip(120);

        // Then the tooltip stays above its point and slides under the toolbar, where the clip hides it
        expect(getTooltipTop()).toBe(-20);
    });
});
