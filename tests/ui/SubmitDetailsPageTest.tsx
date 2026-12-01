/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-call */
/* eslint-disable @typescript-eslint/no-unsafe-return */
import {act, fireEvent, render, screen} from '@testing-library/react-native';

import {readFileAsync} from '@libs/fileDownload/FileUtils';
import getCurrentPosition from '@libs/getCurrentPosition';
import getIsNarrowLayout from '@libs/getIsNarrowLayout';
import Log from '@libs/Log';
import isSearchTopmostFullScreenRoute from '@libs/Navigation/helpers/isSearchTopmostFullScreenRoute';
import Navigation from '@libs/Navigation/Navigation';
import ReceiptStorage from '@libs/ReceiptStorage';
import {getReportOrDraftReport} from '@libs/ReportUtils';
import {Scheduler} from '@libs/Scheduler';
import {getSearchKeyForDataType} from '@libs/SearchKeyUtils';
import {buildCannedSearchQuery, buildSearchQueryJSON, getCurrentSearchQueryJSON} from '@libs/SearchQueryUtils';

import SubmitDetailsPage from '@pages/Share/SubmitDetailsPage';

import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import SCREENS from '@src/SCREENS';
import type {Report, Transaction} from '@src/types/onyx';

import React from 'react';
import Onyx from 'react-native-onyx';
import {check} from 'react-native-permissions';

import type * as FileUtilsModule from '../../src/libs/fileDownload/FileUtils';
import type * as SearchQueryUtils from '../../src/libs/SearchQueryUtils';
import type * as MockUseConfirmModalUtil from '../utils/mockUseConfirmModal';

import * as MoneyRequest from '../../src/libs/actions/IOU/MoneyRequest';
import * as TrackExpense from '../../src/libs/actions/IOU/TrackExpense';
import cleanupAndNavigateAfterExpenseCreate from '../../src/libs/Navigation/helpers/cleanupAndNavigateAfterExpenseCreate';
import createMock from '../utils/createMock';
import {getShowConfirmModalOption, mockShowConfirmModal, resetMockConfirmModal, resolveShowConfirmModal} from '../utils/mockUseConfirmModal';
import waitForBatchedUpdates from '../utils/waitForBatchedUpdates';
import waitForBatchedUpdatesWithAct from '../utils/waitForBatchedUpdatesWithAct';

type GetReportOrDraftReportFn = typeof getReportOrDraftReport;
type ReportUtilsActual = Record<string, unknown> & {getReportOrDraftReport: GetReportOrDraftReportFn};

jest.mock('@libs/actions/IOU/TrackExpense', () => {
    const actual = jest.requireActual<typeof TrackExpense>('@libs/actions/IOU/TrackExpense');
    return {
        ...actual,
        requestMoney: jest.fn(() => ({iouReport: undefined})),
        trackExpense: jest.fn(),
    };
});

// Pass-through spies so a test can stop the page from re-seeding the draft transaction.
jest.mock('@libs/actions/IOU/MoneyRequest', () => {
    const actual = jest.requireActual<typeof MoneyRequest>('@libs/actions/IOU/MoneyRequest');
    return {
        ...actual,
        initMoneyRequest: jest.fn(actual.initMoneyRequest),
        setMoneyRequestParticipantsFromReport: jest.fn(actual.setMoneyRequestParticipantsFromReport),
    };
});

jest.mock('@libs/ReportUtils', () => {
    const actual = jest.requireActual<ReportUtilsActual>('@libs/ReportUtils');
    return {
        ...actual,
        getReportOrDraftReport: jest.fn(actual.getReportOrDraftReport),
    };
});

// Guards against error #1: cleanup navigation targeting a different transaction than requestMoney created.
jest.mock('@libs/Navigation/helpers/cleanupAndNavigateAfterExpenseCreate', () => jest.fn());

jest.mock('@libs/fileDownload/FileUtils', () => {
    const actual = jest.requireActual<typeof FileUtilsModule>('@libs/fileDownload/FileUtils');
    return {
        ...actual,
        // Drives confirm → performUpload → finishRequestAndNavigate for tests #1, #2, #3, and #4.
        readFileAsync: jest.fn((_uri: string, name: string, onSuccess: (file: {name: string; uri: string}) => void) => {
            onSuccess({name, uri: 'file://test-receipt.jpg'});
        }),
    };
});

// Jest resolves the bare specifier to the web no-op, so mock the shape and let each test opt into the native move.
jest.mock('@libs/ReceiptStorage', () => ({
    __esModule: true,
    default: {
        adopt: jest.fn((uriOrPath: string) => Promise.resolve(uriOrPath)),
        toLocalUri: jest.fn((durableName: string) => durableName),
        retain: jest.fn(),
        resolve: jest.fn((source: string) => source),
    },
}));

jest.mock('@libs/getCurrentPosition', () => jest.fn());

// Lets tests answer the location permission prompt the way a user would, instead of showing a real modal.
jest.mock('@hooks/useConfirmModal', () => {
    const {default: mockUseConfirmModal} = jest.requireActual<typeof MockUseConfirmModalUtil>('../utils/mockUseConfirmModal');
    return mockUseConfirmModal;
});

jest.mock('@hooks/useNetwork', () => jest.fn(() => ({isOffline: false})));

jest.mock('@hooks/useCurrentUserPersonalDetails', () => jest.fn(() => ({accountID: 1, login: 'tester@example.com', displayName: 'Tester'})));

jest.mock('@hooks/usePolicyForTransaction', () => jest.fn(() => ({policy: undefined})));

jest.mock('@hooks/usePersonalPolicy', () => jest.fn(() => undefined));

jest.mock('@hooks/usePrivateIsArchivedMap', () => jest.fn(() => ({})));

jest.mock('@hooks/useReportAttributes', () => jest.fn(() => ({})));

jest.mock('@hooks/useReportIsArchived', () => jest.fn(() => false));

// `type: 'chat'` is the CONST.REPORT.TYPE.CHAT literal — inlined because jest.mock factories can't reference imports.
// eslint-disable-next-line @typescript-eslint/naming-convention -- numeric account IDs are the Onyx participants key shape
jest.mock('@hooks/useReportOrReportDraft', () => jest.fn((reportID?: string) => (reportID ? {reportID, participants: {1: {}, 2: {}}, type: 'chat'} : undefined)));

jest.mock('@libs/getIsNarrowLayout', () => jest.fn(() => true));

jest.mock('@libs/Navigation/TransitionTracker', () => ({
    runAfterTransitions: jest.fn(({callback}: {callback: () => void}) => {
        callback();
        return {cancel: jest.fn()};
    }),
}));

jest.mock('@libs/Navigation/helpers/isSearchTopmostFullScreenRoute', () => jest.fn(() => false));

// Lets a test put a given Search query behind the share modal.
jest.mock('@libs/SearchQueryUtils', () => {
    const actual = jest.requireActual<typeof SearchQueryUtils>('@libs/SearchQueryUtils');
    return {...actual, getCurrentSearchQueryJSON: jest.fn(() => undefined)};
});

jest.mock('@libs/Navigation/helpers/isReportTopmostSplitNavigator', () => jest.fn(() => false));

jest.mock('@libs/Navigation/helpers/isReportOpenInRHP', () => jest.fn(() => false));

jest.mock('@libs/Scheduler', () => ({
    Scheduler: {
        scheduleWhenIdle: jest.fn((callback: () => void) => {
            callback();
            return {cancel: jest.fn()};
        }),
    },
}));

// Infrastructure for usePreMountDestination (added to SubmitDetailsPage): without these, render throws
// "getTopmostReportId is not a function" and tests never reach their assertions.
jest.mock('@libs/Navigation/Navigation', () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    isNavigationReady: jest.fn(() => Promise.resolve()),
    getReportRouteByID: jest.fn(() => undefined),
    removeScreenByKey: jest.fn(),
    setNavigationActionToMicrotaskQueue: jest.fn((cb: () => void) => cb()),
    dismissModal: jest.fn((options?: {afterTransition?: () => void}) => {
        options?.afterTransition?.();
    }),
    dismissModalWithReport: jest.fn(),
    getActiveRouteWithoutParams: jest.fn(() => ''),
    getActiveRoute: jest.fn(() => ''),
    getTopmostReportId: jest.fn(() => 'report-share-1'),
    getIsFullscreenPreInsertedUnderRHP: jest.fn(() => false),
    getPreMountedFullscreenRouteKey: jest.fn(() => undefined),
    getPreInsertedFullscreenRouteName: jest.fn(() => undefined),
    clearFullscreenPreInsertedFlag: jest.fn(),
    revealRouteBeforeDismissingModal: jest.fn((_route: unknown, options?: {afterTransition?: () => void}) => {
        options?.afterTransition?.();
    }),
    preInsertFullscreenUnderRHP: jest.fn(),
    removePreInsertedFullscreenIfNeeded: jest.fn(),
    navigationRef: {
        getCurrentRoute: jest.fn(() => ({name: 'Share', key: 'Share'})),
        getState: jest.fn(() => ({routes: [{name: 'Share', key: 'Share'}]})),
        getRootState: jest.fn(() => ({routes: [{name: 'Share', key: 'Share'}], stale: false})),
    },
}));

jest.mock('@pages/Share/ShareRootPage', () => ({showErrorAlert: jest.fn()}));

jest.mock('@pages/Share/useShareFileSizeValidation', () => jest.fn());

jest.mock('@components/HeaderWithBackButton', () => {
    const React2 = require('react');
    const {Pressable, Text} = require('react-native');
    return {
        __esModule: true,
        default: ({onBackButtonPress}: {onBackButtonPress?: () => void}) =>
            React2.createElement(Pressable, {testID: 'mock-back-button', onPress: onBackButtonPress}, React2.createElement(Text, null, 'back')),
    };
});

// The props the mocked confirmation list was last rendered with, so tests can assert what the page hands it without
// pulling in the real form. The `mock` prefix is what lets the hoisted jest.mock factory reference it.
let mockConfirmationListProps: Record<string, unknown> = {};

// Mock the confirmation list down to a button that fires onConfirm — isolates the test from the form internals.
jest.mock('@components/MoneyRequestConfirmationList/variants/ScanConfirmationList', () => {
    const React2 = require('react');
    const {Pressable, Text} = require('react-native');
    return {
        __esModule: true,
        default: (props: {onConfirm: (participants?: Array<{accountID: number; login: string}>) => void}) => {
            mockConfirmationListProps = props;
            return React2.createElement(
                Pressable,
                {testID: 'mock-confirm-button', onPress: () => props.onConfirm([{accountID: 2, login: 'participant@example.com'}])},
                React2.createElement(Text, null, 'confirm'),
            );
        },
    };
});

const SHARED_REPORT_ID = 'report-share-1';
const EXPENSES_ROUTE = ROUTES.SEARCH_ROOT.getRoute({
    query: buildCannedSearchQuery({type: CONST.SEARCH.DATA_TYPES.EXPENSE}),
    searchKey: getSearchKeyForDataType(CONST.SEARCH.DATA_TYPES.EXPENSE),
});
const ACCOUNT_ID = 1;
const PARTICIPANT_ACCOUNT_ID = 2;

function createTestReport(): Report {
    return {
        reportID: SHARED_REPORT_ID,
        chatType: CONST.REPORT.CHAT_TYPE.DOMAIN_ALL,
        ownerAccountID: 1,
        type: CONST.REPORT.TYPE.CHAT,
        stateNum: CONST.REPORT.STATE_NUM.OPEN,
        statusNum: CONST.REPORT.STATUS_NUM.OPEN,
        isPinned: false,
        lastVisibleActionCreated: '',
        lastReadTime: '',
        participants: {
            [ACCOUNT_ID]: {notificationPreference: CONST.REPORT.NOTIFICATION_PREFERENCE.ALWAYS, role: CONST.REPORT.ROLE.MEMBER},
            [PARTICIPANT_ACCOUNT_ID]: {notificationPreference: CONST.REPORT.NOTIFICATION_PREFERENCE.ALWAYS, role: CONST.REPORT.ROLE.MEMBER},
        },
    };
}

function createDraftTransaction(): Transaction {
    return {
        transactionID: CONST.IOU.OPTIMISTIC_TRANSACTION_ID,
        amount: 1000,
        currency: 'USD',
        merchant: 'Test Merchant',
        created: '2026-05-21',
        reportID: SHARED_REPORT_ID,
        comment: {comment: ''},
        category: '',
        tag: '',
    } as Transaction;
}

// Seed the shared Onyx state all tests drive: a chat report, a draft transaction, and the shared file.
async function seedShareState() {
    await act(async () => {
        await Onyx.merge(`${ONYXKEYS.COLLECTION.REPORT}${SHARED_REPORT_ID}`, createTestReport());
        await Onyx.merge(`${ONYXKEYS.COLLECTION.TRANSACTION_DRAFT}${CONST.IOU.OPTIMISTIC_TRANSACTION_ID}`, createDraftTransaction());
        await Onyx.merge(ONYXKEYS.SHARE_TEMP_FILE, {content: 'file://shared.jpg', mimeType: 'image/jpeg'});
        // Recent prompt timestamp skips the location-permission modal so onConfirm goes straight to performUpload → finishRequestAndNavigate.
        await Onyx.merge(ONYXKEYS.NVP_LAST_LOCATION_PERMISSION_PROMPT, new Date().toISOString());
        await Onyx.merge(ONYXKEYS.PERSONAL_DETAILS_LIST, {
            [PARTICIPANT_ACCOUNT_ID]: {accountID: PARTICIPANT_ACCOUNT_ID, login: 'participant@example.com', displayName: 'Participant'},
        });
    });
}

// Render the page and press the mocked confirm button — the single entry point submit tests exercise.
async function renderAndConfirm() {
    renderSubmitDetailsPage();
    await waitForBatchedUpdatesWithAct();
    fireEvent.press(screen.getByTestId('mock-confirm-button'));
    await waitForBatchedUpdatesWithAct();
}

function mockPositionAnswer() {
    jest.mocked(getCurrentPosition).mockImplementation(async (success) => {
        success({
            coords: {
                latitude: 40.7128,
                longitude: -74.006,
                altitude: null,
                accuracy: null,
                altitudeAccuracy: null,
                heading: null,
                speed: null,
            },
            timestamp: 0,
        });
    });
}

function getUserLocationFromOnyx(): Promise<unknown> {
    return new Promise((resolve) => {
        const connection = Onyx.connect({
            key: ONYXKEYS.USER_LOCATION,
            callback: (val) => {
                resolve(val);
                connection.unsubscribe();
            },
        });
    });
}

function renderSubmitDetailsPage() {
    return render(
        <SubmitDetailsPage
            route={{key: 'submit-test', name: SCREENS.SHARE.SUBMIT_DETAILS, params: {reportOrAccountID: SHARED_REPORT_ID}}}
            navigation={createMock<React.ComponentProps<typeof SubmitDetailsPage>['navigation']>({})}
        />,
    );
}

function resetNavigationMocksForSubmitDetailsPageTests() {
    jest.mocked(Navigation.getTopmostReportId).mockReturnValue('report-share-1');
    jest.mocked(getIsNarrowLayout).mockReturnValue(true);
    jest.mocked(Navigation.getIsFullscreenPreInsertedUnderRHP).mockReturnValue(false);
    jest.mocked(isSearchTopmostFullScreenRoute).mockReturnValue(false);
    jest.mocked(getCurrentSearchQueryJSON).mockReturnValue(undefined);
    jest.mocked(Navigation.preInsertFullscreenUnderRHP).mockImplementation(() => {
        jest.mocked(Navigation.getIsFullscreenPreInsertedUnderRHP).mockReturnValue(true);
    });
    jest.mocked(Navigation.revealRouteBeforeDismissingModal).mockImplementation((_route: unknown, options?: {afterTransition?: () => void}) => {
        options?.afterTransition?.();
    });
    jest.mocked(Navigation.dismissModal).mockImplementation((options?: {afterTransition?: () => void}) => {
        options?.afterTransition?.();
    });
}

describe('SubmitDetailsPage', () => {
    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS, evictableKeys: [ONYXKEYS.COLLECTION.REPORT_ACTIONS]});
    });

    beforeEach(async () => {
        jest.clearAllMocks();
        jest.mocked(Navigation.getPreMountedFullscreenRouteKey).mockReturnValue(undefined);
        mockConfirmationListProps = {};
        resetMockConfirmModal();
        jest.mocked(check).mockResolvedValue('granted');
        const actualGetReportOrDraftReport = jest.requireActual<ReportUtilsActual>('@libs/ReportUtils').getReportOrDraftReport;
        jest.mocked(getReportOrDraftReport).mockImplementation(actualGetReportOrDraftReport);
        const actualMoneyRequest = jest.requireActual<typeof MoneyRequest>('@libs/actions/IOU/MoneyRequest');
        jest.mocked(MoneyRequest.initMoneyRequest).mockImplementation(actualMoneyRequest.initMoneyRequest);
        jest.mocked(MoneyRequest.setMoneyRequestParticipantsFromReport).mockImplementation(actualMoneyRequest.setMoneyRequestParticipantsFromReport);
        resetNavigationMocksForSubmitDetailsPageTests();
        await Onyx.clear();
        await waitForBatchedUpdates();
        await seedShareState();
    });

    // Error #1 — requestMoney and cleanupAndNavigateAfterExpenseCreate must share one optimisticTransactionID
    // (not the draft placeholder), or post-submit navigation can miss the created expense.
    it('threads the same optimisticTransactionID into requestMoney AND cleanupAndNavigateAfterExpenseCreate (V8 contract)', async () => {
        await renderAndConfirm();

        // A regular chat (not self-DM) routes to requestMoney.
        const requestMoneyArg = jest.mocked(TrackExpense.requestMoney).mock.calls.at(0)?.[0];
        const cleanupArg = jest.mocked(cleanupAndNavigateAfterExpenseCreate).mock.calls.at(0)?.[0];

        expect(requestMoneyArg).toBeDefined();
        expect(cleanupArg).toBeDefined();

        expect(typeof requestMoneyArg?.optimisticTransactionID).toBe('string');
        expect(requestMoneyArg?.optimisticTransactionID).not.toBe(CONST.IOU.OPTIMISTIC_TRANSACTION_ID);
        expect(cleanupArg?.transactionID).toBe(requestMoneyArg?.optimisticTransactionID);
    });

    // Error #2 — share receipts must carry a trace id and log captured/submitted milestones so receipt
    // upload issues can be correlated end-to-end in production logs.
    it('stamps the shared receipt with a trace id and logs the capture and submit milestones with source share', async () => {
        const logInfoSpy = jest.spyOn(Log, 'info').mockImplementation(() => {});

        await renderAndConfirm();

        // The trace id minted at capture travels into the request receipt, so the enqueued and snapshot logs can join back to the capture log.
        const requestMoneyArg = jest.mocked(TrackExpense.requestMoney).mock.calls.at(0)?.[0];
        const receiptTraceId = requestMoneyArg?.transactionParams?.receipt?.receiptTraceId;
        expect(typeof receiptTraceId).toBe('string');
        expect(receiptTraceId).toBeTruthy();

        // Each [Receipt] milestone carries its `event` in the params (Log.info's 3rd arg), so find by event.
        const receiptMilestone = (event: string) =>
            logInfoSpy.mock.calls.map((call) => call[2]).find((params) => typeof params === 'object' && params !== null && 'event' in params && params.event === event);

        // The capture milestone fires for the share entry point.
        expect(receiptMilestone('captured')).toMatchObject({captureSource: 'share', receiptTraceId});

        // The submit milestone maps the fixed draft id to the final transaction id.
        expect(receiptMilestone('submitted')).toMatchObject({
            receiptTraceId,
            draftTransactionID: CONST.IOU.OPTIMISTIC_TRANSACTION_ID,
            transactionID: requestMoneyArg?.optimisticTransactionID,
        });

        logInfoSpy.mockRestore();
    });

    // Error #3 — HEIC shares must upload the converted JPEG from VALIDATED_FILE_OBJECT, not the raw .heic
    // the backend rejects.
    it('uploads the converted JPEG (not the raw HEIC) when the shared file needed validation', async () => {
        // A HEIC share: SHARE_TEMP_FILE holds the raw .heic file, VALIDATED_FILE_OBJECT holds the converted JPEG.
        await act(async () => {
            await Onyx.merge(ONYXKEYS.SHARE_TEMP_FILE, {content: 'file://shared.heic', mimeType: CONST.SHARE_FILE_MIMETYPE.HEIC});
            await Onyx.merge(ONYXKEYS.VALIDATED_FILE_OBJECT, {uri: 'file://converted.jpg', type: CONST.RECEIPT_ALLOWED_FILE_TYPES.JPEG});
        });

        await renderAndConfirm();

        // The upload must read the converted JPEG, never the raw .heic the backend rejects.
        const readFileArg = jest.mocked(readFileAsync).mock.calls.at(0);
        expect(readFileArg?.[0]).toBe('file://converted.jpg');
        expect(readFileArg?.[4]).toBe(CONST.RECEIPT_ALLOWED_FILE_TYPES.JPEG);
    });

    // Error #4 — confirm must wait for HEIC→JPEG conversion; a fast tap must not upload raw HEIC early.
    it('does not upload while a share that needs validation is still awaiting its converted file', async () => {
        // A HEIC share whose conversion has not landed yet: VALIDATED_FILE_OBJECT is empty.
        await act(async () => {
            await Onyx.merge(ONYXKEYS.SHARE_TEMP_FILE, {content: 'file://shared.heic', mimeType: CONST.SHARE_FILE_MIMETYPE.HEIC});
            await Onyx.set(ONYXKEYS.VALIDATED_FILE_OBJECT, undefined);
        });

        await renderAndConfirm();

        // Confirm must bail out (no raw HEIC uploaded) until the converted file is ready.
        expect(jest.mocked(readFileAsync)).not.toHaveBeenCalled();
    });

    // Error #12 — the share extension wipes its folder on the next share, so the read must come from the receipts folder.
    it('adopts the shared file into the receipts folder and uploads from there', async () => {
        // Given a share whose file adopt moves into the receipts folder
        const durableUri = 'file:///Documents/Receipts-Upload/shared_1234.jpg';
        jest.mocked(ReceiptStorage.adopt).mockResolvedValueOnce('shared_1234.jpg');
        jest.mocked(ReceiptStorage.toLocalUri).mockReturnValueOnce(durableUri);

        // When the user confirms the submit
        await renderAndConfirm();

        // Then the upload reads the durable copy, never the app-group path
        expect(ReceiptStorage.adopt).toHaveBeenCalledWith('file://shared.jpg', expect.any(String));
        expect(jest.mocked(readFileAsync).mock.calls.at(0)?.[0]).toBe(durableUri);
    });

    // Error #12b — a failed move must not block the submit: the shared path still works for this session.
    it('submits with the shared path when adopting the file fails', async () => {
        // Given adopt rejects
        const logAlertSpy = jest.spyOn(Log, 'alert').mockImplementation(() => {});
        jest.mocked(ReceiptStorage.adopt).mockRejectedValueOnce(new Error('move failed'));

        // When the user confirms the submit
        await renderAndConfirm();

        // Then the upload falls back to the shared path, logs the failure, and the expense is still created
        expect(jest.mocked(readFileAsync).mock.calls.at(0)?.[0]).toBe('file://shared.jpg');
        expect(logAlertSpy).toHaveBeenCalledWith(expect.stringContaining('adopt failed'), expect.objectContaining({captureSource: 'share'}));
        expect(TrackExpense.requestMoney).toHaveBeenCalled();

        logAlertSpy.mockRestore();
    });

    // Error #12c — adopt is a move, so a retry after a read failure has to work off the durable copy.
    it('retries from the durable copy after a file-read failure', async () => {
        // Given a share that adopts fine but fails its first read
        const durableUri = 'file:///Documents/Receipts-Upload/shared_1234.jpg';
        jest.mocked(ReceiptStorage.adopt).mockResolvedValueOnce('shared_1234.jpg');
        jest.mocked(ReceiptStorage.toLocalUri).mockReturnValueOnce(durableUri);
        jest.mocked(readFileAsync).mockImplementationOnce((_path, _fileName, _onSuccess, onFailure) => {
            onFailure?.('[FileUtils] Could not read uploaded file');
            return Promise.resolve();
        });

        // When the user confirms, the read fails, and the user confirms again
        await renderAndConfirm();
        fireEvent.press(screen.getByTestId('mock-confirm-button'));
        await waitForBatchedUpdatesWithAct();

        // Then the second attempt works off the durable copy, not the shared path the move emptied
        expect(jest.mocked(readFileAsync).mock.calls.at(0)?.[0]).toBe(durableUri);
        expect(jest.mocked(ReceiptStorage.adopt).mock.calls.at(1)?.[0]).toBe(durableUri);
        expect(jest.mocked(readFileAsync).mock.calls.at(1)?.[0]).toBe(durableUri);
        expect(TrackExpense.requestMoney).toHaveBeenCalled();
    });

    // #107967 — a shared receipt lands on Spend > Expenses, where the new expense is listed, never on the chat in the Inbox.
    it('narrow layout: pre-inserts Spend > Expenses and dismisses onto it, even when the destination chat is already open', async () => {
        // Given the share sheet opened over the destination chat in the Inbox (the default topmost report in these tests)
        // When the share is confirmed
        await renderAndConfirm();

        // Then Expenses was pre-inserted under the share modal and dismissing reveals it, with cleanup not navigating back to the chat
        expect(Navigation.preInsertFullscreenUnderRHP).toHaveBeenCalledWith(EXPENSES_ROUTE);
        expect(Navigation.preInsertFullscreenUnderRHP).not.toHaveBeenCalledWith(ROUTES.REPORT_WITH_ID.getRoute(SHARED_REPORT_ID));
        expect(Navigation.dismissModal).toHaveBeenCalledWith(expect.objectContaining({afterTransition: expect.any(Function)}));
        expect(jest.mocked(cleanupAndNavigateAfterExpenseCreate).mock.calls.at(0)?.[0]?.shouldNavigate).toBe(false);
        expect(TrackExpense.requestMoney).toHaveBeenCalled();
    });

    it('wide layout: reveals the pre-mounted Spend > Expenses', async () => {
        // Given a wide layout where Expenses is pre-mounted hidden inside the tab navigator
        jest.mocked(getIsNarrowLayout).mockReturnValue(false);
        jest.mocked(Navigation.getPreMountedFullscreenRouteKey).mockReturnValue('Search-wide-pre-mount-1');

        // When the share is confirmed
        await renderAndConfirm();

        // Then the pre-mounted Expenses screen is revealed, not the chat
        expect(Navigation.preInsertFullscreenUnderRHP).toHaveBeenCalledWith(EXPENSES_ROUTE);
        expect(Navigation.revealRouteBeforeDismissingModal).toHaveBeenCalledTimes(1);
        expect(Navigation.revealRouteBeforeDismissingModal).toHaveBeenCalledWith(EXPENSES_ROUTE, expect.objectContaining({afterTransition: expect.any(Function)}));
        expect(jest.mocked(cleanupAndNavigateAfterExpenseCreate).mock.calls.at(0)?.[0]?.shouldNavigate).toBe(false);
    });

    it('goes straight to Spend > Expenses when the destination chat does not exist yet', async () => {
        // Given a recipient with no chat in Onyx yet, which the expense create only writes optimistically
        await act(async () => {
            await Onyx.set(`${ONYXKEYS.COLLECTION.REPORT}${SHARED_REPORT_ID}`, null);
        });

        // When the share is confirmed
        await renderAndConfirm();

        // Then Expenses is revealed right away, without waiting for the chat to land
        expect(Navigation.preInsertFullscreenUnderRHP).toHaveBeenCalledWith(EXPENSES_ROUTE);
        expect(Navigation.dismissModal).toHaveBeenCalledTimes(1);
        expect(Navigation.revealRouteBeforeDismissingModal).not.toHaveBeenCalled();
        expect(mockConfirmationListProps.isConfirming).toBe(false);
    });

    it('only dismisses the share modal when unfiltered Spend > Expenses is already open behind it', async () => {
        // Given the share sheet opened over the unfiltered Expenses list
        jest.mocked(isSearchTopmostFullScreenRoute).mockReturnValue(true);
        jest.mocked(getCurrentSearchQueryJSON).mockReturnValue(buildSearchQueryJSON(buildCannedSearchQuery({type: CONST.SEARCH.DATA_TYPES.EXPENSE})));

        // When the share is confirmed
        await renderAndConfirm();

        // Then nothing is pre-inserted or pushed, the modal just closes onto the list that already shows the new expense
        expect(Navigation.preInsertFullscreenUnderRHP).not.toHaveBeenCalled();
        expect(Navigation.revealRouteBeforeDismissingModal).not.toHaveBeenCalled();
        expect(Navigation.dismissModal).toHaveBeenCalledWith(expect.objectContaining({afterTransition: expect.any(Function)}));
        expect(jest.mocked(cleanupAndNavigateAfterExpenseCreate).mock.calls.at(0)?.[0]?.shouldNavigate).toBe(false);
    });

    it('moves to unfiltered Spend > Expenses when a filtered Expenses list is open behind the share modal', async () => {
        // Given the share sheet opened over an Expenses list filtered by merchant, which could hide the new expense
        jest.mocked(isSearchTopmostFullScreenRoute).mockReturnValue(true);
        jest.mocked(getCurrentSearchQueryJSON).mockReturnValue(buildSearchQueryJSON(`${buildCannedSearchQuery({type: CONST.SEARCH.DATA_TYPES.EXPENSE})} merchant:Starbucks`));

        // When the share is confirmed
        await renderAndConfirm();

        // Then the unfiltered list is pre-inserted and revealed
        expect(Navigation.preInsertFullscreenUnderRHP).toHaveBeenCalledWith(EXPENSES_ROUTE);
        expect(Navigation.dismissModal).toHaveBeenCalledTimes(1);
    });

    // Backing out before submit must tear down the pre-inserted destination before goBack, or it would flash behind the next dismiss.
    it('cleans up the pre-inserted Spend > Expenses before goBack when the user backs out without submitting', async () => {
        // Given the share page opened and pre-inserted Expenses
        renderSubmitDetailsPage();
        await waitForBatchedUpdatesWithAct();
        expect(Navigation.preInsertFullscreenUnderRHP).toHaveBeenCalledWith(EXPENSES_ROUTE);

        // When the user backs out
        fireEvent.press(screen.getByTestId('mock-back-button'));
        await waitForBatchedUpdatesWithAct();

        // Then the pre-inserted screen is removed and the user goes back to where they were
        expect(Navigation.removePreInsertedFullscreenIfNeeded).toHaveBeenCalled();
        expect(Navigation.goBack).toHaveBeenCalled();
    });

    // Unmounting between submit and the end of the reveal transition must not crash or leak stale callbacks.
    it('handles unmount between submit and reveal without crashing', async () => {
        // Given a reveal whose transition has not finished yet
        let pendingRevealCallback: (() => void) | undefined;
        jest.mocked(Navigation.dismissModal).mockImplementation((options?: {afterTransition?: () => void}) => {
            pendingRevealCallback = options?.afterTransition;
        });
        const {unmount} = renderSubmitDetailsPage();
        await waitForBatchedUpdatesWithAct();
        fireEvent.press(screen.getByTestId('mock-confirm-button'));
        await waitForBatchedUpdatesWithAct();

        // When the page unmounts before the transition ends
        unmount();

        // Then finishing the transition afterwards does not throw
        expect(pendingRevealCallback).toBeDefined();
        expect(() => pendingRevealCallback?.()).not.toThrow();
    });

    it('creates the shared expense with the position the share screen cached, without reading the device at submit', async () => {
        // Given a shared receipt, location permission granted when the user confirms, and a position the share screen cached when it opened
        mockPositionAnswer();
        await act(async () => {
            await Onyx.merge(ONYXKEYS.NVP_LAST_LOCATION_PERMISSION_PROMPT, null);
        });
        renderSubmitDetailsPage();
        await waitForBatchedUpdatesWithAct();

        expect(await getUserLocationFromOnyx()).toEqual({latitude: 40.7128, longitude: -74.006});

        // When the user confirms the share
        fireEvent.press(screen.getByTestId('mock-confirm-button'));
        await waitForBatchedUpdatesWithAct();

        // Then the expense carries the cached position and confirming read the device no further
        expect(TrackExpense.requestMoney).toHaveBeenCalledTimes(1);
        expect(jest.mocked(TrackExpense.requestMoney).mock.calls.at(0)?.[0].gpsPoint).toEqual({lat: 40.7128, long: -74.006});
        expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    });

    it('keeps the confirm button loading after the location permission check until the upload settles', async () => {
        // Given a share that needs GPS (no manually entered scan fields), no earlier permission prompt, granted location permission and a file read that never settles
        await act(async () => {
            await Onyx.merge(ONYXKEYS.NVP_LAST_LOCATION_PERMISSION_PROMPT, null);
        });
        jest.mocked(check).mockResolvedValue('granted');
        jest.mocked(readFileAsync).mockImplementationOnce(() => new Promise<void>(() => {}));
        renderSubmitDetailsPage();
        await waitForBatchedUpdatesWithAct();
        expect(mockConfirmationListProps.isConfirming).toBe(false);

        // When the user confirms the share
        fireEvent.press(screen.getByTestId('mock-confirm-button'));
        await waitForBatchedUpdatesWithAct();

        // Then the permission check has already handed off to the upload, yet the button stays loading because the expense is not created yet
        expect(readFileAsync).toHaveBeenCalledTimes(1);
        expect(TrackExpense.requestMoney).not.toHaveBeenCalled();
        expect(mockConfirmationListProps.isConfirming).toBe(true);
    });

    describe('when the location permission prompt is shown', () => {
        // Renders a share that needs GPS with an undecided permission, presses confirm and waits for the prompt to appear.
        async function confirmAndWaitForPermissionPrompt() {
            await act(async () => {
                await Onyx.merge(ONYXKEYS.NVP_LAST_LOCATION_PERMISSION_PROMPT, null);
            });
            jest.mocked(check).mockResolvedValue('denied');
            renderSubmitDetailsPage();
            await waitForBatchedUpdatesWithAct();
            fireEvent.press(screen.getByTestId('mock-confirm-button'));
            await waitForBatchedUpdatesWithAct();
            expect(mockShowConfirmModal).toHaveBeenCalledTimes(1);
            expect(mockConfirmationListProps.isConfirming).toBe(true);
        }

        it('keeps the confirm button loading until the upload settles after the user taps Not now', async () => {
            // Given a share that needs GPS, an undecided permission, and a file read that never settles
            jest.mocked(readFileAsync).mockImplementationOnce(() => new Promise<void>(() => {}));
            await confirmAndWaitForPermissionPrompt();

            // When the user taps Not now on the prompt
            await act(async () => {
                resolveShowConfirmModal({action: 'CLOSE'});
            });
            await waitForBatchedUpdatesWithAct();

            // Then the share is still submitted without location, and the button stays loading because the expense is not created yet
            expect(readFileAsync).toHaveBeenCalledTimes(1);
            expect(TrackExpense.requestMoney).not.toHaveBeenCalled();
            expect(mockConfirmationListProps.isConfirming).toBe(true);
        });

        it('releases the confirm button without uploading when the user dismisses the prompt by tapping the backdrop', async () => {
            // Given a share that needs GPS and an undecided permission
            await confirmAndWaitForPermissionPrompt();

            // When the user taps the backdrop, which ends the flow without a decision
            await act(async () => {
                getShowConfirmModalOption('onBackdropPress')?.();
                resolveShowConfirmModal({action: 'CLOSE'});
            });
            await waitForBatchedUpdatesWithAct();

            // Then nothing is uploaded and the user can press confirm again
            expect(readFileAsync).not.toHaveBeenCalled();
            expect(TrackExpense.requestMoney).not.toHaveBeenCalled();
            expect(mockConfirmationListProps.isConfirming).toBe(false);
        });
    });

    it('releases the confirm button and allows a retry when the draft transaction is missing once the receipt is read', async () => {
        // Given the draft transaction is gone at confirm time and the page does not re-seed it, so onConfirm lets the upload
        // start but finishRequestAndNavigate has nothing to submit
        renderSubmitDetailsPage();
        await waitForBatchedUpdatesWithAct();
        jest.mocked(MoneyRequest.initMoneyRequest).mockImplementation(() => {});
        jest.mocked(MoneyRequest.setMoneyRequestParticipantsFromReport).mockImplementation(() => Promise.resolve());
        await act(async () => {
            await Onyx.set(`${ONYXKEYS.COLLECTION.TRANSACTION_DRAFT}${CONST.IOU.OPTIMISTIC_TRANSACTION_ID}`, null);
        });
        await waitForBatchedUpdatesWithAct();

        // When the user confirms and the receipt read reaches finishRequestAndNavigate
        fireEvent.press(screen.getByTestId('mock-confirm-button'));
        await waitForBatchedUpdatesWithAct();

        // Then the early return skips the submission and releases the button instead of leaving it spinning
        expect(readFileAsync).toHaveBeenCalledTimes(1);
        expect(TrackExpense.requestMoney).not.toHaveBeenCalled();
        expect(mockConfirmationListProps.isConfirming).toBe(false);

        // When the draft transaction is back and the user confirms again
        await act(async () => {
            await Onyx.merge(`${ONYXKEYS.COLLECTION.TRANSACTION_DRAFT}${CONST.IOU.OPTIMISTIC_TRANSACTION_ID}`, createDraftTransaction());
        });
        await waitForBatchedUpdatesWithAct();
        fireEvent.press(screen.getByTestId('mock-confirm-button'));
        await waitForBatchedUpdatesWithAct();

        // Then the retry is not blocked by the first attempt and the expense is submitted
        expect(TrackExpense.requestMoney).toHaveBeenCalledTimes(1);
    });

    it('caches nothing and raises nothing when the permission check fails on open', async () => {
        // Given a device whose location permission check fails outright
        jest.mocked(check).mockRejectedValueOnce(new Error('permission check failed'));
        const unhandledRejection = jest.fn();
        process.on('unhandledRejection', unhandledRejection);

        // When the share screen opens
        renderSubmitDetailsPage();
        await waitForBatchedUpdatesWithAct();
        process.off('unhandledRejection', unhandledRejection);

        // Then the screen cached no position, and the failed check never surfaced as an unhandled rejection
        expect(await getUserLocationFromOnyx()).toBeUndefined();
        expect(unhandledRejection).not.toHaveBeenCalled();
    });

    // Error #11 — narrow layout race: confirm fires before scheduleWhenIdle runs pre-insert setup.
    // Pre-insert should not happen, but submit must still complete and still land on Expenses.
    it('narrow layout: handles confirm before scheduleWhenIdle fires pre-insert setup', async () => {
        // scheduleWhenIdle callback never fires — pre-insert setup won't run
        jest.mocked(Scheduler.scheduleWhenIdle).mockImplementation(() => ({cancel: jest.fn()}));

        await renderAndConfirm();

        // Pre-insert should NOT be called since callback never fired
        expect(Navigation.preInsertFullscreenUnderRHP).not.toHaveBeenCalled();

        // Submit should still execute
        expect(TrackExpense.requestMoney).toHaveBeenCalled();

        // Without a pre-insert, reveal pushes Expenses over the modal instead
        expect(Navigation.revealRouteBeforeDismissingModal).toHaveBeenCalledWith(EXPENSES_ROUTE, expect.objectContaining({afterTransition: expect.any(Function)}));
        expect(jest.mocked(cleanupAndNavigateAfterExpenseCreate).mock.calls.at(0)?.[0]?.shouldNavigate).toBe(false);
    });

    // The share flow always creates a Scan expense, so it must offer the same manually entered amount / merchant /
    // date the in-app Scan confirmation does. Hardcoding `shouldShowSmartScanFields={false}` hid all three (#101168).
    it('reveals the amount, merchant and date fields on the shared Scan confirmation', async () => {
        // Given a shared file seeded into the Submit flow
        // When the confirmation list renders
        renderSubmitDetailsPage();
        await waitForBatchedUpdatesWithAct();

        // Then it is told to show the three smart-scan fields and to allow entering them by hand
        expect(mockConfirmationListProps.shouldShowSmartScanFields).toBe(true);
        expect(mockConfirmationListProps.canEnterScanFieldsManually).toBe(true);
    });

    // The share flow builds its receipt by hand, so it has to derive the receipt state the way ReceiptFileValidator
    // does. Without this, SmartScan would re-read the receipt and overwrite whatever the user typed.
    it('submits a receipt in the open state when the user filled in amount, merchant and date themselves', async () => {
        // Given a Scan draft whose three fields the user has all filled in
        await act(async () => {
            await Onyx.merge(`${ONYXKEYS.COLLECTION.TRANSACTION_DRAFT}${CONST.IOU.OPTIMISTIC_TRANSACTION_ID}`, {
                iouRequestType: CONST.IOU.REQUEST_TYPE.SCAN,
                isAmountSet: true,
                isMerchantSet: true,
                isCreatedSet: true,
            });
        });

        // When the expense is confirmed
        await renderAndConfirm();

        // Then the receipt is submitted as `open`, which keeps SmartScan from scanning over the entered values
        const requestMoneyArg = jest.mocked(TrackExpense.requestMoney).mock.calls.at(0)?.[0];
        expect(requestMoneyArg?.transactionParams?.receipt?.state).toBe(CONST.IOU.RECEIPT_STATE.OPEN);
    });

    it('submits a receipt in the scanready state when the user left one of the three fields to SmartScan', async () => {
        // Given a Scan draft where only the amount and merchant were entered, so the date is still SmartScan's to read
        await act(async () => {
            await Onyx.merge(`${ONYXKEYS.COLLECTION.TRANSACTION_DRAFT}${CONST.IOU.OPTIMISTIC_TRANSACTION_ID}`, {
                iouRequestType: CONST.IOU.REQUEST_TYPE.SCAN,
                isAmountSet: true,
                isMerchantSet: true,
            });
        });

        // When the expense is confirmed
        await renderAndConfirm();

        // Then the receipt is still submitted for scanning
        const requestMoneyArg = jest.mocked(TrackExpense.requestMoney).mock.calls.at(0)?.[0];
        expect(requestMoneyArg?.transactionParams?.receipt?.state).toBe(CONST.IOU.RECEIPT_STATE.SCAN_READY);
    });
});
