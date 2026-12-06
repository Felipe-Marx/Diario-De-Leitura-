import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import { SQLiteProvider } from 'expo-sqlite';

import { readerThemes } from '@/constants/reader-themes';
import { initializeDatabase } from '@/db/books';
import { DatabaseTabGate } from '@/providers/database-tab-gate';
import { ReaderProfileProvider } from '@/providers/reader-profile';

const themeFonts = {
  [readerThemes.classic.headingFont]: require('../../assets/fonts/Lora_600SemiBold.ttf'),
  [readerThemes.classic.headingAccentFont]: require('../../assets/fonts/Lora_600SemiBold_Italic.ttf'),
  [readerThemes.witch.headingFont]: require('../../assets/fonts/Cinzel_600SemiBold.ttf'),
  [readerThemes.space.headingFont]: require('../../assets/fonts/SpaceGrotesk_600SemiBold.ttf'),
  [readerThemes.flowers.headingFont]: require('../../assets/fonts/Fraunces_600SemiBold.ttf'),
  [readerThemes.flowers.headingAccentFont]: require('../../assets/fonts/Fraunces_600SemiBold_Italic.ttf'),
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(themeFonts);
  if (!fontsLoaded && !fontError) return null;

  return (
    <DatabaseTabGate>
      <SQLiteProvider databaseName="diario-leitura.db" onInit={initializeDatabase}>
        <ReaderProfileProvider>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="in-progress" />
            <Stack.Screen name="add-book" options={{ presentation: 'modal' }} />
            <Stack.Screen name="profile" />
            <Stack.Screen name="shelves" />
            <Stack.Screen name="book/edit/[id]" options={{ presentation: 'modal' }} />
          </Stack>
        </ReaderProfileProvider>
      </SQLiteProvider>
    </DatabaseTabGate>
  );
}
