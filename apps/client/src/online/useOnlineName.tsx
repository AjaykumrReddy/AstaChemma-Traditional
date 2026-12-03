import { MAX_NAME_LENGTH, isAcceptableName } from '@asta/protocol';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { DEFAULT_GUEST_NAME, useAccountStore } from '../account/store';
import { useStrings } from '../i18n';
import { colors, radius, space } from '../theme';
import { useOnlineStore } from './store';

/**
 * The name shown to other players online. It comes from the profile, so the
 * box only appears when there's no name yet and the player tries to play.
 */
export function useOnlineName() {
  const t = useStrings();
  const name = useOnlineStore((s) => s.name);
  const setName = useOnlineStore((s) => s.setName);
  const [asked, setAsked] = useState(false);
  const [missing, setMissing] = useState(false);

  // Start from the profile's name (a new guest is just "Player": leave it empty then).
  const profileName = useAccountStore((s) => s.profile?.name);
  useEffect(() => {
    if (!useOnlineStore.getState().name && profileName && profileName !== DEFAULT_GUEST_NAME) setName(profileName);
  }, [profileName, setName]);

  /** Run an action once there's an acceptable name; otherwise ask for one. */
  const withName = (action: () => void) => {
    if (!name.trim()) {
      setAsked(true);
      setMissing(true);
      return;
    }
    setMissing(false);
    if (!isAcceptableName(name.trim())) {
      setAsked(true);
      useOnlineStore.setState({ error: 'bad-name' });
      return;
    }
    action();
  };

  const nameField = asked ? (
    <View style={styles.field}>
      <Text style={styles.label}>{t.yourName}</Text>
      <TextInput
        value={name}
        onChangeText={(v) => {
          setName(v);
          setMissing(false);
        }}
        placeholder={t.yourName}
        placeholderTextColor={colors.textMuted}
        maxLength={MAX_NAME_LENGTH}
        style={[styles.input, missing && styles.inputError]}
        accessibilityLabel={t.yourName}
        autoFocus
      />
      {missing && <Text style={styles.error}>{t.nameNeeded}</Text>}
    </View>
  ) : null;

  return { withName, nameField };
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  label: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  input: {
    backgroundColor: 'rgba(0,0,0,0.25)',
    color: colors.text,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    fontSize: 16,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  inputError: { borderColor: colors.danger },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
});
