import 'dart:async';
import 'package:flutter/material.dart';
import '../core/theme.dart';
import '../services/supabase_pos_service.dart';
import 'pos_home_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _service = SupabasePosService();

  bool _obscure = true;
  bool _loading = false;
  String? _error;

  // Adaptive Exponential Backoff Anti-BruteForce
  int _failedCount = 0;
  int _cooldownSec = 0;
  Timer? _timer;

  @override
  void dispose() {
    _timer?.cancel();
    _emailCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  int _cooldownForFailures(int fails) {
    const schedule = [0, 0, 0, 5, 15, 30, 60, 180, 900];
    if (fails >= schedule.length) return 900;
    return schedule[fails];
  }

  void _startCooldown(int seconds) {
    _timer?.cancel();
    setState(() => _cooldownSec = seconds);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (_cooldownSec <= 1) {
        t.cancel();
        if (mounted) setState(() => _cooldownSec = 0);
      } else {
        if (mounted) setState(() => _cooldownSec--);
      }
    });
  }

  Future<void> _handleLogin() async {
    if (_cooldownSec > 0) return;
    final email = _emailCtrl.text.trim();
    final pass = _passCtrl.text;

    if (email.isEmpty || pass.isEmpty) {
      setState(() => _error = 'Email dan kata sandi wajib diisi.');
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      await _service.signIn(email, pass);
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => const PosHomeScreen()),
      );
    } catch (e) {
      _failedCount++;
      final penalty = _cooldownForFailures(_failedCount);
      if (penalty > 0) {
        _startCooldown(penalty);
      }
      setState(() {
        _error =
            'Login gagal. Periksa email & kata sandi Anda.${penalty > 0 ? ' Tunggu $penalty detik (Proteksi Brute-Force).' : ''}';
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.espresso950,
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 440),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 72,
                  height: 72,
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [AppColors.amberBar, AppColors.terracottaRoastery],
                    ),
                    borderRadius: BorderRadius.circular(20),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.4),
                        blurRadius: 18,
                      ),
                    ],
                  ),
                  child: const Icon(Icons.coffee, color: Colors.white, size: 38),
                ),
                const SizedBox(height: 14),
                const Text(
                  'KOPI RAHAYU',
                  style: TextStyle(
                    color: AppColors.cream50,
                    fontSize: 26,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 2,
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'TABLET KASIR POS • BAR & ROASTERY (ANDROID APK)',
                  style: TextStyle(
                    color: AppColors.cream300,
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 1.2,
                  ),
                ),
                const SizedBox(height: 24),
                Container(
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(
                    color: AppColors.cream50,
                    borderRadius: BorderRadius.circular(22),
                    border: Border.all(color: AppColors.cream300),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Text(
                        'Masuk Kasir Operasional',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: AppColors.espresso950,
                        ),
                      ),
                      const SizedBox(height: 4),
                      const Text(
                        'Gunakan akun Kasir / Admin yang terdaftar di Supabase Kopi Rahayu.',
                        style: TextStyle(
                          fontSize: 12,
                          color: AppColors.espresso600,
                        ),
                      ),
                      const SizedBox(height: 18),
                      if (_error != null)
                        Container(
                          margin: const EdgeInsets.only(bottom: 14),
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: Colors.red.shade50,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: Colors.red.shade300),
                          ),
                          child: Row(
                            children: [
                              const Icon(Icons.error_outline,
                                  color: AppColors.danger, size: 18),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  _error!,
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                    color: Colors.red.shade900,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      TextField(
                        controller: _emailCtrl,
                        keyboardType: TextInputType.emailAddress,
                        decoration: const InputDecoration(
                          labelText: 'Alamat Email',
                          prefixIcon: Icon(Icons.mail_outline),
                          hintText: 'kasir@kopirahayu.id',
                        ),
                      ),
                      const SizedBox(height: 14),
                      TextField(
                        controller: _passCtrl,
                        obscureText: _obscure,
                        onSubmitted: (_) => _handleLogin(),
                        decoration: InputDecoration(
                          labelText: 'Kata Sandi',
                          prefixIcon: const Icon(Icons.lock_outline),
                          suffixIcon: IconButton(
                            onPressed: () =>
                                setState(() => _obscure = !_obscure),
                            icon: Icon(_obscure
                                ? Icons.visibility_outlined
                                : Icons.visibility_off_outlined),
                          ),
                        ),
                      ),
                      const SizedBox(height: 20),
                      SizedBox(
                        height: 50,
                        child: ElevatedButton(
                          onPressed:
                              (_loading || _cooldownSec > 0) ? null : _handleLogin,
                          child: _loading
                              ? const SizedBox(
                                  width: 22,
                                  height: 22,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2.5,
                                    color: Colors.white,
                                  ),
                                )
                              : Text(
                                  _cooldownSec > 0
                                      ? 'Terkunci Sementara ($_cooldownSec dtk)'
                                      : 'MASUK KE KASIR POS',
                                ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
