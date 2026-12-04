/* eslint-disable @typescript-eslint/naming-convention */
import {renderHook, waitFor} from '@testing-library/react-native';

import ComposeProviders from '@components/ComposeProviders';
import {CurrentUserPersonalDetailsProvider} from '@components/CurrentUserPersonalDetailsProvider';
import OnyxListItemProvider from '@components/OnyxListItemProvider';

import useCardFeeds from '@hooks/useCardFeeds';
import useOtherFeedsForFeedSelector from '@hooks/useOtherFeedsForFeedSelector';

import {getCardFeedWithDomainID} from '@libs/CardUtils';

import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

import Onyx from 'react-native-onyx';

import waitForBatchedUpdates from '../../utils/waitForBatchedUpdates';

const policyID = 'TEST_POLICY_123';
const domainID = 12345678;
const adminAccountID = 1;
const linkedFeed = CONST.COMPANY_CARD.FEED_BANK_NAME.VISA;
const unlinkedFeed = CONST.COMPANY_CARD.FEED_BANK_NAME.AMEX_DIRECT;

describe('useOtherFeedsForFeedSelector with real useCardFeeds classification', () => {
    beforeAll(() => {
        Onyx.init({keys: ONYXKEYS});
    });

    beforeEach(async () => {
        await Onyx.clear();
        await waitForBatchedUpdates();
    });

    it('lists an unlinked domain feed under "From other workspaces" when its sibling on the same domain is linked to the workspace', async () => {
        // Given a domain admin whose workspace has no workspace account, and a domain with one feed linked to that workspace and one unlinked feed
        await Onyx.merge(ONYXKEYS.SESSION, {accountID: adminAccountID, email: 'admin@acme.test'});
        await Onyx.merge(ONYXKEYS.PERSONAL_DETAILS_LIST, {[adminAccountID]: {accountID: adminAccountID, login: 'admin@acme.test'}});
        await Onyx.merge(`${ONYXKEYS.COLLECTION.POLICY}${policyID}`, {id: policyID, name: 'Acme', role: CONST.POLICY.ROLE.ADMIN, policyAccountID: 0});
        await Onyx.merge(`${ONYXKEYS.COLLECTION.DOMAIN}${domainID}`, {accountID: domainID, email: '+@acme.test', [`${CONST.DOMAIN.EXPENSIFY_ADMIN_ACCESS_PREFIX}1`]: adminAccountID});
        await Onyx.merge(`${ONYXKEYS.COLLECTION.SHARED_NVP_PRIVATE_DOMAIN_MEMBER}${domainID}`, {
            settings: {
                companyCards: {
                    [linkedFeed]: {preferredPolicy: '', linkedPolicyIDs: [policyID], liabilityType: 'corporate'},
                    [unlinkedFeed]: {preferredPolicy: '', liabilityType: 'corporate'},
                },
                oAuthAccountDetails: {
                    [unlinkedFeed]: {credentials: 'xxxx', expiration: 9999999999, accountList: ['Card 1']},
                },
            },
        });
        await Onyx.merge(`${ONYXKEYS.COLLECTION.WORKSPACE_CARDS_LIST}${domainID}_${linkedFeed}`, {'456': {cardID: 456, cardName: 'Card 2'}});
        await Onyx.merge(`${ONYXKEYS.COLLECTION.WORKSPACE_CARDS_LIST}${domainID}_${unlinkedFeed}`, {'123': {cardID: 123, cardName: 'Card 1'}});
        await waitForBatchedUpdates();

        // When the workspace's own feeds and the "From other workspaces" list are built from the same data, with no hook mocked
        const {result} = renderHook(() => ({workspaceFeeds: useCardFeeds(policyID)[0], otherFeeds: useOtherFeedsForFeedSelector(policyID)}), {
            wrapper: ({children}) => <ComposeProviders components={[OnyxListItemProvider, CurrentUserPersonalDetailsProvider]}>{children}</ComposeProviders>,
        });
        await waitForBatchedUpdates();

        // Then the linked feed is the workspace's own and the unlinked one is offered for linking (its Save calls LinkCardFeedToPolicy),
        // because the backend rejects assigning cards from a feed that is not linked to the workspace
        await waitFor(() => expect(result.current.workspaceFeeds).toHaveProperty([getCardFeedWithDomainID(linkedFeed, domainID)]));
        expect(result.current.workspaceFeeds).not.toHaveProperty([getCardFeedWithDomainID(unlinkedFeed, domainID)]);
        await waitFor(() => expect(result.current.otherFeeds.map((feed) => feed.value)).toEqual([`${domainID}_${unlinkedFeed}`]));
    });
});
