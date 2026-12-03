import type { GameMode } from '@asta/engine';
import { CODE_LENGTH } from '@asta/protocol';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Backdrop } from '../components/Backdrop';
import { BoardPicker } from '../components/BoardPicker';
import { TopBar } from '../components/Chrome';
import { RoomIcon } from '../components/ModeIcons';
import { Segmented } from '../components/Segmented';
import { useStrings } from '../i18n';
import { useOnlineStore } from '../online/store';
import { useOnlineName } from '../online/useOnlineName';
import { colors, radius, space } from '../theme';

/** Only digits, at most a code's length. */
const cleanCode = (v: string) => v.replace(/[^0-9]/g, '').slice(0, CODE_LENGTH);

/** Friends Room: create a room and share its 4-digit code, or join one. */
export default function RoomScreen() {
  const router = useRouter();
  const t = useStrings();
  const create = useOnlineStore((s) => s.create);
  const join = useOnlineStore((s) => s.join);
  const status = useOnlineStore((s) => s.status);
  const error = useOnlineStore((s) => s.error);
  const clearError = useOnlineStore((s) => s.clearError);
  const session = useOnlineStore((s) => s.session);
  const room = useOnlineStore((s) => s.room);
  const { withName, nameField } = useOnlineName();

  // An invite link may arrive here with the room code filled in.
  const params = useLocalSearchParams<{ code?: string }>();
  const [code, setCode] = useState(() => cleanCode(params.code ?? ''));
  const [tab, setTab] = useState<'join' | 'create'>(() => (params.code ? 'join' : 'create'));
  const [mode, setMode] = useState<GameMode>('individual');
  const [players, setPlayers] = useState<2 | 3 | 4>(2);

  useEffect(() => clearError(), [clearError]);

  // In a room: go to the lobby (it moves on to the game once it starts).
  const navigation = useNavigation();
  useEffect(() => {
    if (session && room && navigation.isFocused()) router.replace('/lobby');
  }, [session, room, router, navigation]);

  const busy = status === 'connecting';
  const shownTab = tab;

  return (
    <View style={styles.screen}>
      <Backdrop />
      <SafeAreaView style={styles.safe}>
        <TopBar title={t.modeRoom} onBack={() => router.back()} backLabel={t.back} />
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" bounces={false}>
          <View style={styles.container}>
            <View style={styles.hero}>
              <View style={styles.iconRing}>
                <RoomIcon size={92} />
              </View>
            </View>

            <Segmented
              options={[
                { value: 'create', label: t.createRoom },
                { value: 'join', label: t.joinRoom },
              ]}
              value={shownTab}
              onChange={(v) => {
                setTab(v);
                clearError();
              }}
            />

            <View style={styles.card}>
              {nameField}
              {shownTab === 'create' ? (
                <>
                  <Text style={styles.hint}>{t.createRoomHint}</Text>
                  <Segmented
                    options={[
                      { value: 'individual', label: t.individual },
                      { value: 'team', label: t.teams2v2 },
                    ]}
                    value={mode}
                    onChange={setMode}
                  />
                  {mode === 'individual' && (
                    <Segmented
                      options={([2, 3, 4] as const).map((n) => ({ value: n, label: t.playersCount(n) }))}
                      value={players}
                      onChange={setPlayers}
                    />
                  )}
                  <BoardPicker />
                  <Pressable
                    style={({ pressed }) => [styles.primary, (pressed || busy) && styles.pressed]}
                    disabled={busy}
                    onPress={() => withName(() => create(mode, mode === 'team' ? 4 : players))}
                    accessibilityRole="button"
                  >
                    <Text style={styles.primaryText}>{t.create}</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Text style={styles.hint}>{t.joinRoomHint}</Text>
                  <TextInput
                    value={code}
                    onChangeText={(v) => setCode(cleanCode(v))}
                    placeholder={'0'.repeat(CODE_LENGTH)}
                    placeholderTextColor="rgba(255,255,255,0.18)"
                    keyboardType="number-pad"
                    inputMode="numeric"
                    autoCorrect={false}
                    maxLength={CODE_LENGTH}
                    style={styles.codeInput}
                    accessibilityLabel={t.roomCode}
                    onSubmitEditing={() => code.length === CODE_LENGTH && withName(() => join(code))}
                  />
                  <Pressable
                    style={({ pressed }) => [styles.primary, (pressed || busy || code.length !== CODE_LENGTH) && styles.pressed]}
                    disabled={busy || code.length !== CODE_LENGTH}
                    onPress={() => withName(() => join(code))}
                    accessibilityRole="button"
                  >
                    <Text style={styles.primaryText}>{t.join}</Text>
                  </Pressable>
                </>
              )}
            </View>

            {busy && (
              <View style={styles.statusRow}>
                <ActivityIndicator color={colors.chalk} />
                <Text style={styles.hint}>{t.connecting}</Text>
              </View>
            )}
            {error && <Text style={styles.errorText}>{t.onlineError[error]}</Text>}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  safe: { flex: 1 },
  scroll: { paddingHorizontal: space.lg, paddingBottom: space.xl },
  container: { width: '100%', maxWidth: 520, alignSelf: 'center', gap: space.lg },
  hero: { alignItems: 'center', paddingTop: space.sm },
  iconRing: {
    width: 132,
    height: 132,
    borderRadius: 66,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(168, 85, 247, 0.16)',
    borderWidth: 2,
    borderColor: 'rgba(246, 215, 123, 0.5)',
  },
  card: {
    backgroundColor: 'rgba(14, 38, 32, 0.78)',
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: 'rgba(246, 215, 123, 0.35)',
    padding: space.lg,
    gap: space.lg,
  },
  hint: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  codeInput: {
    backgroundColor: 'rgba(0,0,0,0.3)',
    color: '#F6D77B',
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: 'rgba(246, 215, 123, 0.45)',
    paddingVertical: 14,
    // The letter spacing trails the last digit; pad the left to match so the code sits centred.
    paddingLeft: 14,
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: 14,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  primary: {
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    paddingVertical: 16,
    alignItems: 'center',
    borderBottomWidth: 4,
    borderBottomColor: '#B8913A',
  },
  primaryText: { color: '#2A2208', fontSize: 18, fontWeight: '900' },
  pressed: { opacity: 0.6 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  errorText: { color: colors.danger, fontSize: 14, lineHeight: 20, textAlign: 'center' },
});
