import {act, render} from '@testing-library/react-native';

import TextInput from '@components/TextInput';
import isTextInputRef from '@components/TextInput/BaseTextInput/isTextInputRef';
import type {BaseTextInputRef} from '@components/TextInput/BaseTextInput/types';

import type {AppStateStatus} from 'react-native';

import React from 'react';
import {AppState, Keyboard} from 'react-native';

import waitForBatchedUpdates from '../utils/waitForBatchedUpdates';

const appStateListeners: Array<(state: AppStateStatus) => void> = [];

function sendAppToBackground() {
    act(() => {
        for (const listener of appStateListeners) {
            listener('background');
        }
    });
}

/** Renders a disableKeyboard input (like the Date picker) and reports the given focus state for it. */
async function renderDisableKeyboardInput(isFocused: boolean) {
    const ref = React.createRef<BaseTextInputRef>();
    render(
        <TextInput
            ref={ref}
            accessibilityLabel="input"
            disableKeyboard
        />,
    );
    await waitForBatchedUpdates();
    if (!isTextInputRef(ref.current)) {
        throw new Error('Expected a text input ref');
    }
    jest.spyOn(ref.current, 'isFocused').mockReturnValue(isFocused);
}

describe('Native TextInput with disableKeyboard - app going to the background', () => {
    let dismissSpy: jest.SpyInstance;

    beforeEach(() => {
        appStateListeners.length = 0;
        jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
            appStateListeners.push(listener);
            return {remove: jest.fn()};
        });
        dismissSpy = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('does not dismiss the keyboard of another focused input on the same screen', async () => {
        // Given a disableKeyboard input (like the expense Date picker) that is NOT focused,
        // while the user types in a different field (like Description) on the same screen
        await renderDisableKeyboardInput(false);

        // When the app goes to the background
        sendAppToBackground();

        // Then the keyboard is not dismissed: Keyboard.dismiss() blurs whatever input is focused,
        // so calling it here would steal focus from the Description field the user is editing
        expect(dismissSpy).not.toHaveBeenCalled();
    });

    it('still dismisses the keyboard when the disableKeyboard input itself is focused', async () => {
        // Given a focused disableKeyboard input (like the amount field on the amount page)
        await renderDisableKeyboardInput(true);

        // When the app goes to the background
        sendAppToBackground();

        // Then the keyboard is dismissed, so the OS does not show the soft keyboard for it on return (#26505)
        expect(dismissSpy).toHaveBeenCalledTimes(1);
    });
});
