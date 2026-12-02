import {act, fireEvent, render, screen} from '@testing-library/react-native';

import ComposeProviders from '@components/ComposeProviders';
import {LocaleContextProvider} from '@components/LocaleContextProvider';
import OnyxListItemProvider from '@components/OnyxListItemProvider';

import {addMembersToWorkspace, setWorkspaceInviteApproverDraft} from '@libs/actions/Policy/Member';
import {getApprovalWorkflowRulesForPolicy} from '@libs/RuleUtils';
import {buildApprovalWorkflowRules, convertApprovalWorkflowRulesToWorkflows} from '@libs/WorkflowUtils';

import WorkspaceInviteMessageComponent from '@pages/workspace/members/WorkspaceInviteMessageComponent';

import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Route} from '@src/ROUTES';
import type {Policy} from '@src/types/onyx';
import type {CurrentUserPersonalDetails, PersonalDetailsList} from '@src/types/onyx/PersonalDetails';
import type Rule from '@src/types/onyx/Rule';

import type {OnyxCollection} from 'react-native-onyx';

import {PortalProvider} from '@gorhom/portal';
import {NavigationContainer} from '@react-navigation/native';
import React from 'react';
import Onyx from 'react-native-onyx';

import {buildPersonalDetails, getGlobalFetchMock, getOnyxData} from '../utils/TestHelper';
import waitForBatchedUpdatesWithAct from '../utils/waitForBatchedUpdatesWithAct';

const POLICY_ID = 'invite-rules-approver-test-policy';
const OWNER_EMAIL = 'owner@example.com';
const OWNER_ACCOUNT_ID = 1;
// The default approver, who isn't the owner, so the default workflow has been saved as rules
const BOB_EMAIL = 'bob@example.com';
const BOB_ACCOUNT_ID = 2;
const CAROL_EMAIL = 'carol@example.com';
const CAROL_ACCOUNT_ID = 3;
// Not in the workspace yet: the admin invites them and picks Carol as their approver
const DANA_EMAIL = 'dana@example.com';
const DANA_ACCOUNT_ID = 4;

jest.mock('@react-navigation/native', () => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const actualNav = jest.requireActual('@react-navigation/native');
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    return {
        ...actualNav,
        useIsFocused: () => true,
        usePreventRemove: jest.fn(),
    };
});

jest.mock('@libs/Navigation/Navigation', () => ({
    goBack: jest.fn(),
    navigate: jest.fn(),
    getActiveRoute: jest.fn(() => ''),
    getActiveRouteWithoutParams: jest.fn(() => ''),
    isNavigationReady: jest.fn(() => Promise.resolve()),
    dismissModal: jest.fn(),
}));

// The invite itself is the backend's part, so it is left out and the test only checks the approval rules saved with it
jest.mock('@libs/actions/Policy/Member', () => {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const actual = jest.requireActual('@libs/actions/Policy/Member');
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return
    return {
        ...actual,
        addMembersToWorkspace: jest.fn(),
    };
});

const addMembersToWorkspaceMock = jest.mocked(addMembersToWorkspace);

function indexMap<T>(...values: T[]): Record<string, T> {
    return Object.fromEntries(values.map((value, index) => [String(index + 1), value]));
}

/** The submit and approve rules of a `submitters -> approver` workflow */
async function setWorkflowRules(keyPrefix: string, submitters: string[], approver: string, isDefaultApprovalWorkflow: boolean) {
    const defaultMarker = isDefaultApprovalWorkflow ? {isDefaultApprovalWorkflow: true} : {};
    await Onyx.set(`${ONYXKEYS.COLLECTION.RULE}${keyPrefix}1`, {
        scope: CONST.RULES.SCOPE.POLICY,
        scopeID: POLICY_ID,
        triggers: indexMap(CONST.RULES.TRIGGERS.REPORT_SUBMIT),
        filters: {operator: CONST.SEARCH.SYNTAX_OPERATORS.EQUAL_TO, left: CONST.SEARCH.SYNTAX_FILTER_KEYS.FROM, right: submitters},
        actions: indexMap({name: CONST.RULES.ACTIONS.FORWARD_TO, approver}),
        ...defaultMarker,
    });
    await Onyx.set(`${ONYXKEYS.COLLECTION.RULE}${keyPrefix}2`, {
        scope: CONST.RULES.SCOPE.POLICY,
        scopeID: POLICY_ID,
        triggers: indexMap(CONST.RULES.TRIGGERS.REPORT_APPROVE),
        filters: {
            operator: CONST.SEARCH.SYNTAX_OPERATORS.AND,
            left: {operator: CONST.SEARCH.SYNTAX_OPERATORS.EQUAL_TO, left: CONST.SEARCH.SYNTAX_FILTER_KEYS.FROM, right: submitters},
            right: {operator: CONST.SEARCH.SYNTAX_OPERATORS.EQUAL_TO, left: CONST.SEARCH.SYNTAX_FILTER_KEYS.TO, right: approver},
        },
        actions: indexMap({name: CONST.RULES.ACTIONS.APPROVE_REPORT}),
        ...defaultMarker,
    });
}

function buildPolicy(): Policy {
    return {
        id: POLICY_ID,
        name: 'Test Workspace',
        type: CONST.POLICY.TYPE.CORPORATE,
        role: CONST.POLICY.ROLE.ADMIN,
        owner: OWNER_EMAIL,
        employeeList: {
            [OWNER_EMAIL]: {email: OWNER_EMAIL, submitsTo: BOB_EMAIL, role: CONST.POLICY.ROLE.ADMIN},
            [BOB_EMAIL]: {email: BOB_EMAIL, submitsTo: OWNER_EMAIL, role: CONST.POLICY.ROLE.USER},
            [CAROL_EMAIL]: {email: CAROL_EMAIL, submitsTo: BOB_EMAIL, role: CONST.POLICY.ROLE.USER},
        },
        approver: BOB_EMAIL,
        approvalMode: CONST.POLICY.APPROVAL_MODE.ADVANCED,
        areWorkflowsEnabled: true,
        outputCurrency: 'USD',
        avatarURL: '',
        pendingAction: null,
        errors: {},
    };
}

const currentUserPersonalDetails = {
    accountID: OWNER_ACCOUNT_ID,
    login: OWNER_EMAIL,
    email: OWNER_EMAIL,
    displayName: 'owner',
} as CurrentUserPersonalDetails;

async function getRulesCollection(): Promise<OnyxCollection<Rule>> {
    let collection: OnyxCollection<Rule> = {};
    await getOnyxData({
        key: ONYXKEYS.COLLECTION.RULE,
        callback: (value) => {
            collection = value ?? {};
        },
    });
    return collection;
}

describe('WorkspaceInviteMessageComponent - approver picked under approval workflow rules', () => {
    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
        global.fetch = getGlobalFetchMock();
    });

    beforeEach(async () => {
        jest.clearAllMocks();
        await act(async () => {
            await Onyx.clear();
            await Onyx.set(ONYXKEYS.HAS_LOADED_APP, true);
            await Onyx.set(ONYXKEYS.IS_LOADING_REPORT_DATA, false);
            await Onyx.set(ONYXKEYS.BETAS, [CONST.BETAS.MULTIPLE_APPROVERS]);
            await Onyx.set(`${ONYXKEYS.COLLECTION.POLICY}${POLICY_ID}`, buildPolicy());
            await Onyx.set(ONYXKEYS.PERSONAL_DETAILS_LIST, {
                [OWNER_ACCOUNT_ID]: buildPersonalDetails(OWNER_EMAIL, OWNER_ACCOUNT_ID, 'owner'),
                [BOB_ACCOUNT_ID]: buildPersonalDetails(BOB_EMAIL, BOB_ACCOUNT_ID, 'bob'),
                [CAROL_ACCOUNT_ID]: buildPersonalDetails(CAROL_EMAIL, CAROL_ACCOUNT_ID, 'carol'),
                [DANA_ACCOUNT_ID]: buildPersonalDetails(DANA_EMAIL, DANA_ACCOUNT_ID, 'dana'),
            } satisfies PersonalDetailsList);
            await Onyx.merge(ONYXKEYS.SESSION, {email: OWNER_EMAIL, accountID: OWNER_ACCOUNT_ID, authToken: 'token'});

            // The default workflow (everyone -> Bob) was saved as rules when Bob became the default approver,
            // and Bob's own reports go to the owner
            await setWorkflowRules('default', [OWNER_EMAIL, CAROL_EMAIL], BOB_EMAIL, true);
            await setWorkflowRules('bob', [BOB_EMAIL], OWNER_EMAIL, false);

            await Onyx.set(`${ONYXKEYS.COLLECTION.WORKSPACE_INVITE_MEMBERS_DRAFT}${POLICY_ID}`, {[DANA_EMAIL]: DANA_ACCOUNT_ID});
            setWorkspaceInviteApproverDraft(POLICY_ID, CAROL_EMAIL);
            await waitForBatchedUpdatesWithAct();
        });
    });

    afterEach(async () => {
        await act(async () => {
            await Onyx.clear();
            await waitForBatchedUpdatesWithAct();
        });
    });

    async function inviteDana() {
        render(
            <ComposeProviders components={[OnyxListItemProvider, LocaleContextProvider]}>
                <PortalProvider>
                    <NavigationContainer>
                        <WorkspaceInviteMessageComponent
                            policy={buildPolicy()}
                            policyID={POLICY_ID}
                            backTo={`workspaces/${POLICY_ID}/members` as Route}
                            currentUserPersonalDetails={currentUserPersonalDetails}
                        />
                    </NavigationContainer>
                </PortalProvider>
            </ComposeProviders>,
        );
        await waitForBatchedUpdatesWithAct();
        fireEvent.press(screen.getByText('Invite'));
        await waitForBatchedUpdatesWithAct();
    }

    /** The workflows once the backend has added Dana, who it gives the default approver as `submitsTo` */
    async function getWorkflowsWithDana() {
        const policy = buildPolicy();
        const policyWithDana: Policy = {...policy, employeeList: {...policy.employeeList, [DANA_EMAIL]: {email: DANA_EMAIL, submitsTo: BOB_EMAIL, role: CONST.POLICY.ROLE.USER}}};
        const {approvalWorkflows} = convertApprovalWorkflowRulesToWorkflows({
            policy: policyWithDana,
            personalDetails: {},
            localeCompare: (a: string, b: string) => a.localeCompare(b),
            rules: getApprovalWorkflowRulesForPolicy(await getRulesCollection(), POLICY_ID),
        });
        return approvalWorkflows;
    }

    it('saves the picked approver as approval rules, since the backend lists new members in the default workflow rules', async () => {
        // Given the invite page of a workspace whose default workflow is saved as rules, with Carol picked as Dana's approver
        // When the admin sends the invite
        await inviteDana();

        // Then Dana is invited with Carol as their approver
        expect(addMembersToWorkspaceMock.mock.lastCall?.[8]?.approverEmail).toBe(CAROL_EMAIL);

        // And the rules route Dana to Carol instead of keeping them in Bob's default workflow
        const danaWorkflow = (await getWorkflowsWithDana()).find((workflow) => workflow.members.some((member) => member.email === DANA_EMAIL));
        expect(danaWorkflow?.approvers.at(0)?.email).toBe(CAROL_EMAIL);
    });

    it("adds the invited member to the workflow the picked approver already starts, keeping that workflow's later steps", async () => {
        // Given Carol already starts a workflow that forwards to the owner after her, with the owner's reports in it
        await act(async () => {
            for (const [index, rule] of buildApprovalWorkflowRules({
                members: [{email: OWNER_EMAIL, displayName: 'owner'}],
                approvers: [
                    {email: CAROL_EMAIL, displayName: 'carol'},
                    {email: BOB_EMAIL, displayName: 'bob'},
                ],
                isDefault: false,
            }).entries()) {
                await Onyx.set(`${ONYXKEYS.COLLECTION.RULE}carol${index}`, {...rule, scope: CONST.RULES.SCOPE.POLICY, scopeID: POLICY_ID});
            }
            await setWorkflowRules('default', [CAROL_EMAIL], BOB_EMAIL, true);
            await waitForBatchedUpdatesWithAct();
        });

        // When the admin invites Dana with Carol picked as their approver
        await inviteDana();

        // Then Dana joins Carol's workflow, with both its steps, instead of starting a one-step workflow of their own
        const danaWorkflow = (await getWorkflowsWithDana()).find((workflow) => workflow.members.some((member) => member.email === DANA_EMAIL));
        expect(danaWorkflow?.approvers.map((approver) => approver.email)).toEqual([CAROL_EMAIL, BOB_EMAIL]);
        expect(danaWorkflow?.members.map((member) => member.email).sort()).toEqual([DANA_EMAIL, OWNER_EMAIL]);
    });
});
