import {act, fireEvent, render, screen} from '@testing-library/react-native';

import ComposeProviders from '@components/ComposeProviders';
import {CurrencyListContextProvider} from '@components/CurrencyListContextProvider';
import {CurrentUserPersonalDetailsProvider} from '@components/CurrentUserPersonalDetailsProvider';
import {LocaleContextProvider} from '@components/LocaleContextProvider';
import OnyxListItemProvider from '@components/OnyxListItemProvider';
import ExportIntegration from '@components/ReportActionItem/ExportIntegration';

import {navigateToAndOpenChildReport} from '@libs/actions/Report';
import openExternalLink from '@libs/openExternalLink';

import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Report, ReportAction, Transaction} from '@src/types/onyx';

import React from 'react';
import Onyx from 'react-native-onyx';

import createMock from '../utils/createMock';
import waitForBatchedUpdatesWithAct from '../utils/waitForBatchedUpdatesWithAct';

jest.mock('@libs/openExternalLink', () => jest.fn());
jest.mock('@libs/actions/Report', () => ({
    ...jest.requireActual<Record<string, unknown>>('@libs/actions/Report'),
    navigateToAndOpenChildReport: jest.fn(),
}));

const REPORT_ID = '9001';
const RECORD_URLS = ['https://qbo.intuit.com/app/expense?txnId=31337', 'https://qbo.intuit.com/app/expense?txnId=31338'];

const expenseReport = createMock<Report>({reportID: REPORT_ID, type: CONST.REPORT.TYPE.EXPENSE});

function buildExportAction(nonReimbursableTransactionIDs: string[][], nonReimbursableUrls = RECORD_URLS) {
    return createMock<ReportAction<typeof CONST.REPORT.ACTIONS.TYPE.EXPORTED_TO_INTEGRATION>>({
        reportActionID: '777',
        reportID: REPORT_ID,
        actionName: CONST.REPORT.ACTIONS.TYPE.EXPORTED_TO_INTEGRATION,
        created: '2026-12-02 10:00:00.000',
        message: [],
        originalMessage: {label: CONST.EXPORT_LABELS.QBO, lastModified: '2026-12-02 10:00:00.000', nonReimbursableUrls, nonReimbursableTransactionIDs},
    });
}

/** Card expenses are stored with a negative amount on expense reports */
function buildCardExpense(transactionID: string, merchant: string, amount: number): Transaction {
    return createMock<Transaction>({transactionID, reportID: REPORT_ID, merchant, amount: -amount, currency: CONST.CURRENCY.USD});
}

function renderExportIntegration(action: ReportAction<typeof CONST.REPORT.ACTIONS.TYPE.EXPORTED_TO_INTEGRATION>, isThreadReportParentAction: boolean) {
    return render(
        <ComposeProviders components={[OnyxListItemProvider, CurrentUserPersonalDetailsProvider, LocaleContextProvider, CurrencyListContextProvider]}>
            <ExportIntegration
                action={action}
                originalReport={expenseReport}
                isThreadReportParentAction={isThreadReportParentAction}
            />
        </ComposeProviders>,
    );
}

describe('ExportIntegration company card expenses', () => {
    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
    });

    afterEach(async () => {
        jest.clearAllMocks();
        await act(async () => {
            await Onyx.clear();
        });
    });

    it('opens the export thread from "company card expenses" instead of the generic QuickBooks page', async () => {
        // Given a QuickBooks Online export of two card records with their transaction IDs, shown in the report
        const action = buildExportAction([['1'], ['2']]);
        renderExportIntegration(action, false);
        await waitForBatchedUpdatesWithAct();

        // When the admin presses "company card expenses"
        fireEvent.press(screen.getByText(/company card expenses/), {preventDefault: jest.fn()});

        // Then the export message's thread opens, so the admin can see each expense, and no QuickBooks page opens
        expect(navigateToAndOpenChildReport).toHaveBeenCalledTimes(1);
        expect(jest.mocked(navigateToAndOpenChildReport).mock.calls.at(0)?.at(1)).toBe(action);
        expect(openExternalLink).not.toHaveBeenCalled();
    });

    it('lists each exported card expense in the thread, each opening its QuickBooks record', async () => {
        // Given the second QuickBooks record holds two expenses of a split card charge
        await act(async () => {
            await Onyx.multiSet({
                [`${ONYXKEYS.COLLECTION.TRANSACTION}1`]: buildCardExpense('1', 'Delta', 45000),
                [`${ONYXKEYS.COLLECTION.TRANSACTION}2`]: buildCardExpense('2', 'Uber', 1250),
                [`${ONYXKEYS.COLLECTION.TRANSACTION}3`]: buildCardExpense('3', 'Lyft', 900),
            });
        });

        // When the export message is shown at the top of its thread
        renderExportIntegration(buildExportAction([['1'], ['2', '3']]), true);
        await waitForBatchedUpdatesWithAct();

        // Then there is one row per expense with its merchant and amount
        expect(screen.getByText('Delta')).toBeOnTheScreen();
        expect(screen.getByText('$450.00')).toBeOnTheScreen();
        expect(screen.getByText('$12.50')).toBeOnTheScreen();

        // And a row opens the QuickBooks record the expense was exported into, shared by split expenses
        fireEvent.press(screen.getByText('Lyft'), {nativeEvent: {}});
        expect(openExternalLink).toHaveBeenCalledWith(RECORD_URLS.at(1));
    });

    it('shows the first 20 expenses and a "Show all" row that expands the table', async () => {
        // Given an export of 25 card expenses, each in its own QuickBooks record
        const transactionIDs = Array.from({length: 25}, (_, index) => `${index + 1}`);
        await act(async () => {
            await Onyx.multiSet(Object.fromEntries(transactionIDs.map((id) => [`${ONYXKEYS.COLLECTION.TRANSACTION}${id}`, buildCardExpense(id, `Merchant ${id}`, 100)])));
        });
        const action = buildExportAction(
            transactionIDs.map((id) => [id]),
            transactionIDs.map((id) => `https://qbo.intuit.com/app/expense?txnId=${id}`),
        );

        // When the thread is opened
        renderExportIntegration(action, true);
        await waitForBatchedUpdatesWithAct();

        // Then only the first 20 rows show, so a 500-expense report doesn't flood the thread
        expect(screen.getByText('Merchant 20')).toBeOnTheScreen();
        expect(screen.queryByText('Merchant 21')).not.toBeOnTheScreen();

        // When the admin presses "Show all"
        fireEvent.press(screen.getByText('Show all'), {nativeEvent: {}});
        await waitForBatchedUpdatesWithAct();

        // Then every row shows and the "Show all" row is gone
        expect(screen.getByText('Merchant 25')).toBeOnTheScreen();
        expect(screen.queryByText('Show all')).not.toBeOnTheScreen();
    });

    it('shows no table in the report itself, only in the thread', async () => {
        // Given the same export with a known expense
        await act(async () => {
            await Onyx.set(`${ONYXKEYS.COLLECTION.TRANSACTION}1`, buildCardExpense('1', 'Delta', 45000));
        });

        // When the export message is shown in the expense report
        renderExportIntegration(buildExportAction([['1'], ['2']]), false);
        await waitForBatchedUpdatesWithAct();

        // Then the report keeps a one-line message
        expect(screen.queryByText('Delta')).not.toBeOnTheScreen();
    });
});
