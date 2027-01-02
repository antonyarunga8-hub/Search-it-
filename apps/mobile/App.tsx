import { AtkinsonHyperlegibleMono_500Medium } from '@expo-google-fonts/atkinson-hyperlegible-mono';
import { AtkinsonHyperlegibleNext_400Regular, AtkinsonHyperlegibleNext_700Bold } from '@expo-google-fonts/atkinson-hyperlegible-next';
import { Feather } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Image, useColorScheme } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Account, Alerts, Assistant, Check, Help, Monitors, Report, type Routes } from './src/screens';
import { FONT, useColors } from './src/ui';
// Metro turns these into bundled pictures at the right density.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const LOGO = { light: require('./assets/logo-light.png'), dark: require('./assets/logo-dark.png') };
function Brand() { return <Image source={useColorScheme() === 'dark' ? LOGO.dark : LOGO.light} style={{ width: 126, height: 28 }} accessibilityLabel="Search-it" />; }
const Tab = createBottomTabNavigator(), Stack = createNativeStackNavigator<Routes>();
const TABS = [['Check', Check, 'search'], ['Monitoring', Monitors, 'eye'], ['Alerts', Alerts, 'bell'], ['Ask', Assistant, 'message-circle'], ['Account', Account, 'user']] as const;
/** Taller than the library default, which cuts off the labels in this typeface. */
const TAB_BAR = 64;
function Tabs() { const c = useColors(), { bottom } = useSafeAreaInsets(); return <Tab.Navigator screenOptions={{ headerStyle: { backgroundColor: c.surface }, headerTitleStyle: { fontFamily: FONT.bold, color: c.ink }, tabBarStyle: { height: TAB_BAR + bottom, paddingTop: 4, backgroundColor: c.surface, borderTopColor: c.line }, tabBarActiveTintColor: c.brand, tabBarInactiveTintColor: c.muted, tabBarLabelStyle: { fontFamily: FONT.bold, fontSize: 12, lineHeight: 18 } }}>{TABS.map(([name, component, icon]) => <Tab.Screen key={name} name={name} component={component} options={{ title: name, headerTitle: Brand, tabBarIcon: ({ color, size }) => <Feather name={icon} color={color} size={size} /> }} />)}</Tab.Navigator>; }
/** Links such as searchit://report/example.com open a report directly. */
const linking = { prefixes: ['searchit://'], config: { screens: { Tabs: '', Report: 'report/:domain', Help: 'help' } } };
export default function App() {
  const dark = useColorScheme() === 'dark', c = useColors(), [ready, failed] = useFonts({ AtkinsonHyperlegibleNext_400Regular, AtkinsonHyperlegibleNext_700Bold, AtkinsonHyperlegibleMono_500Medium }); if (!ready && !failed) return null; const base = dark ? DarkTheme : DefaultTheme;
  return <SafeAreaProvider><NavigationContainer linking={linking} theme={{ ...base, colors: { ...base.colors, primary: c.brand, background: c.bg, card: c.surface, text: c.ink, border: c.line } }}><Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: c.surface }, headerTintColor: c.brand, headerTitleStyle: { fontFamily: FONT.bold } }}><Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} /><Stack.Screen name="Report" component={Report} options={{ title: 'Report', headerBackTitle: 'Back' }} /><Stack.Screen name="Help" component={Help} options={{ headerBackTitle: 'Back' }} /></Stack.Navigator><StatusBar style="auto" /></NavigationContainer></SafeAreaProvider>;
}
