import {render} from '@testing-library/react-native';

import useDiscardChangesConfirmation from '@hooks/useDiscardChangesConfirmation';

import CreateFieldsPage from '@pages/workspace/fields/CreateFieldsPage';

import {setInitialCreateReportFieldsForm} from '@userActions/Policy/ReportField';

import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import INPUT_IDS from '@src/types/form/WorkspaceReportFieldForm';

import React from 'react';
import Onyx from 'react-native-onyx';

import waitForBatchedUpdatesWithAct from '../utils/waitForBatchedUpdatesWithAct';

jest.mock('@hooks/useDiscardChangesConfirmation', () => jest.fn(() => ({suppressDiscardPrompt: jest.fn()})));
jest.mock('@libs/Navigation/Navigation', () => ({
    goBack: jest.fn(),
    navigate: jest.fn(),
}));
jest.mock(
    '@pages/workspace/AccessOrNotFoundWrapper',
    () =>
        ({children}: {children: React.ReactNode}) =>
            children,
);
// The form needs a navigator; this test checks only what the page passes to the discard hook
jest.mock(
    '@components/Form/FormProvider',
    () =>
        ({children}: {children: (props: {inputValues: Record<string, string>}) => React.ReactNode}) =>
            children({inputValues: {}}),
);
jest.mock('@components/Form/InputWrapper', () => () => null);
jest.mock(
    '@components/ScreenWrapper',
    () =>
        ({children}: {children: React.ReactNode}) =>
            children,
);

const policyID = '1';

function renderPage() {
    return render(
        <CreateFieldsPage
            policy={undefined}
            policyID={policyID}
            isInvoiceField={false}
            listValuesRoute={ROUTES.WORKSPACE_REPORT_FIELDS_LIST_VALUES.getRoute(policyID)}
            getTypeSelectorRoute={ROUTES.WORKSPACE_REPORT_FIELDS_TYPE_SELECTOR.getRoute}
            initialListValueRoute={ROUTES.WORKSPACE_CREATE_REPORT_FIELD.getRoute(policyID)}
            featureName={CONST.POLICY.MORE_FEATURES.ARE_REPORT_FIELDS_ENABLED}
            testID="CreateFieldsPage"
        />,
    );
}

function getLastDiscardOptions() {
    return jest.mocked(useDiscardChangesConfirmation).mock.lastCall?.[0];
}

describe('CreateFieldsPage discard prompt', () => {
    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
    });

    beforeEach(async () => {
        jest.clearAllMocks();
        await Onyx.clear();
        // Given the admin just pressed Add field, which resets the form draft
        setInitialCreateReportFieldsForm();
        await waitForBatchedUpdatesWithAct();
    });

    it('guards the whole create flow, so dismissing the RHP from List values prompts', async () => {
        // Given the admin added list values for a new List field, which live only in the form draft until Save on Add field
        await Onyx.merge(ONYXKEYS.FORMS.WORKSPACE_REPORT_FIELDS_FORM_DRAFT, {
            [INPUT_IDS.NAME]: 'Department',
            [INPUT_IDS.TYPE]: CONST.REPORT_FIELD_TYPES.LIST,
            [INPUT_IDS.LIST_VALUES]: ['Sales', 'Ops'],
            [INPUT_IDS.DISABLED_LIST_VALUES]: [false, false],
        });

        // When the Add field page renders under the List values screen
        renderPage();
        await waitForBatchedUpdatesWithAct();

        // Then it reports unsaved changes and keeps prompting while List values is open on top of it,
        // because the next Add field press wipes this draft
        const options = getLastDiscardOptions();
        expect(options?.shouldPromptWhenUnfocused).toBe(true);
        expect(options?.getHasUnsavedChanges()).toBe(true);
    });

    it('does not prompt when the admin has entered nothing yet', async () => {
        // Given the draft holds only the empty values Add field starts with
        // When the page renders
        renderPage();
        await waitForBatchedUpdatesWithAct();

        // Then closing it loses nothing, so it must not ask
        expect(getLastDiscardOptions()?.getHasUnsavedChanges()).toBe(false);
    });
});
