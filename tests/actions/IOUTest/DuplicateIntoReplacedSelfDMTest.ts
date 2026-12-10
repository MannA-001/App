import type {RenderAPI} from '@testing-library/react-native';

import {bulkDuplicateExpenses} from '@libs/actions/IOU/Duplicate';
import initOnyxDerivedValues from '@libs/actions/OnyxDerived';
import {createTransactionThreadReport} from '@libs/actions/Report';
import '@libs/actions/replaceOptimisticReportWithActualReport';
import {WRITE_COMMANDS} from '@libs/API/types';

import CONST from '@src/CONST';
import IntlStore from '@src/languages/IntlStore';
import OnyxUpdateManager from '@src/libs/actions/OnyxUpdateManager';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Transaction} from '@src/types/onyx';

import Onyx from 'react-native-onyx';

import type {MockFetch} from '../../utils/TestHelper';

import createRandomReportAction from '../../utils/collections/reportActions';
import {createRandomReport} from '../../utils/collections/reports';
import createRandomTransaction from '../../utils/collections/transaction';
import getOnyxValue from '../../utils/getOnyxValue';
import initCurrencyListContext from '../../utils/initCurrencyListContext';
import * as TestHelper from '../../utils/TestHelper';
import {formatPhoneNumber, getCurrencyDecimalsLocal} from '../../utils/TestHelper';
import waitForBatchedUpdates from '../../utils/waitForBatchedUpdates';

jest.mock('@src/libs/Navigation/Navigation', () => ({
    navigate: jest.fn(),
    dismissModal: jest.fn(),
    goBack: jest.fn(),
    getTopmostReportId: jest.fn(),
    setNavigationActionToMicrotaskQueue: jest.fn(),
    removeScreenByKey: jest.fn(),
    isNavigationReady: jest.fn(() => Promise.resolve()),
    getReportRouteByID: jest.fn(),
    getActiveRouteWithoutParams: jest.fn(),
    getActiveRoute: jest.fn(() => ''),
    setParams: jest.fn(),
    navigationRef: {isReady: jest.fn(() => false), getRootState: jest.fn(), getCurrentRoute: jest.fn()},
}));
jest.mock('@react-navigation/native');
jest.mock('@libs/Navigation/helpers/isSearchTopmostFullScreenRoute', () => jest.fn());

const RORY_EMAIL = 'rory@expensifail.com';
const RORY_ACCOUNT_ID = 3;
const EXISTING_SELF_DM_ID = '777000777';

OnyxUpdateManager();

type TrackExpenseRequest = {chatReportID?: string; optimisticReportID?: string};

function duplicate(transactions: Transaction[]) {
    bulkDuplicateExpenses({
        isVendorMatchingBetaEnabled: false,
        personalDetailsByLogins: {[RORY_EMAIL]: {accountID: RORY_ACCOUNT_ID, login: RORY_EMAIL}},
        getCurrencyDecimals: getCurrencyDecimalsLocal,
        transactionIDs: transactions.map((t) => t.transactionID),
        allTransactions: Object.fromEntries(transactions.map((t) => [`${ONYXKEYS.COLLECTION.TRANSACTION}${t.transactionID}`, t])),
        sourcePolicyIDMap: {},
        targetPolicy: undefined,
        targetPolicyCategories: {},
        targetPolicyTags: {},
        targetReport: undefined,
        personalDetails: {},
        isASAPSubmitBetaEnabled: false,
        introSelected: undefined,
        quickAction: undefined,
        policyRecentlyUsedCurrencies: [],
        isSelfTourViewed: true,
        transactionDrafts: {},
        recentWaypoints: [],
        currentUser: {accountID: RORY_ACCOUNT_ID, email: RORY_EMAIL},
        currentUserPersonalDetails: {accountID: RORY_ACCOUNT_ID, login: RORY_EMAIL},
        currentUserLocalCurrency: CONST.CURRENCY.USD,
        isTrackIntentUser: false,
        delegateAccountID: undefined,
        policyTagList: {},
        formatPhoneNumber,
        participantsPolicyTags: {},
        conciergeChat: undefined,
        rules: undefined,
    });
}

describe('duplicating unreported expenses after the server replaced the optimistic self DM', () => {
    let mockFetch: MockFetch;
    let currencyListProvider: RenderAPI;
    const trackRequests: TrackExpenseRequest[] = [];

    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
        initOnyxDerivedValues();
        IntlStore.load(CONST.LOCALES.EN);
        return waitForBatchedUpdates();
    });

    beforeEach(async () => {
        mockFetch = TestHelper.createGlobalFetchMock();
        global.fetch = mockFetch;
        await Onyx.clear();
        currencyListProvider = await initCurrencyListContext({
            keys: ONYXKEYS,
            initialKeyStates: {
                [ONYXKEYS.SESSION]: {accountID: RORY_ACCOUNT_ID, email: RORY_EMAIL},
                [ONYXKEYS.PERSONAL_DETAILS_LIST]: {[RORY_ACCOUNT_ID]: {accountID: RORY_ACCOUNT_ID, login: RORY_EMAIL}},
            },
        });
        // Like the real server, TrackExpense with a new optimistic self DM answers with the user's existing self DM as preexistingReportID
        mockFetch.mockAPICommand(WRITE_COMMANDS.TRACK_EXPENSE, (params: TrackExpenseRequest) => {
            trackRequests.push({chatReportID: params.chatReportID, optimisticReportID: params.optimisticReportID});
            if (params.chatReportID && params.chatReportID !== EXISTING_SELF_DM_ID) {
                return {jsonCode: 404, message: 'Report not found.'};
            }
            if (!params.optimisticReportID || params.optimisticReportID === EXISTING_SELF_DM_ID) {
                return {onyxData: []};
            }
            return {
                onyxData: [
                    {onyxMethod: Onyx.METHOD.MERGE, key: `${ONYXKEYS.COLLECTION.REPORT}${params.optimisticReportID}`, value: {preexistingReportID: EXISTING_SELF_DM_ID}},
                    {
                        onyxMethod: Onyx.METHOD.MERGE,
                        key: `${ONYXKEYS.COLLECTION.REPORT}${EXISTING_SELF_DM_ID}`,
                        value: {
                            ...createRandomReport(1, CONST.REPORT.CHAT_TYPE.SELF_DM),
                            reportID: EXISTING_SELF_DM_ID,
                            participants: {[RORY_ACCOUNT_ID]: {notificationPreference: CONST.REPORT.NOTIFICATION_PREFERENCE.ALWAYS}},
                        },
                    },
                ],
            };
        });
    });

    afterEach(() => {
        currencyListProvider.unmount();
        trackRequests.length = 0;
    });

    it('sends later duplicates to the real self DM after the server replaced the optimistic one', async () => {
        const makeUnreported = (index: number): Transaction => ({
            ...createRandomTransaction(index),
            reportID: CONST.REPORT.UNREPORTED_REPORT_ID,
            amount: -100 * (index + 1),
            currency: CONST.CURRENCY.USD,
        });

        // Given the user duplicated an unreported expense while their self DM wasn't loaded, so the client made an optimistic one and the server answered with the real one
        duplicate([makeUnreported(1)]);
        await waitForBatchedUpdates();
        const replacedSelfDMReportID = trackRequests.at(0)?.optimisticReportID;
        expect(replacedSelfDMReportID).toBeTruthy();
        expect(replacedSelfDMReportID).not.toBe(EXISTING_SELF_DM_ID);

        // And they then opened another unreported expense from Search, which builds its thread under the stored self DM
        const otherExpense = makeUnreported(2);
        createTransactionThreadReport({
            introSelected: undefined,
            currentUserLogin: RORY_EMAIL,
            currentUserAccountID: RORY_ACCOUNT_ID,
            iouReportAction: {
                ...createRandomReportAction(2),
                actionName: CONST.REPORT.ACTIONS.TYPE.IOU,
                actorAccountID: RORY_ACCOUNT_ID,
            },
            transaction: otherExpense,
            personalDetails: {},
            conciergeChat: undefined,
            isOwnedByCurrentUser: true,
        });
        await waitForBatchedUpdates();

        // When they duplicate more unreported expenses
        trackRequests.length = 0;
        duplicate([makeUnreported(3), makeUnreported(4)]);
        await waitForBatchedUpdates();

        // Then no copy is sent to the replaced optimistic self DM, which the server answers with a 404
        expect(trackRequests).toHaveLength(2);
        for (const request of trackRequests) {
            expect(request.chatReportID).toBe(EXISTING_SELF_DM_ID);
            expect(request.optimisticReportID).toBeUndefined();
        }
    });

    it('sends duplicates made while the first batch is still sending to a self DM the server has', async () => {
        const makeUnreported = (index: number): Transaction => ({
            ...createRandomTransaction(index),
            reportID: CONST.REPORT.UNREPORTED_REPORT_ID,
            amount: -100 * (index + 1),
            currency: CONST.CURRENCY.USD,
        });
        let releaseHeldRequest: (() => void) | undefined;
        let fetchCount = 0;
        global.fetch = (...args: Parameters<typeof fetch>) => {
            fetchCount += 1;
            if (fetchCount !== 2) {
                return mockFetch(...args);
            }
            return new Promise<Response>((resolve) => {
                releaseHeldRequest = () => resolve(mockFetch(...args));
            });
        };

        // Given the user duplicated two unreported expenses while their self DM wasn't loaded, and the server mapped the optimistic self DM
        // in its first answer while the second copy is still being sent, so that answer's report data waits for the queue to finish
        duplicate([makeUnreported(1), makeUnreported(2)]);
        await waitForBatchedUpdates();
        const replacedSelfDMReportID = trackRequests.at(0)?.optimisticReportID;
        expect(releaseHeldRequest).toBeDefined();

        // When they duplicate another expense before the queue finishes
        duplicate([makeUnreported(3)]);
        await waitForBatchedUpdates();
        releaseHeldRequest?.();
        await waitForBatchedUpdates();

        // Then the new copy isn't sent to the optimistic self DM, which the server answers with a 404
        const lateRequest = trackRequests.at(2);
        expect(lateRequest).toBeDefined();
        expect(lateRequest?.chatReportID).not.toBe(replacedSelfDMReportID);
        expect(lateRequest?.optimisticReportID).not.toBe(replacedSelfDMReportID);

        // And once everything is sent, the stored self DM ID names the real self DM
        expect(await getOnyxValue(ONYXKEYS.SELF_DM_REPORT_ID)).toBe(EXISTING_SELF_DM_ID);
    });
});
