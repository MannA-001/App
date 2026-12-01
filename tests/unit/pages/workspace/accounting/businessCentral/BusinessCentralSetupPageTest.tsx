import {render} from '@testing-library/react-native';

import type {FormOnyxValues} from '@components/Form/types';

import {connectToBusinessCentral} from '@libs/actions/connections/BusinessCentral';

import BusinessCentralSetupPage from '@pages/workspace/accounting/businessCentral/BusinessCentralSetupPage';

import type ONYXKEYS from '@src/ONYXKEYS';

import React from 'react';

import createMock from '../../../../../utils/createMock';

type Credentials = FormOnyxValues<typeof ONYXKEYS.FORMS.BUSINESS_CENTRAL_CREDENTIALS_FORM>;

type MockFormProviderProps = {
    children: React.ReactNode;
    validate: (values: Credentials) => Record<string, string>;
    onSubmit: (values: Credentials) => void;
    shouldTrimValues?: boolean;
};

const mockForm: {current: Omit<MockFormProviderProps, 'children'> | undefined} = {current: undefined};

jest.mock('@hooks/useLocalize', () => () => ({translate: (key: string) => key}));
jest.mock('@hooks/useThemeStyles', () => jest.fn(() => new Proxy({}, {get: () => ({})})));
jest.mock('@hooks/useAutoFocusInput', () => () => ({inputCallbackRef: jest.fn()}));
jest.mock('@hooks/useOnyx', () => () => [undefined]);
jest.mock('@libs/actions/connections', () => ({isAuthenticationError: jest.fn(() => false)}));
jest.mock('@libs/actions/connections/BusinessCentral', () => ({connectToBusinessCentral: jest.fn()}));
jest.mock('@libs/Navigation/Navigation', () => ({dismissModal: jest.fn()}));
jest.mock(
    '@components/ConnectionLayout',
    () =>
        ({children}: {children: React.ReactNode}) =>
            children,
);
jest.mock('@components/RenderHTML', () => () => null);
jest.mock('@components/Form/InputWrapper', () => () => null);
jest.mock('@components/Form/FormProvider', () => {
    function MockFormProvider({children, validate, onSubmit, shouldTrimValues}: MockFormProviderProps) {
        mockForm.current = {validate, onSubmit, shouldTrimValues};
        return children;
    }
    return MockFormProvider;
});

const POLICY_ID = 'ABC123';
const TENANT_ID = '72f988bf-86f1-41af-91ab-2d7cd011db47';
const CLIENT_ID = '0D3C1A6E-5B8F-4A2C-9E7D-1F2A3B4C5D6E';
const VALID: Credentials = {tenantID: TENANT_ID, environmentName: 'Production', clientID: CLIENT_ID, clientSecret: 'p@ss word~'};

function renderPage() {
    render(<BusinessCentralSetupPage {...createMock<React.ComponentProps<typeof BusinessCentralSetupPage>>({route: {params: {policyID: POLICY_ID}}})} />);
    if (!mockForm.current) {
        throw new Error('Form was not rendered');
    }
    return mockForm.current;
}

describe('BusinessCentralSetupPage', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockForm.current = undefined;
    });

    it.each([
        ['tenantID', 'abc', 'workspace.businessCentral.invalidTenantID'],
        ['tenantID', '72f988bf-86f1-41af-91ab-2d7cd011db4', 'workspace.businessCentral.invalidTenantID'],
        ['tenantID', '72f988bf86f141af91ab2d7cd011db47', 'workspace.businessCentral.invalidTenantID'],
        ['clientID', '0D3C1A6E-5B8F-4A2C-9E7D-1F2A3B4C5D6G', 'workspace.businessCentral.invalidClientID'],
        ['clientID', '{0D3C1A6E-5B8F-4A2C-9E7D-1F2A3B4C5D6E}', 'workspace.businessCentral.invalidClientID'],
    ] as const)('rejects a malformed %s (%s) with guidance on where to find it', (inputID, value, errorKey) => {
        // Given the credentials form
        const {validate} = renderPage();

        // When one ID is filled in but is not a complete, hyphenated GUID (too short, no hyphens, a non-hex character, braces)
        const errors = validate({...VALID, [inputID]: value});

        // Then only that field gets the error naming the Microsoft Entra ID, so the form is not submitted
        expect(errors).toEqual({[inputID]: errorKey});
    });

    it.each(['', '   '])('keeps the required error for an empty or whitespace-only ID ("%s")', (value) => {
        // Given the credentials form
        const {validate} = renderPage();

        // When both IDs are empty or only spaces
        const errors = validate({...VALID, tenantID: value, clientID: value});

        // Then they are reported as missing rather than malformed
        expect(errors).toEqual({tenantID: 'common.error.fieldRequired', clientID: 'common.error.fieldRequired'});
    });

    it('accepts lowercase, uppercase and padded GUIDs', () => {
        // Given the credentials form
        const {validate} = renderPage();

        // When the IDs are valid GUIDs in either case, pasted with surrounding spaces
        const errors = validate({...VALID, tenantID: `  ${TENANT_ID}\n`, clientID: ` ${CLIENT_ID} `});

        // Then there are no errors
        expect(errors).toEqual({});
    });

    it('sends trimmed IDs but the client secret exactly as typed', () => {
        // Given the form does not trim every field on its own, which would also change the secret
        const {onSubmit, shouldTrimValues} = renderPage();
        expect(shouldTrimValues).toBe(false);

        // When valid, padded IDs and a secret with surrounding spaces are submitted
        onSubmit({tenantID: `  ${TENANT_ID} `, environmentName: ' Production ', clientID: `\t${CLIENT_ID}`, clientSecret: ' secret value '});

        // Then the IDs and environment are trimmed and the secret is passed through untouched
        expect(connectToBusinessCentral).toHaveBeenCalledWith(POLICY_ID, {tenantID: TENANT_ID, environmentName: 'Production', clientID: CLIENT_ID, clientSecret: ' secret value '});
    });

    it('still treats a secret made only of spaces as missing', () => {
        // Given the credentials form
        const {validate} = renderPage();

        // When the secret is only spaces
        const errors = validate({...VALID, clientSecret: '   '});

        // Then it is required, as before
        expect(errors).toEqual({clientSecret: 'common.error.fieldRequired'});
    });
});
