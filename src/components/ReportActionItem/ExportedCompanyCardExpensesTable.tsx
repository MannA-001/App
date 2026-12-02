/**
 * The table under a QuickBooks export message in its thread: one row per exported company card expense,
 * each opening the QuickBooks record it was exported into.
 */
import MenuItem from '@components/MenuItem';

import {useCurrencyListActions} from '@hooks/useCurrencyList';
import useLocalize from '@hooks/useLocalize';
import useOnyx from '@hooks/useOnyx';
import useThemeStyles from '@hooks/useThemeStyles';

import openExternalLink from '@libs/openExternalLink';
import {getAmount, getCurrency, getMerchant} from '@libs/TransactionUtils';

import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

import React, {useState} from 'react';
import {View} from 'react-native';

/** Rows shown before "Show all", since a report can export up to 500 card expenses */
const COLLAPSED_ROW_COUNT = 20;

type ExportedCompanyCardExpense = {
    transactionID: string;

    /** The QuickBooks record the expense was exported into, or empty when it can't be opened */
    url: string;
};

type ExportedCompanyCardExpensesTableProps = {
    expenses: ExportedCompanyCardExpense[];
};

function ExportedCompanyCardExpenseRow({transactionID, url}: ExportedCompanyCardExpense) {
    const [transaction] = useOnyx(`${ONYXKEYS.COLLECTION.TRANSACTION}${transactionID}`);
    const {convertToDisplayString} = useCurrencyListActions();

    return (
        <MenuItem.Root
            onPress={url ? () => openExternalLink(url) : undefined}
            sentryLabel={CONST.SENTRY_LABEL.EXPORT_INTEGRATION.COMPANY_CARD_EXPENSE_ROW}
        >
            <MenuItem.Row>
                <MenuItem.Content>
                    <MenuItem.Title>{getMerchant(transaction)}</MenuItem.Title>
                </MenuItem.Content>
                <MenuItem.Trailing>
                    {/* Card expenses are stored with the opposite sign on expense reports */}
                    <MenuItem.RightLabel>{convertToDisplayString(getAmount(transaction, true), getCurrency(transaction))}</MenuItem.RightLabel>
                    {!!url && <MenuItem.ExternalLink link={url} />}
                </MenuItem.Trailing>
            </MenuItem.Row>
        </MenuItem.Root>
    );
}

function ExportedCompanyCardExpensesTable({expenses}: ExportedCompanyCardExpensesTableProps) {
    const styles = useThemeStyles();
    const {translate} = useLocalize();
    const [isExpanded, setIsExpanded] = useState(false);
    const visibleExpenses = isExpanded ? expenses : expenses.slice(0, COLLAPSED_ROW_COUNT);

    return (
        <View style={styles.mt2}>
            {visibleExpenses.map((expense) => (
                <ExportedCompanyCardExpenseRow
                    key={expense.transactionID}
                    transactionID={expense.transactionID}
                    url={expense.url}
                />
            ))}
            {visibleExpenses.length < expenses.length && (
                <MenuItem.Root
                    onPress={() => setIsExpanded(true)}
                    sentryLabel={CONST.SENTRY_LABEL.EXPORT_INTEGRATION.SHOW_ALL_COMPANY_CARD_EXPENSES}
                >
                    <MenuItem.Row>
                        <MenuItem.Content>
                            <MenuItem.Title>{translate('report.actions.type.exportedToIntegration.showAllCompanyCardExpenses')}</MenuItem.Title>
                        </MenuItem.Content>
                    </MenuItem.Row>
                </MenuItem.Root>
            )}
        </View>
    );
}

export default ExportedCompanyCardExpensesTable;
export type {ExportedCompanyCardExpense};
