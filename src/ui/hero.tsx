import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Page, Txt } from './kit';
import { Logo } from './logo';
import { brand, darkTheme, ThemeOverride } from './theme';

const theme = { ...darkTheme, background: brand.shell };

/** A navy page with the logo, for moments before there is anything to list. */
export function Hero({ title, children }: { title: string; children: ReactNode }) {
  return (
    <ThemeOverride value={theme}>
      <Page style={styles.page}>
        <View style={styles.logo}>
          <Logo size={148} />
        </View>
        <Txt variant="title" accessibilityRole="header" style={styles.title}>
          {title}
        </Txt>
        {children}
      </Page>
    </ThemeOverride>
  );
}

const styles = StyleSheet.create({
  page: { maxWidth: 440, paddingHorizontal: 28, paddingTop: 36, gap: 20, flexGrow: 1, justifyContent: 'center' },
  logo: { alignItems: 'center' },
  title: { textAlign: 'center' },
});
