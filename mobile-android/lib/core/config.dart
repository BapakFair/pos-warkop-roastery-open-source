import 'dart:convert';
import 'package:intl/intl.dart';

class SupabaseConfig {
  /// Isi melalui --dart-define saat build, atau ganti sementara saat development lokal.
  /// Contoh: flutter build apk --release --dart-define=SUPABASE_URL=https://xxx.supabase.co --dart-define=SUPABASE_ANON_KEY=eyJ...
  static const String url = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://YOUR_PROJECT_ID.supabase.co',
  );
  static const String anonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue: 'YOUR_SUPABASE_ANON_KEY',
  );
}

final _rupiahFmt = NumberFormat.currency(
  locale: 'id_ID',
  symbol: 'Rp ',
  decimalDigits: 0,
);

final _numberFmt = NumberFormat.decimalPattern('id_ID');

String formatRupiah(num value) => _rupiahFmt.format(value);
String formatNumber(num value) => _numberFmt.format(value);

String formatDateTime(String isoString) {
  try {
    final dt = DateTime.parse(isoString).toLocal();
    return DateFormat('dd MMM yyyy, HH:mm', 'id_ID').format(dt);
  } catch (_) {
    return isoString;
  }
}

class VoidMetaInfo {
  final bool isVoided;
  final String reason;
  final String voidedBy;
  final String voidedAt;
  final String originalNotes;

  const VoidMetaInfo({
    required this.isVoided,
    required this.reason,
    required this.voidedBy,
    required this.voidedAt,
    required this.originalNotes,
  });
}

const _voidPrefix = '[VOID]';

VoidMetaInfo parseVoidTransactionNotes(String? notes) {
  final raw = (notes ?? '').trim();
  if (!raw.startsWith(_voidPrefix)) {
    return VoidMetaInfo(
      isVoided: false,
      reason: '',
      voidedBy: '',
      voidedAt: '',
      originalNotes: raw,
    );
  }
  final after = raw.substring(_voidPrefix.length);
  final splitIdx = after.indexOf(' || ');
  final jsonPart = splitIdx >= 0 ? after.substring(0, splitIdx) : after;
  final original = splitIdx >= 0 ? after.substring(splitIdx + 4).trim() : '';

  try {
    final map = jsonDecode(jsonPart) as Map<String, dynamic>;
    return VoidMetaInfo(
      isVoided: true,
      reason: (map['reason'] ?? 'Salah input pesanan').toString(),
      voidedBy: (map['voidedBy'] ?? 'Kasir').toString(),
      voidedAt: (map['voidedAt'] ?? '').toString(),
      originalNotes: original,
    );
  } catch (_) {
    return VoidMetaInfo(
      isVoided: true,
      reason: after,
      voidedBy: 'Staff',
      voidedAt: '',
      originalNotes: '',
    );
  }
}

String encodeVoidTransactionNotes(
  String? existingNotes, {
  required String reason,
  required String voidedBy,
}) {
  final parsed = parseVoidTransactionNotes(existingNotes);
  final payload = jsonEncode({
    'reason': reason.trim(),
    'voidedBy': voidedBy.trim(),
    'voidedAt': DateTime.now().toUtc().toIso8601String(),
  });
  if (parsed.originalNotes.isNotEmpty) {
    return '$_voidPrefix$payload || ${parsed.originalNotes}';
  }
  return '$_voidPrefix$payload';
}
