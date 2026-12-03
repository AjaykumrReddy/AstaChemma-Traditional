import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Backdrop } from '../components/Backdrop';
import { BoardPicker } from '../components/BoardPicker';
import { TopBar } from '../components/Chrome';
import { OnlineIcon } from '../components/ModeIcons';
import { useStrings } from '../i18n';
import { useOnlineStore } from '../online/store';
import { useOnlineName } from '../online/useOnlineName';
import { colors, radius, space } from '../theme';

/** Play Online: a quick match with someone, no code needed. (Rooms with a code are on /room.) */
export default function OnlineScreen() {
  const router = useRouter();
  const t = useStrings();
  const findMatch = useOnlineStore((s) => s.findMatch);
  const status = useOnlineStore((s) => s.status);
  const error = useOnlineStore((s) => s.error);
  const clearError = useOnlineStore((s) => s.clearError);
  const { withName, nameField } = useOnlineName();

  useEffect(() => clearError(), [clearError]);

  const busy = status === 'connecting';

  return (
    <View style={styles.screen}>
      <Backdrop />
      <SafeAreaView style={styles.safe}>
        <TopBar title={t.modeOnline} onBack={() => router.back()} backLabel={t.back} />
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" bounces={false}>
          <View style={styles.container}>
            <View style={styles.hero}>
              <View style={styles.iconRing}>
                <OnlineIcon size={92} />
              </View>
              <Text style={styles.title}>{t.quickMatch}</Text>
              <Text style={styles.hint}>{t.quickMatchHint}</Text>
            </View>

            <View style={styles.card}>
              {nameField}
              <BoardPicker />
              <Pressable
                style={({ pressed }) => [styles.primary, (pressed || busy) && styles.pressed]}
                disabled={busy}
                onPress={() =>
                  withName(() => {
                    findMatch();
                    router.push('/match');
                  })
                }
                accessibilityRole="button"
              >
                <Text style={styles.primaryText}>{t.findPlayer}</Text>
              </Pressable>
            </View>

            {busy && (
              <View style={styles.statusRow}>
                <ActivityIndicator color={colors.chalk} />
                <Text style={styles.hint}>{t.connecting}</Text>
              </View>
            )}
            {error && <Text style={styles.errorText}>{t.onlineError[error]}</Text>}

            <Pressable
              style={({ pressed }) => [styles.roomLink, pressed && styles.pressed]}
              onPress={() => router.replace('/room')}
              accessibilityRole="button"
            >
              <Text style={styles.roomLinkText}>
                {t.modeRoom} · {t.modeRoomSub} ›
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  safe: { flex: 1 },
  scroll: { paddingHorizontal: space.lg, paddingBottom: space.xl, flexGrow: 1 },
  container: { width: '100%', maxWidth: 520, alignSelf: 'center', gap: space.lg },
  hero: { alignItems: 'center', gap: space.sm, paddingTop: space.md },
  iconRing: {
    width: 132,
    height: 132,
    borderRadius: 66,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(79, 141, 255, 0.18)',
    borderWidth: 2,
    borderColor: 'rgba(246, 215, 123, 0.5)',
    marginBottom: space.xs,
  },
  title: { color: '#F6D77B', fontSize: 26, fontWeight: '900' },
  hint: { color: colors.textMuted, fontSize: 14, lineHeight: 20, textAlign: 'center', paddingHorizontal: space.md },
  card: {
    backgroundColor: 'rgba(14, 38, 32, 0.78)',
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: 'rgba(246, 215, 123, 0.35)',
    padding: space.lg,
    gap: space.lg,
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
  roomLink: { alignSelf: 'center', paddingVertical: space.sm, paddingHorizontal: space.md },
  roomLinkText: { color: colors.chalk, fontSize: 14.5, fontWeight: '700', textDecorationLine: 'underline' },
});
