import {render, screen} from '@testing-library/react-native';

import useResponsiveLayout from '@hooks/useResponsiveLayout';
import useWindowDimensions from '@hooks/useWindowDimensions';

import FABButtons from '@pages/inbox/sidebar/FABPopoverContent/FABButtons';

import variables from '@styles/variables';

import {NavigationContainer} from '@react-navigation/native';
import React from 'react';

import createMock from '../utils/createMock';

jest.mock('@hooks/useResponsiveLayout', () => jest.fn());
jest.mock('@hooks/useWindowDimensions', () => jest.fn());
jest.mock('@pages/inbox/sidebar/FABPopoverContent/useScanActions', () => () => ({startScan: jest.fn(), startQuickScan: jest.fn()}));

function renderButtons({windowHeight, shouldUseNarrowLayout = false}: {windowHeight: number; shouldUseNarrowLayout?: boolean}) {
    jest.mocked(useResponsiveLayout).mockReturnValue(createMock<ReturnType<typeof useResponsiveLayout>>({shouldUseNarrowLayout}));
    jest.mocked(useWindowDimensions).mockReturnValue({windowWidth: 1440, windowHeight});
    return render(
        <NavigationContainer>
            <FABButtons
                isActive={false}
                fabRef={{current: null}}
                onPress={jest.fn()}
            />
        </NavigationContainer>,
    );
}

describe('FABButtons', () => {
    it('shows both the receipt and create buttons when the window is tall enough for the side rail', () => {
        // Given a wide layout whose window fits every side rail item above both buttons
        renderButtons({windowHeight: variables.navigationTabBarReceiptButtonMinWindowHeight});

        // Then the quick-scan receipt button is shown next to the create button
        expect(screen.queryByTestId('floating-receipt-button')).toBeOnTheScreen();
        expect(screen.getByTestId('floating-action-button')).toBeOnTheScreen();
    });

    it('keeps only the create button when the window is too short, so the buttons do not cover the side rail items', () => {
        // Given a wide layout one pixel shorter than the side rail needs for both buttons
        renderButtons({windowHeight: variables.navigationTabBarReceiptButtonMinWindowHeight - 1});

        // Then the receipt button is hidden, and scanning stays reachable from the create button's menu
        expect(screen.queryByTestId('floating-receipt-button')).not.toBeOnTheScreen();
        expect(screen.getByTestId('floating-action-button')).toBeOnTheScreen();
    });
});
