import {act, renderHook} from '@testing-library/react-native';

import Navigation from '@libs/Navigation/Navigation';

import useReceiptDrop from '@pages/inbox/report/ReportActionCompose/useReceiptDrop';

import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Policy, Report, Transaction} from '@src/types/onyx';
import type {FileObject} from '@src/types/utils/Attachment';

import Onyx from 'react-native-onyx';

import createRandomPolicy from '../../utils/collections/policies';
import {createExpenseReport, createPolicyExpenseChat} from '../../utils/collections/reports';
import createMock from '../../utils/createMock';
import waitForBatchedUpdates from '../../utils/waitForBatchedUpdates';

const ACCOUNT_ID = 1;
const POLICY_ID = 'policy1';
const CHAT_REPORT_ID = 'workspaceChat1';
const EXPENSE_REPORT_ID = 'expenseReport1';

const workspacePolicy: Policy = {...createRandomPolicy(1, CONST.POLICY.TYPE.TEAM), id: POLICY_ID, outputCurrency: 'USD'};
const workspaceChat: Report = {
    ...createPolicyExpenseChat(1),
    reportID: CHAT_REPORT_ID,
    policyID: POLICY_ID,
};
const openExpenseReport: Report = {
    ...createExpenseReport(2),
    reportID: EXPENSE_REPORT_ID,
    // The current user must own the report, or it isn't a valid destination for their expense
    ownerAccountID: ACCOUNT_ID,
    chatReportID: CHAT_REPORT_ID,
    policyID: POLICY_ID,
    stateNum: CONST.REPORT.STATE_NUM.OPEN,
    statusNum: CONST.REPORT.STATUS_NUM.OPEN,
};

jest.mock('@hooks/useCurrentUserPersonalDetails', () => ({
    __esModule: true,
    default: () => ({accountID: ACCOUNT_ID, login: 'test@test.com'}),
}));

jest.mock('@hooks/useDelegateAccountID', () => ({
    __esModule: true,
    default: () => undefined,
}));

jest.mock('@hooks/useParentReportAction', () => ({
    __esModule: true,
    default: () => undefined,
}));

jest.mock('@hooks/usePermissions', () => ({
    __esModule: true,
    default: () => ({isBetaEnabledOrUnknown: () => false}),
}));

const mockPersonalPolicy = {id: 'personalPolicy1', type: CONST.POLICY.TYPE.PERSONAL, outputCurrency: 'USD'};

jest.mock('@hooks/usePersonalPolicy', () => ({
    __esModule: true,
    default: () => mockPersonalPolicy,
}));

jest.mock('@hooks/useFilesValidation', () => ({
    __esModule: true,
    default: (onFilesValidated: (files: FileObject[]) => void) => ({
        validateFiles: (files: FileObject[]) => onFilesValidated(files),
        PDFValidationComponent: null,
    }),
}));

jest.mock('@libs/Navigation/Navigation', () => ({
    __esModule: true,
    default: {
        navigate: jest.fn(),
    },
}));

const mockedNavigate = jest.mocked(Navigation.navigate);

function createDragEvent(files: File[]): DragEvent {
    const emptyItems: DataTransferItem[] = [];
    const fileList = createMock<FileList>({
        length: files.length,
        item: (index: number) => files.at(index) ?? null,
        [Symbol.iterator]: () => files[Symbol.iterator](),
    });
    for (const [index, file] of files.entries()) {
        fileList[index] = file;
    }
    return createMock<DragEvent>({
        dataTransfer: createMock<DataTransfer>({
            files: fileList,
            items: createMock<DataTransferItemList>({
                [Symbol.iterator]: () => emptyItems[Symbol.iterator](),
            }),
        }),
    });
}

describe('useReceiptDrop', () => {
    let createObjectURLSpy: jest.SpyInstance<string, [obj: Blob | MediaSource]>;

    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
        createObjectURLSpy = jest.spyOn(URL, 'createObjectURL').mockImplementation((file: Blob | MediaSource) => `blob:${file instanceof File ? file.name : 'unknown'}`);
    });

    afterAll(() => {
        createObjectURLSpy.mockRestore();
    });

    beforeEach(async () => {
        jest.clearAllMocks();
        await Onyx.clear();
        await Onyx.set(ONYXKEYS.SESSION, {accountID: ACCOUNT_ID, email: 'test@test.com'});
        await Onyx.set(`${ONYXKEYS.COLLECTION.POLICY}${POLICY_ID}`, workspacePolicy);
        await Onyx.set(`${ONYXKEYS.COLLECTION.REPORT}${CHAT_REPORT_ID}`, workspaceChat);
        await Onyx.set(`${ONYXKEYS.COLLECTION.REPORT}${EXPENSE_REPORT_ID}`, openExpenseReport);
        await waitForBatchedUpdates();
    });

    it('saves participants on the draft before navigating to confirmation when dropping a receipt on an open expense report', async () => {
        // Given an open expense report belonging to a workspace chat and a snapshot captured at the exact moment confirmation navigation starts
        // Also capture the synchronous Onyx cache state right when Navigation.navigate is called
        let synchronousParticipantsAtNavigation: Transaction['participants'];
        let synchronousReportIDAtNavigation: string | undefined;
        let synchronousReceiptSourceAtNavigation: Transaction['receipt'];
        let latestDraft: Transaction | undefined;
        const connection = Onyx.connectWithoutView({
            key: `${ONYXKEYS.COLLECTION.TRANSACTION_DRAFT}${CONST.IOU.OPTIMISTIC_TRANSACTION_ID}`,
            callback: (value) => {
                latestDraft = value;
            },
        });
        mockedNavigate.mockImplementation(() => {
            synchronousParticipantsAtNavigation = latestDraft?.participants;
            synchronousReportIDAtNavigation = latestDraft?.reportID;
            synchronousReceiptSourceAtNavigation = latestDraft?.receipt;
        });

        const {result} = renderHook(() =>
            useReceiptDrop({
                reportID: EXPENSE_REPORT_ID,
                report: openExpenseReport,
                shouldAddOrReplaceReceipt: false,
                transactionID: undefined,
            }),
        );
        await act(waitForBatchedUpdates);

        // When a receipt file is dropped on the Scan receipts zone of the open expense report
        const file = new File(['receipt-bytes'], 'receipt.jpg', {type: 'image/jpeg'});
        await act(async () => {
            result.current.onReceiptDropped(createDragEvent([file]));
            await waitForBatchedUpdates();
        });

        connection.unsubscribe();

        // Then confirmation navigation only happens after participants are already written to the draft, keeping the open expense report ID intact
        expect(mockedNavigate).toHaveBeenCalledTimes(1);
        expect(synchronousReportIDAtNavigation).toBe(EXPENSE_REPORT_ID);
        expect(synchronousReceiptSourceAtNavigation?.source).toBe('blob:receipt.jpg');
        expect(synchronousParticipantsAtNavigation).toEqual([
            expect.objectContaining({
                reportID: CHAT_REPORT_ID,
                isPolicyExpenseChat: true,
                selected: true,
                policyID: POLICY_ID,
            }),
        ]);
    });

    it('saves participants on all dropped drafts before navigating when multiple receipts are dropped', async () => {
        // Given an open expense report and a live view of all draft transactions in Onyx
        let latestDrafts: Record<string, Transaction | undefined> | undefined;
        const connection = Onyx.connectWithoutView({
            key: ONYXKEYS.COLLECTION.TRANSACTION_DRAFT,
            callback: (value) => {
                latestDrafts = value;
            },
        });

        let draftsAtNavigation: Array<Transaction | undefined> = [];
        mockedNavigate.mockImplementation(() => {
            draftsAtNavigation = Object.values(latestDrafts ?? {}).filter(Boolean);
        });

        const {result} = renderHook(() =>
            useReceiptDrop({
                reportID: EXPENSE_REPORT_ID,
                report: openExpenseReport,
                shouldAddOrReplaceReceipt: false,
                transactionID: undefined,
            }),
        );
        await act(waitForBatchedUpdates);

        // When two receipt files are dropped together on the open expense report
        const files = [new File(['a'], 'receipt-1.jpg', {type: 'image/jpeg'}), new File(['b'], 'receipt-2.jpg', {type: 'image/jpeg'})];
        await act(async () => {
            result.current.onReceiptDropped(createDragEvent(files));
            await waitForBatchedUpdates();
        });

        connection.unsubscribe();

        // Then both drafts already have the workspace chat participant and the open expense report ID when confirmation opens
        expect(mockedNavigate).toHaveBeenCalledTimes(1);
        expect(draftsAtNavigation).toHaveLength(2);
        // Each dropped file is on exactly one draft
        expect(draftsAtNavigation.map((draft) => draft?.receipt?.source).sort()).toEqual(['blob:receipt-1.jpg', 'blob:receipt-2.jpg']);
        for (const draft of draftsAtNavigation) {
            expect(draft?.reportID).toBe(EXPENSE_REPORT_ID);
            expect(draft?.participants).toEqual([
                expect.objectContaining({
                    reportID: CHAT_REPORT_ID,
                    isPolicyExpenseChat: true,
                    selected: true,
                }),
            ]);
        }
    });
});
