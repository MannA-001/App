import {fireEvent, render, screen} from '@testing-library/react-native';

import ComposeProviders from '@components/ComposeProviders';
import {LocaleContextProvider} from '@components/LocaleContextProvider';
import OnyxListItemProvider from '@components/OnyxListItemProvider';

import {setDraftValues} from '@libs/actions/FormActions';
import Navigation from '@libs/Navigation/Navigation';

import MissingPersonalDetailsContent from '@pages/MissingPersonalDetails/MissingPersonalDetailsContent';

import CONST from '@src/CONST';
import IntlStore from '@src/languages/IntlStore';
import ONYXKEYS from '@src/ONYXKEYS';

import {PortalProvider} from '@gorhom/portal';
import React from 'react';
import Onyx from 'react-native-onyx';

import * as TestHelper from '../utils/TestHelper';
import waitForBatchedUpdatesWithAct from '../utils/waitForBatchedUpdatesWithAct';

jest.mock('@react-navigation/native', () => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const actualNav = jest.requireActual('@react-navigation/native');
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    return {
        ...actualNav,
        useRoute: () => ({key: 'test-route', name: 'MissingPersonalDetails', params: {subPage: 'legal-name'}}),
        useNavigation: () => ({setParams: jest.fn(), isFocused: () => true, addListener: () => () => {}}),
        usePreventRemove: jest.fn(),
    };
});

jest.mock('@libs/Navigation/Navigation', () => ({
    __esModule: true,
    default: {
        navigate: jest.fn(),
        goBack: jest.fn(),
        closeRHPFlow: jest.fn(),
        getTopmostReportId: jest.fn(() => undefined),
        getActiveRoute: jest.fn(() => ''),
        getActiveRouteWithoutParams: jest.fn(() => ''),
        isNavigationReady: jest.fn(() => Promise.resolve()),
        isTopmostRouteModalScreen: jest.fn(() => false),
    },
}));

jest.mock('@components/MultifactorAuthentication/Context', () => ({
    useMultifactorAuthentication: () => ({executeScenario: jest.fn()}),
}));

jest.mock('@pages/MissingPersonalDetails/PINContext', () => ({
    usePINState: () => ({PIN: '', isConfirmStep: false}),
    usePINActions: () => ({setIsConfirmStep: jest.fn()}),
}));

const DRAFT = {legalFirstName: 'Jane', legalLastName: 'Doe'};

describe('MissingPersonalDetailsContent', () => {
    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
        return IntlStore.load(CONST.LOCALES.EN);
    });

    afterEach(async () => {
        jest.clearAllMocks();
        await Onyx.clear();
    });

    it('keeps the entered values when the flow is closed with Back on the first step', async () => {
        // Given the user typed their legal name on the first step, which the form saved as a draft
        await setDraftValues(ONYXKEYS.FORMS.PERSONAL_DETAILS_FORM, DRAFT);
        render(
            <ComposeProviders components={[OnyxListItemProvider, LocaleContextProvider]}>
                <PortalProvider>
                    <MissingPersonalDetailsContent
                        privatePersonalDetails={undefined}
                        draftValues={undefined}
                        onComplete={jest.fn()}
                        cardID=""
                        basePath="settings/wallet"
                    />
                </PortalProvider>
            </ComposeProviders>,
        );
        await waitForBatchedUpdatesWithAct();

        // When they press the header Back button on that first step
        fireEvent.press(screen.getByLabelText(TestHelper.translateLocal('common.back')));
        await waitForBatchedUpdatesWithAct();

        // Then the flow closes but the draft survives, so reopening "Add details" resumes with the same values
        expect(Navigation.closeRHPFlow).toHaveBeenCalledTimes(1);
        expect(await Onyx.get(ONYXKEYS.FORMS.PERSONAL_DETAILS_FORM_DRAFT)).toEqual(expect.objectContaining(DRAFT));
    });
});
