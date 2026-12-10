import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Field } from '../src/components/kit';
import { Button, Label, Screen } from '../src/components/ui';
import { ar } from '../src/i18n/ar';
import { colors, radius, space } from '../src/theme';

export default function LoginScreen() {
  const [signup, setSignup] = useState(false);
  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: space(10), gap: space(2) }}>
        <Image source={require('../assets/x/logo.png')} style={{ width: 240, height: 90 }} contentFit="contain" accessibilityLabel={ar.appName} />
        <Label size={22} weight="heavy" align="center" style={{ marginTop: space(4) }}>{ar.auth.welcome}</Label>
        <Label size={14} color={colors.muted} align="center">{ar.auth.sub}</Label>
      </View>

      <View style={{ gap: space(3), marginTop: space(8) }}>
        <Pressable accessibilityRole="button" style={[styles.social, { backgroundColor: '#fff' }]}>
          <Ionicons name="logo-apple" size={22} color="#000" />
          <Label size={16} weight="bold" color="#000">{ar.auth.apple}</Label>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.social}>
          <Ionicons name="logo-google" size={20} color={colors.text} />
          <Label size={16} weight="bold">{ar.auth.google}</Label>
        </Pressable>
      </View>

      <View style={styles.or}>
        <View style={styles.line} /><Label size={13} color={colors.muted}>{ar.auth.or}</Label><View style={styles.line} />
      </View>

      <View style={{ gap: space(4) }}>
        {signup && <Field label={ar.auth.name} icon="person-outline" />}
        <Field label={ar.auth.email} icon="mail-outline" keyboardType="email-address" autoCapitalize="none" />
        <Field label={ar.auth.password} icon="lock-closed-outline" secureTextEntry />
      </View>
      <Button label={signup ? ar.auth.signup : ar.auth.login} style={{ marginTop: space(6) }} onPress={() => router.replace('/')} />
      <Pressable accessibilityRole="button" onPress={() => setSignup((v) => !v)} style={{ marginTop: space(4) }}>
        <Label size={14} weight="bold" color={colors.primaryBright} align="center">{signup ? ar.auth.haveAccount : ar.auth.noAccount}</Label>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  social: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(2), height: 54, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface,
  },
  or: { flexDirection: 'row', alignItems: 'center', gap: space(3), marginVertical: space(6) },
  line: { flex: 1, height: 1, backgroundColor: colors.line },
});
