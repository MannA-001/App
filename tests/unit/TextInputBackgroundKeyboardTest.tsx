import {act, render} from '@testing-library/react-native';

import TextInput from '@components/TextInput';
import isTextInputFocused from '@components/TextInput/BaseTextInput/isTextInputFocused';
import isTextInputRef from '@components/TextInput/BaseTextInput/isTextInputRef';
import type {BaseTextInputRef} from '@components/TextInput/BaseTextInput/types';

import type {AppStateStatus} from 'react-native';

import React from 'react';
import {AppState, TextInput as RNTextInput} from 'react-native';

import waitForBatchedUpdates from '../utils/waitForBatchedUpdates';

const appStateListeners: Array<(state: AppStateStatus) => void> = [];

function sendAppToBackground() {
    act(() => {
        for (const listener of appStateListeners) {
            listener('background');
        }
    });
}

/** Renders a screen like the expense view: a disableKeyboard input (the Date picker) next to a plain text field (Description). */
async function renderScreen() {
    const disableKeyboardInputRef = React.createRef<BaseTextInputRef>();
    const textFieldRef = React.createRef<BaseTextInputRef>();
    render(
        <>
            <TextInput
                ref={disableKeyboardInputRef}
                accessibilityLabel="Date"
                disableKeyboard
            />
            <TextInput
                ref={textFieldRef}
                accessibilityLabel="Description"
            />
        </>,
    );
    await waitForBatchedUpdates();

    // The Jest mock of the native TextInput has no focus state of its own, so back it with React Native's TextInput.State.
    // Its methods live on a shared prototype, so the mock reads the focused input through `this`.
    const input = disableKeyboardInputRef.current;
    if (!isTextInputRef(input)) {
        throw new Error('Expected a text input ref');
    }
    // Keyboard.dismiss() blurs the input TextInput.State holds as focused, so focus goes through it too
    jest.spyOn(input, 'focus').mockImplementation(function (this: typeof input) {
        RNTextInput.State.focusTextInput(this);
    });
    jest.spyOn(input, 'isFocused').mockImplementation(function (this: typeof input) {
        return RNTextInput.State.currentlyFocusedInput() === this;
    });
    return {disableKeyboardInputRef, textFieldRef};
}

describe('Native TextInput with disableKeyboard - app going to the background', () => {
    beforeEach(() => {
        // TextInput.State sends a native focus or blur command after updating its focus state, which the Jest mock can't receive
        const consoleError = console.error;
        jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
            if (String(args.at(0)).includes('dispatchCommand was called with a ref')) {
                return;
            }
            consoleError(...args);
        });
        appStateListeners.length = 0;
        jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
            appStateListeners.push(listener);
            return {remove: jest.fn()};
        });
    });

    afterEach(() => {
        // TextInput.State is shared by the whole test file, so the next test must not start with this one's input focused
        RNTextInput.State.blurTextInput(RNTextInput.State.currentlyFocusedInput());
        jest.restoreAllMocks();
    });

    it('keeps the focus of another text field on the same screen', async () => {
        // Given the user is typing in Description while the Date picker's disableKeyboard input is mounted on the screen
        const {textFieldRef} = await renderScreen();
        act(() => textFieldRef.current?.focus());
        expect(isTextInputFocused(textFieldRef)).toBe(true);

        // When the app goes to the background
        sendAppToBackground();

        // Then Description keeps the focus. Keyboard.dismiss() blurs whichever input is focused, so the Date picker
        // calling it would blur Description, which saves and unmounts the inline field and leaves no keyboard on return
        expect(isTextInputFocused(textFieldRef)).toBe(true);
    });

    it('still blurs the disableKeyboard input when it is the focused one', async () => {
        // Given the disableKeyboard input itself is focused (like an amount field with the app's own number pad)
        const {disableKeyboardInputRef} = await renderScreen();
        act(() => disableKeyboardInputRef.current?.focus());
        expect(isTextInputFocused(disableKeyboardInputRef)).toBe(true);

        // When the app goes to the background
        sendAppToBackground();

        // Then it is blurred as before, so Android does not show the system keyboard for it on return (#26505)
        expect(isTextInputFocused(disableKeyboardInputRef)).toBe(false);
    });
});
