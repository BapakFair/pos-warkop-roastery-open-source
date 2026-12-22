import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'core/config.dart';
import 'core/theme.dart';
import 'providers/pos_provider.dart';
import 'screens/login_screen.dart';
import 'screens/pos_home_screen.dart';
import 'services/supabase_pos_service.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('id_ID', null);

  // Fullscreen Immersive Sticky untuk Tablet Kasir (Galaxy Tab A9 dll)
  // agar navigation bar bawah Android tidak menutupi tombol Proses Pembayaran
  await SystemChrome.setEnabledSystemUIMode(
    SystemUiMode.immersiveSticky,
    overlays: [],
  );

  await Supabase.initialize(
    url: SupabaseConfig.url,
    anonKey: SupabaseConfig.anonKey,
  );

  final prefs = await SharedPreferences.getInstance();
  final hasCachedLogin =
      prefs.getBool(SupabasePosService.loggedInFlagPrefKey) == true;

  runApp(
    ChangeNotifierProvider(
      create: (_) => PosProvider(),
      child: PosWarkopApp(hasCachedLogin: hasCachedLogin),
    ),
  );
}

class PosWarkopApp extends StatelessWidget {
  final bool hasCachedLogin;
  const PosWarkopApp({super.key, required this.hasCachedLogin});

  @override
  Widget build(BuildContext context) {
    final session = Supabase.instance.client.auth.currentSession;
    return MaterialApp(
      title: 'POS WARKOP & ROASTERY',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.lightTheme,
      home: (session != null || hasCachedLogin)
          ? const PosHomeScreen()
          : const LoginScreen(),
    );
  }
}
