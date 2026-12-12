import {act, render} from '@testing-library/react-native';

import OnyxListItemProvider from '@components/OnyxListItemProvider';

import {openDraftWorkspaceRequest} from '@libs/actions/Policy/Policy';
import {changeReportPolicy} from '@libs/actions/Report';
import * as NetworkState from '@libs/NetworkState';

import DynamicReportChangeWorkspacePage from '@pages/DynamicReportChangeWorkspacePage';

import initOnyxDerivedValues from '@userActions/OnyxDerived';

import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Policy, Report, Transaction} from '@src/types/onyx';

import React from 'react';
import Onyx from 'react-native-onyx';

import {setupGlobalFetchMock} from '../utils/TestHelper';
import waitForBatchedUpdatesWithAct from '../utils/waitForBatchedUpdatesWithAct';

const mockFetch = setupGlobalFetchMock();
const {openDraftWorkspaceRequest: requestWorkspace} = jest.requireActual<{openDraftWorkspaceRequest: typeof openDraftWorkspaceRequest}>('@libs/actions/Policy/Policy');
const MEMBER_ACCOUNT_ID = 1;
const MEMBER_EMAIL = 'member@example.com';
const REPORT_ID = 'report1';
const SOURCE_POLICY_ID = 'policyA';
const DESTINATION_POLICY_ID = 'policyC';

let mockSelectRow: ((option: {policyID?: string}) => void) | undefined;
let mockConfirm: (() => void) | undefined;
let mockIsConfirmDisabled: boolean | undefined;

jest.mock('@pages/inbox/report/withReportOrNotFound', () => () => (Component: React.ComponentType) => Component);
// The page renders outside a navigator, so the selection is kept without the screen's focus events
jest.mock(
    '@hooks/useInitialSelection',
    () =>
        <T,>(selection: T) =>
            selection,
);
jest.mock('@components/SelectionList', () => {
    function MockSelectionList({
        onSelectRow,
        confirmButtonOptions,
    }: {
        onSelectRow: (option: {policyID?: string}) => void;
        confirmButtonOptions: {onConfirm: () => void; isDisabled?: boolean};
    }) {
        mockSelectRow = onSelectRow;
        mockConfirm = confirmButtonOptions.onConfirm;
        mockIsConfirmDisabled = confirmButtonOptions.isDisabled;
        return null;
    }
    return MockSelectionList;
});
jest.mock('@components/Search/SearchContext', () => ({
    useSearchQueryContext: () => ({}),
    useSearchResultsContext: () => ({}),
}));
jest.mock('@hooks/useInFlightRequests', () => ({
    useIsAppLoadPending: () => false,
}));
jest.mock('@libs/actions/Policy/Policy', () => ({
    openDraftWorkspaceRequest: jest.fn(),
}));
jest.mock('@libs/actions/Report', () => ({
    changeReportPolicy: jest.fn(),
    changeReportPolicyAndInviteSubmitter: jest.fn(),
    moveIOUReportToPolicy: jest.fn(),
    moveIOUReportToPolicyAndInviteSubmitter: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
    goBack: jest.fn(),
    navigate: jest.fn(),
    getActiveRoute: jest.fn(() => ''),
    getActiveRouteWithoutParams: jest.fn(() => ''),
    isNavigationReady: jest.fn(() => Promise.resolve()),
}));

const report: Report = {
    reportID: REPORT_ID,
    policyID: SOURCE_POLICY_ID,
    type: CONST.REPORT.TYPE.EXPENSE,
    ownerAccountID: MEMBER_ACCOUNT_ID,
    stateNum: CONST.REPORT.STATE_NUM.OPEN,
    statusNum: CONST.REPORT.STATUS_NUM.OPEN,
};

const distanceUnit = {
    unitID: {
        customUnitID: 'unitID',
        name: CONST.CUSTOM_UNITS.NAME_DISTANCE,
        attributes: {unit: CONST.CUSTOM_UNITS.DISTANCE_UNIT_MILES},
        enabled: true,
        rates: {rateC: {customUnitRateID: 'rateC', rate: 76, enabled: true}},
    },
};

function makePolicy(policyID: string, customUnits?: Policy['customUnits']): Policy {
    return {
        id: policyID,
        name: policyID,
        type: CONST.POLICY.TYPE.TEAM,
        role: CONST.POLICY.ROLE.USER,
        owner: 'owner@example.com',
        outputCurrency: CONST.CURRENCY.USD,
        employeeList: {[MEMBER_EMAIL]: {email: MEMBER_EMAIL, role: CONST.POLICY.ROLE.USER}},
        customUnits,
    };
}

const transaction: Transaction = {
    transactionID: 'transaction1',
    currency: CONST.CURRENCY.USD,
    created: '2026-12-01',
    merchant: '10 mi',
    reportID: REPORT_ID,
    amount: -500,
    iouRequestType: CONST.IOU.REQUEST_TYPE.DISTANCE_MANUAL,
    comment: {type: CONST.TRANSACTION.TYPE.CUSTOM_UNIT, customUnit: {name: CONST.CUSTOM_UNITS.NAME_DISTANCE, customUnitRateID: 'rateA', quantity: 10}},
};

async function setUp(destinationCustomUnits: Policy['customUnits'], isDistanceExpense = true) {
    await Onyx.set(ONYXKEYS.SESSION, {accountID: MEMBER_ACCOUNT_ID, email: MEMBER_EMAIL});
    await Onyx.set(ONYXKEYS.PERSONAL_DETAILS_LIST, {[MEMBER_ACCOUNT_ID]: {accountID: MEMBER_ACCOUNT_ID, login: MEMBER_EMAIL}});
    await Onyx.set(`${ONYXKEYS.COLLECTION.REPORT}${REPORT_ID}`, report);
    await Onyx.set(`${ONYXKEYS.COLLECTION.POLICY}${SOURCE_POLICY_ID}`, makePolicy(SOURCE_POLICY_ID, distanceUnit));
    await Onyx.set(`${ONYXKEYS.COLLECTION.POLICY}${DESTINATION_POLICY_ID}`, makePolicy(DESTINATION_POLICY_ID, destinationCustomUnits));
    await Onyx.set(
        `${ONYXKEYS.COLLECTION.TRANSACTION}${transaction.transactionID}`,
        isDistanceExpense ? transaction : {...transaction, iouRequestType: CONST.IOU.REQUEST_TYPE.MANUAL, comment: {}},
    );
    await waitForBatchedUpdatesWithAct();
    render(
        <OnyxListItemProvider>
            {/* @ts-expect-error -- the HOC is mocked to a pass-through, so the page only needs its report */}
            <DynamicReportChangeWorkspacePage report={report} />
        </OnyxListItemProvider>,
    );
    await waitForBatchedUpdatesWithAct();
}

describe('DynamicReportChangeWorkspacePage', () => {
    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
        initOnyxDerivedValues();
    });

    beforeEach(async () => {
        jest.clearAllMocks();
        mockSelectRow = undefined;
        mockConfirm = undefined;
        mockIsConfirmDisabled = undefined;
        await Onyx.clear();
    });

    it('loads the distance rates of a workspace the member has not opened when it is picked', async () => {
        // Given a member's distance expense and a destination workspace whose copy on this device has no rates (never opened)
        await setUp(undefined);

        // When the member picks that workspace
        act(() => mockSelectRow?.({policyID: DESTINATION_POLICY_ID}));
        await waitForBatchedUpdatesWithAct();

        // Then its rates are requested before Save, so the move can price the expense at the new rate
        expect(openDraftWorkspaceRequest).toHaveBeenCalledTimes(1);
        expect(openDraftWorkspaceRequest).toHaveBeenCalledWith(DESTINATION_POLICY_ID);
    });

    it('keeps Save disabled until the picked workspace has finished loading', async () => {
        // Given a distance expense and a destination workspace whose rates are still being read
        await setUp(undefined);
        act(() => mockSelectRow?.({policyID: DESTINATION_POLICY_ID}));
        await act(() => Onyx.set(`${ONYXKEYS.COLLECTION.RAM_ONLY_IS_LOADING_DRAFT_WORKSPACE}${DESTINATION_POLICY_ID}`, true));
        await waitForBatchedUpdatesWithAct();

        // Then Save can't run the move yet, because it would price the expense without the new rates
        expect(mockIsConfirmDisabled).toBe(true);

        // When the read finishes
        await act(() => Onyx.set(`${ONYXKEYS.COLLECTION.RAM_ONLY_IS_LOADING_DRAFT_WORKSPACE}${DESTINATION_POLICY_ID}`, false));
        await waitForBatchedUpdatesWithAct();

        // Then Save is available again
        expect(mockIsConfirmDisabled).toBe(false);
    });

    it('allows a move offline if connectivity drops while the destination read is pending', async () => {
        // Given a member waiting for an uncached workspace's rates
        await setUp(undefined);
        jest.mocked(openDraftWorkspaceRequest).mockImplementationOnce(requestWorkspace);
        mockFetch.pause();
        try {
            act(() => mockSelectRow?.({policyID: DESTINATION_POLICY_ID}));
            await waitForBatchedUpdatesWithAct();
            expect(mockIsConfirmDisabled).toBe(true);

            // When the device goes offline before the server responds
            act(() => NetworkState.setForceOffline(true));
            await waitForBatchedUpdatesWithAct();

            // Then the member can save without waiting for connectivity
            expect(mockIsConfirmDisabled).toBe(false);
            act(() => mockConfirm?.());
            expect(changeReportPolicy).toHaveBeenCalled();
        } finally {
            act(() => NetworkState.setForceOffline(false));
            await act(async () => mockFetch.resume());
            await waitForBatchedUpdatesWithAct();
        }
    });

    it('passes the newly loaded destination rates to the move action on the first Save', async () => {
        // Given a cold workspace whose rates arrive with the read
        await setUp(undefined);
        jest.mocked(openDraftWorkspaceRequest).mockImplementationOnce(requestWorkspace);
        mockFetch.mockAPICommand('OpenDraftWorkspaceRequest', () => ({
            jsonCode: 200,
            onyxData: [{onyxMethod: Onyx.METHOD.MERGE, key: `${ONYXKEYS.COLLECTION.POLICY}${DESTINATION_POLICY_ID}`, value: {customUnits: distanceUnit}}],
        }));

        // When the member picks the destination and saves after the response
        act(() => mockSelectRow?.({policyID: DESTINATION_POLICY_ID}));
        await waitForBatchedUpdatesWithAct();
        expect(mockIsConfirmDisabled).toBe(false);
        act(() => mockConfirm?.());

        // Then the move sees the updated workspace, including its rate
        expect(changeReportPolicy).toHaveBeenCalledWith(expect.objectContaining({policy: expect.objectContaining({id: DESTINATION_POLICY_ID, customUnits: distanceUnit})}));
    });

    it.each([
        ['the workspace rates are already loaded', distanceUnit, true],
        ['the report has no distance expense', undefined, false],
    ])('does not request the workspace when %s', async (_, destinationCustomUnits, isDistanceExpense) => {
        // Given a destination that either has its rates on this device or isn't needed for pricing
        await setUp(destinationCustomUnits, isDistanceExpense);

        // When the member picks it and saves
        act(() => mockSelectRow?.({policyID: DESTINATION_POLICY_ID}));
        await waitForBatchedUpdatesWithAct();
        act(() => mockConfirm?.());

        // Then no extra read is made
        expect(changeReportPolicy).toHaveBeenCalled();
        expect(openDraftWorkspaceRequest).not.toHaveBeenCalled();
    });
});
