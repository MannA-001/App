import {render, screen} from '@testing-library/react-native';

import ComposeProviders from '@components/ComposeProviders';
import {LocaleContextProvider} from '@components/LocaleContextProvider';
import OnyxListItemProvider from '@components/OnyxListItemProvider';

import CountrySelectionList from '@pages/settings/Wallet/CountrySelectionList';

import ONYXKEYS from '@src/ONYXKEYS';

import type * as ReactNavigation from '@react-navigation/native';

import React from 'react';
import Onyx from 'react-native-onyx';

import waitForBatchedUpdatesWithAct from '../utils/waitForBatchedUpdatesWithAct';

jest.mock('@react-navigation/native', () => ({
    ...jest.requireActual<typeof ReactNavigation>('@react-navigation/native'),
    useIsFocused: () => true,
    useFocusEffect: jest.fn(),
}));
jest.mock('@hooks/useNetwork', () => () => ({isOffline: true}));
jest.mock('@src/hooks/useResponsiveLayout');

describe('CountrySelectionList offline', () => {
    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
    });

    it('keeps the bundled country list usable offline and only blocks moving on', async () => {
        // Given the user is offline on the country step of a bank account flow
        const onConfirm = jest.fn();

        // When the country list renders
        render(
            <ComposeProviders components={[OnyxListItemProvider, LocaleContextProvider]}>
                <CountrySelectionList
                    isEditing={false}
                    selectedCountry="GB"
                    countries={['US', 'GB']}
                    onCountrySelected={jest.fn()}
                    onConfirm={onConfirm}
                />
            </ComposeProviders>,
        );
        await waitForBatchedUpdatesWithAct();

        // Then the countries show, because they come from bundled data, and no offline blocking screen replaces them
        expect(screen.queryByText('You appear to be offline.')).not.toBeOnTheScreen();
        expect(screen.getByText('United Kingdom')).toBeOnTheScreen();
        expect(screen.getByText('United States')).toBeOnTheScreen();

        // And Next stays disabled, because the next step needs the server
        expect(screen.getByRole('button', {name: 'Next'})).toBeDisabled();
    });
});
