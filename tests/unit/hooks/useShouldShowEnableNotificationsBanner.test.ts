import {act, renderHook, waitFor} from '@testing-library/react-native';

import {CurrentUserPersonalDetailsContext} from '@components/CurrentUserPersonalDetailsProvider';

import type {NotificationPermissionStatus} from '@libs/Notification/notificationPermission/types';

import useShouldShowEnableNotificationsBanner from '@pages/inbox/report/useShouldShowEnableNotificationsBanner';

import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Report, ReportAction} from '@src/types/onyx';

import React from 'react';
import Onyx from 'react-native-onyx';

const CONCIERGE_REPORT_ID = '1';
const OTHER_REPORT_ID = '2';

const conciergeReport = {reportID: CONCIERGE_REPORT_ID} as Report;
const otherReport = {reportID: OTHER_REPORT_ID} as Report;

const CURRENT_USER_ACCOUNT_ID = 5;

function buildAction(reportActionID: string, actionName: ReportAction['actionName'], actorAccountID: number): ReportAction {
    return {reportActionID, actionName, actorAccountID, created: '2026-12-10 10:00:00.000'};
}

function renderBannerHook(report: Report | undefined) {
    return renderHook(() => useShouldShowEnableNotificationsBanner(report), {
        wrapper: ({children}: {children: React.ReactNode}) => React.createElement(CurrentUserPersonalDetailsContext.Provider, {value: {accountID: CURRENT_USER_ACCOUNT_ID}}, children),
    });
}

async function setConciergeActions(actions: ReportAction[]) {
    await Onyx.set(`${ONYXKEYS.COLLECTION.REPORT_ACTIONS}${CONCIERGE_REPORT_ID}`, Object.fromEntries(actions.map((action) => [action.reportActionID, action])));
}

let mockCurrentPermission: NotificationPermissionStatus = 'default';

jest.mock('@libs/Notification/notificationPermission', () => ({
    __esModule: true,
    default: {
        getStatusSync: () => mockCurrentPermission,
        getStatus: () => Promise.resolve(mockCurrentPermission),
        request: () => Promise.resolve(mockCurrentPermission),
    },
}));

describe('useShouldShowEnableNotificationsBanner', () => {
    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
    });

    beforeEach(async () => {
        mockCurrentPermission = 'default';
        await Onyx.clear();
        await Onyx.merge(ONYXKEYS.CONCIERGE_REPORT_ID, CONCIERGE_REPORT_ID);
        // Most cases are about the other eligibility rules, so the user has already sent Concierge a message.
        await setConciergeActions([buildAction('1', CONST.REPORT.ACTIONS.TYPE.ADD_COMMENT, CURRENT_USER_ACCOUNT_ID)]);
    });

    it('returns false in the Concierge report before the user has sent a message', async () => {
        // Given a Concierge chat with only the chat's creation and a proactive Concierge message, so the user has asked nothing yet
        await setConciergeActions([
            buildAction('1', CONST.REPORT.ACTIONS.TYPE.CREATED, CURRENT_USER_ACCOUNT_ID),
            buildAction('2', CONST.REPORT.ACTIONS.TYPE.ADD_COMMENT, CONST.ACCOUNT_ID.CONCIERGE),
        ]);

        // When the Concierge footer decides whether to ask about response notifications
        const {result} = renderBannerHook(conciergeReport);

        // Then the prompt stays hidden, because asking about responses before the user asked anything is premature
        await waitFor(() => expect(result.current).toBe(false));
    });

    it('returns true once the user sends Concierge a message', async () => {
        // Given a Concierge chat where the user has not sent anything yet
        await setConciergeActions([buildAction('2', CONST.REPORT.ACTIONS.TYPE.ADD_COMMENT, CONST.ACCOUNT_ID.CONCIERGE)]);
        const {result} = renderBannerHook(conciergeReport);
        await waitFor(() => expect(result.current).toBe(false));

        // When the user's own comment lands in the chat
        const userComment = buildAction('3', CONST.REPORT.ACTIONS.TYPE.ADD_COMMENT, CURRENT_USER_ACCOUNT_ID);
        await act(() => Onyx.merge(`${ONYXKEYS.COLLECTION.REPORT_ACTIONS}${CONCIERGE_REPORT_ID}`, {[userComment.reportActionID]: userComment}));

        // Then the prompt becomes eligible, since the user now has a response to wait for
        await waitFor(() => expect(result.current).toBe(true));
    });

    it('returns false when the report is undefined', async () => {
        const {result} = renderBannerHook(undefined);
        await waitFor(() => expect(result.current).toBe(false));
    });

    it('returns false in a non-Concierge report', async () => {
        const {result} = renderBannerHook(otherReport);
        await waitFor(() => expect(result.current).toBe(false));
    });

    it('returns false when the user has already dismissed the banner this session', async () => {
        await Onyx.set(ONYXKEYS.RAM_ONLY_HAS_DISMISSED_CONCIERGE_NOTIFICATION_BANNER, true);
        const {result} = renderBannerHook(conciergeReport);
        await waitFor(() => expect(result.current).toBe(false));
    });

    it('returns false when notifications are already granted', async () => {
        mockCurrentPermission = 'granted';
        const {result} = renderBannerHook(conciergeReport);
        // Give the async probe a tick to resolve, then assert it stays false.
        await waitFor(() => expect(result.current).toBe(false));
    });

    it('returns false when notifications are denied', async () => {
        mockCurrentPermission = 'denied';
        const {result} = renderBannerHook(conciergeReport);
        await waitFor(() => expect(result.current).toBe(false));
    });

    it('returns true in the Concierge report when permission is default and not dismissed', async () => {
        const {result} = renderBannerHook(conciergeReport);
        await waitFor(() => expect(result.current).toBe(true));
    });

    it('shows the Concierge banner on the initial render so the chat opens with its final viewport height', () => {
        // Given notification permission has not been decided and the Concierge report is already known.
        mockCurrentPermission = 'default';

        // When Concierge opens, the list and footer measure their initial layout together.
        const {result} = renderBannerHook(conciergeReport);

        // Then the banner must occupy space before the list positions itself at the latest message.
        expect(result.current).toBe(true);
    });
});
