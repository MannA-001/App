import useDiscardChangesConfirmation from '@hooks/useDiscardChangesConfirmation';
import useOnyx from '@hooks/useOnyx';

import {setInitialCreateReportFieldsForm} from '@userActions/Policy/ReportField';

import ONYXKEYS from '@src/ONYXKEYS';
import INPUT_IDS from '@src/types/form/WorkspaceReportFieldForm';

import {useNavigation, useRoute} from '@react-navigation/native';

/**
 * Asks before a new field's draft is lost: it lives only in Onyx until Save on Add field, and the next Add field resets it.
 * Only the bottom screen of the RHP stack asks. That is Add field, or the step a page refresh opened without Add field below it.
 */
function useCreateFieldDiscardConfirmation(isCreatingField: boolean) {
    const [formDraft] = useOnyx(ONYXKEYS.FORMS.WORKSPACE_REPORT_FIELDS_FORM_DRAFT);
    const navigation = useNavigation();
    const route = useRoute();

    return useDiscardChangesConfirmation({
        getHasUnsavedChanges: () =>
            isCreatingField &&
            navigation.getState()?.routes.at(0)?.key === route.key &&
            (!!formDraft?.[INPUT_IDS.NAME] || !!formDraft?.[INPUT_IDS.TYPE] || !!formDraft?.[INPUT_IDS.INITIAL_VALUE] || !!formDraft?.[INPUT_IDS.LIST_VALUES]?.length),
        onConfirm: setInitialCreateReportFieldsForm,
        shouldPromptWhenUnfocused: isCreatingField,
    });
}

export default useCreateFieldDiscardConfirmation;
