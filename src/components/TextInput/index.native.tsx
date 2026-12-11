import useThemeStyles from '@hooks/useThemeStyles';

import Log from '@libs/Log';
import mergeRefs from '@libs/mergeRefs';

import React, {useEffect, useRef} from 'react';
import {AppState, Keyboard} from 'react-native';

import type {BaseTextInputProps, BaseTextInputRef} from './BaseTextInput/types';

import BaseTextInput from './BaseTextInput';
import isTextInputRef from './BaseTextInput/isTextInputRef';

function TextInput({ref, navigation, ...props}: BaseTextInputProps) {
    const styles = useThemeStyles();
    const inputRef = useRef<BaseTextInputRef>(null);

    useEffect(() => {
        if (!props.disableKeyboard) {
            return;
        }

        if (!navigation) {
            Log.warn('disableKeyboard is enabled, but "navigation" isn\'t passed to the TextInput component!');
        }

        const appStateSubscription = AppState.addEventListener('change', (nextAppState) => {
            // Keyboard.dismiss() blurs whichever input is focused, so only call it when this input owns the focus.
            // Otherwise a date or amount field on the screen would close the keyboard of the field the user is typing in.
            const isInputFocused = isTextInputRef(inputRef.current) && inputRef.current.isFocused();
            if (!nextAppState.match(/inactive|background/) || (navigation && !navigation.isFocused()) || !isInputFocused) {
                return;
            }

            Keyboard.dismiss();
        });

        return () => {
            appStateSubscription.remove();
        };
    }, [props.disableKeyboard, navigation]);

    return (
        <BaseTextInput
            {...props}
            // Setting autoCompleteType to new-password throws an error on Android/iOS, so fall back to password in that case

            ref={mergeRefs(inputRef, ref)}
            autoCompleteType={props.autoCompleteType === 'new-password' ? 'password' : props.autoCompleteType}
            inputStyle={[styles.baseTextInput, props.inputStyle]}
            textInputContainerStyles={[props.textInputContainerStyles]}
        />
    );
}

// No-op on native — keyboard restoration is only needed on mobile Chrome (web)
function getIsRestoringKeyboardFocus() {
    return false;
}

export default TextInput;
export {getIsRestoringKeyboardFocus};
