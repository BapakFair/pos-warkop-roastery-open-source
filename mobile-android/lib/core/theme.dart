import 'package:flutter/material.dart';

class AppColors {
  static const Color espresso950 = Color(0xFF1A100C);
  static const Color espresso900 = Color(0xFF261710);
  static const Color espresso800 = Color(0xFF3A2318);
  static const Color espresso700 = Color(0xFF523222);
  static const Color espresso600 = Color(0xFF6F4530);

  static const Color cream50 = Color(0xFFFDFBF7);
  static const Color cream100 = Color(0xFFF8F3EA);
  static const Color cream200 = Color(0xFFEFE5D4);
  static const Color cream300 = Color(0xFFE2D1B5);

  static const Color amberBar = Color(0xFFD97706);
  static const Color terracottaRoastery = Color(0xFFC2410C);
  static const Color emerald = Color(0xFF047857);
  static const Color danger = Color(0xFFDC2626);
}

class AppTheme {
  static ThemeData get lightTheme {
    return ThemeData(
      useMaterial3: true,
      scaffoldBackgroundColor: AppColors.cream50,
      colorScheme: ColorScheme.fromSeed(
        seedColor: AppColors.amberBar,
        primary: AppColors.espresso900,
        secondary: AppColors.amberBar,
        surface: AppColors.cream50,
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: AppColors.espresso950,
        foregroundColor: AppColors.cream50,
        elevation: 0,
      ),
      cardTheme: CardThemeData(
        color: Colors.white,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: AppColors.cream300),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: AppColors.cream300),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: AppColors.cream300),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: AppColors.amberBar, width: 1.8),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: AppColors.espresso900,
          foregroundColor: AppColors.cream50,
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
          ),
          textStyle: const TextStyle(
            fontWeight: FontWeight.w800,
            fontSize: 14,
          ),
        ),
      ),
    );
  }
}
