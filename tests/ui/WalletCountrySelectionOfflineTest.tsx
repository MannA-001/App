import {render, screen} from '@testing-library/react-native';

import ComposeProviders from '@components/ComposeProviders';
import {LocaleContextProvider} from '@components/LocaleContextProvider';
import OnyxListItemProvider from '@components/OnyxListItemProvider';

import CollectDepositAccountCountrySelection from '@pages/settings/Wallet/CollectDepositAccount/subPages/CountrySelection';
import type CollectDepositAccountSubPageProps from '@pages/settings/Wallet/CollectDepositAccount/types';
import InternationalCountrySelection from '@pages/settings/Wallet/InternationalDepositAccount/subPages/CountrySelection';
import type InternationalSubPageProps from '@pages/settings/Wallet/InternationalDepositAccount/types';
import {getFieldsMap} from '@pages/settings/Wallet/InternationalDepositAccount/utils';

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

const subPageProps = {isEditing: false, onNext: jest.fn(), onMove: jest.fn()};

function renderOffline(page: React.ReactElement) {
    render(<ComposeProviders components={[OnyxListItemProvider, LocaleContextProvider]}>{page}</ComposeProviders>);
    return waitForBatchedUpdatesWithAct();
}

describe('Wallet country selection while offline', () => {
    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
    });

    it('shows the bundled countries on the Add bank account country step and only blocks moving on', async () => {
        // Given the user is offline on the country step that Get reimbursed opens for an account with no collecting workspace
        const props: InternationalSubPageProps = {
            ...subPageProps,
            formValues: {bankCountry: 'GB'},
            // A fresh flow has no Corpay fields yet, so Next would fetch them for the picked country
            fieldsMap: getFieldsMap(undefined),
        };

        // When the step renders
        await renderOffline(<InternationalCountrySelection {...props} />);

        // Then the countries show, because they are bundled, instead of the offline blocking screen
        expect(screen.queryByText('You appear to be offline.')).not.toBeOnTheScreen();
        expect(screen.getByText('United Kingdom')).toBeOnTheScreen();

        // And Next stays disabled, because pressing it fetches the Corpay fields for the country
        expect(screen.getByRole('button', {name: 'Next'})).toBeDisabled();
    });

    it('shows the bundled countries on the collect deposit account country step', async () => {
        // Given the user is offline on the country step that Get reimbursed opens when a workspace collects deposit accounts
        const props: CollectDepositAccountSubPageProps = {...subPageProps, formValues: {bankCountry: 'GB'}, fieldsMap: {}, fieldsType: ''};

        // When the step renders
        await renderOffline(<CollectDepositAccountCountrySelection {...props} />);

        // Then the countries show instead of the offline blocking screen
        expect(screen.queryByText('You appear to be offline.')).not.toBeOnTheScreen();
        expect(screen.getByText('United Kingdom')).toBeOnTheScreen();

        // And Next stays disabled, so the step can't move on offline
        expect(screen.getByRole('button', {name: 'Next'})).toBeDisabled();
    });
});
