import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../core/config.dart';
import '../core/theme.dart';
import '../models/pos_models.dart';
import '../providers/pos_provider.dart';
import '../services/thermal_printer_service.dart';

class PaymentDialog extends StatefulWidget {
  const PaymentDialog({super.key});

  @override
  State<PaymentDialog> createState() => _PaymentDialogState();
}

class _PaymentDialogState extends State<PaymentDialog> {
  String _method = 'cash';
  final _paidCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final pos = context.read<PosProvider>();
    _paidCtrl.text = pos.totalAmount.toInt().toString();
    _notesCtrl.text = pos.currentOrderNotes;
  }

  @override
  void dispose() {
    _paidCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final pos = context.read<PosProvider>();
    final paid = _method == 'cash'
        ? (double.tryParse(_paidCtrl.text) ?? 0)
        : pos.totalAmount;

    if (paid < pos.totalAmount) {
      setState(() => _error = 'Nominal uang diterima kurang dari total tagihan.');
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      pos.setOrderNotes(_notesCtrl.text);
      final trx = await pos.submitCheckout(
        paymentMethod: _method,
        amountPaid: paid,
      );
      if (!mounted) return;
      Navigator.pop(context, trx);
    } catch (e) {
      setState(() {
        _error = e.toString().replaceAll('Exception: ', '');
        _submitting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final pos = context.watch<PosProvider>();
    final total = pos.totalAmount;
    final paidNum = _method == 'cash'
        ? (double.tryParse(_paidCtrl.text) ?? 0)
        : total;
    final change = (paidNum - total).clamp(0, double.infinity);

    return Dialog(
      backgroundColor: AppColors.cream50,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 480),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(22),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Proses Pembayaran',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w900,
                        color: AppColors.espresso950,
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(context),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: AppColors.espresso900,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'TOTAL TAGIHAN',
                      style: TextStyle(
                        color: AppColors.cream300,
                        fontWeight: FontWeight.w700,
                        fontSize: 12,
                      ),
                    ),
                    Text(
                      formatRupiah(total),
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w900,
                        fontSize: 22,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              if (!pos.isOnline)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Colors.amber.shade50,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.amber.shade400),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.wifi_off, size: 18, color: Colors.amber.shade900),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'MODE OFFLINE: Transaksi akan disimpan di perangkat & otomatis sinkron saat internet menyala. Struk Bluetooth tetap tercetak.',
                          style: TextStyle(
                            color: Colors.amber.shade900,
                            fontWeight: FontWeight.w700,
                            fontSize: 11,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              if (_error != null)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Colors.red.shade50,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.red.shade300),
                  ),
                  child: Text(
                    _error!,
                    style: TextStyle(
                      color: Colors.red.shade900,
                      fontWeight: FontWeight.w700,
                      fontSize: 12,
                    ),
                  ),
                ),
              const Text(
                'Metode Pembayaran',
                style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  _methodBtn('cash', 'CASH', Icons.payments_outlined),
                  const SizedBox(width: 8),
                  _methodBtn('qris', 'QRIS', Icons.qr_code_2),
                  const SizedBox(width: 8),
                  _methodBtn('transfer', 'TRANSFER', Icons.account_balance),
                ],
              ),
              if (_method == 'cash') ...[
                const SizedBox(height: 14),
                TextField(
                  controller: _paidCtrl,
                  keyboardType: TextInputType.number,
                  onChanged: (_) => setState(() {}),
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w900,
                  ),
                  decoration: const InputDecoration(
                    labelText: 'Uang Tunai Diterima (Rp)',
                  ),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    ActionChip(
                      backgroundColor: AppColors.emerald,
                      label: const Text(
                        'Uang Pas',
                        style: TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w800,
                          fontSize: 12,
                        ),
                      ),
                      onPressed: () {
                        setState(
                            () => _paidCtrl.text = total.toInt().toString());
                      },
                    ),
                    for (final d in [10000, 20000, 50000, 100000])
                      ActionChip(
                        backgroundColor: AppColors.cream100,
                        label: Text(
                          formatNumber(d),
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 12,
                          ),
                        ),
                        onPressed: () {
                          setState(() => _paidCtrl.text = d.toString());
                        },
                      ),
                  ],
                ),
              ],
              const SizedBox(height: 14),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                decoration: BoxDecoration(
                  color: Colors.green.shade50,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: Colors.green.shade300),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'Kembalian:',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        color: Colors.green.shade900,
                      ),
                    ),
                    Text(
                      formatRupiah(change),
                      style: TextStyle(
                        fontWeight: FontWeight.w900,
                        fontSize: 18,
                        color: Colors.green.shade900,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _notesCtrl,
                decoration: const InputDecoration(
                  labelText: 'Catatan Struk (Opsional)',
                  hintText: 'Contoh: Meja 4 / Bungkus terpisah',
                ),
              ),
              const SizedBox(height: 18),
              SizedBox(
                height: 50,
                child: ElevatedButton.icon(
                  onPressed: _submitting ? null : _submit,
                  icon: _submitting
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.check_circle_outline),
                  label: const Text('SELESAIKAN TRANSAKSI'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _methodBtn(String value, String label, IconData icon) {
    final active = _method == value;
    final pos = context.read<PosProvider>();
    return Expanded(
      child: InkWell(
        onTap: () {
          setState(() {
            _method = value;
            if (value != 'cash') {
              _paidCtrl.text = pos.totalAmount.toInt().toString();
            }
          });
        },
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 12),
          decoration: BoxDecoration(
            color: active ? AppColors.amberBar : Colors.white,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: active ? AppColors.amberBar : AppColors.cream300,
            ),
          ),
          child: Column(
            children: [
              Icon(icon, color: active ? Colors.white : AppColors.espresso800),
              const SizedBox(height: 4),
              Text(
                label,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w800,
                  color: active ? Colors.white : AppColors.espresso800,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class ReceiptSuccessDialog extends StatefulWidget {
  final TransactionModel transaction;
  const ReceiptSuccessDialog({super.key, required this.transaction});

  @override
  State<ReceiptSuccessDialog> createState() => _ReceiptSuccessDialogState();
}

class _ReceiptSuccessDialogState extends State<ReceiptSuccessDialog> {
  final _printer = ThermalPrinterService();
  bool _printing = false;
  String? _printMsg;

  Future<void> _printBoth() async {
    setState(() {
      _printing = true;
      _printMsg = null;
    });
    final res = await _printer.printReceiptAndBarOrder(widget.transaction);
    if (!mounted) return;
    setState(() {
      _printing = false;
      _printMsg = res == 'OK'
          ? 'Berhasil cetak 2x (1. Nota Pelanggan + 2. Order Bar Produksi)!'
          : res == 'OK_NOTA_ONLY'
              ? 'Nota Pelanggan berhasil dicetak! (Tiket Bar dilewati karena semua item sudah dikirim via Open Bill)'
              : res;
    });
  }

  Future<void> _printCustomerOnly() async {
    setState(() {
      _printing = true;
      _printMsg = null;
    });
    final res = await _printer.printReceipt(widget.transaction);
    if (!mounted) return;
    setState(() {
      _printing = false;
      _printMsg = res == 'OK' ? 'Nota pelanggan berhasil dicetak!' : res;
    });
  }

  Future<void> _printBarOnly({bool forceAll = false}) async {
    setState(() {
      _printing = true;
      _printMsg = null;
    });
    final res = await _printer.printBarProductionTicket(
      widget.transaction,
      forceAll: forceAll,
    );
    if (!mounted) return;
    setState(() {
      _printing = false;
      _printMsg = res == 'OK' ? 'Order List Bar berhasil dicetak!' : res;
    });
  }

  @override
  Widget build(BuildContext context) {
    final trx = widget.transaction;
    return Dialog(
      backgroundColor: AppColors.cream50,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Icon(Icons.check_circle, color: AppColors.emerald, size: 48),
              const SizedBox(height: 8),
              const Text(
                'Transaksi Berhasil!',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w900,
                  color: AppColors.espresso950,
                ),
              ),
              Text(
                '#${trx.invoiceNumber} • ${formatRupiah(trx.totalAmount)}',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: AppColors.espresso600,
                ),
              ),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.cream300),
                ),
                child: Column(
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text('Pelanggan:', style: TextStyle(fontSize: 12)),
                        Text(trx.customerName,
                            style: const TextStyle(
                                fontWeight: FontWeight.w800, fontSize: 12)),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text('Dibayar:', style: TextStyle(fontSize: 12)),
                        Text(
                          '${formatRupiah(trx.amountPaid)} (${trx.paymentMethod.toUpperCase()})',
                          style: const TextStyle(
                              fontWeight: FontWeight.w700, fontSize: 12),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text('Kembalian:', style: TextStyle(fontSize: 12)),
                        Text(
                          formatRupiah(trx.changeAmount),
                          style: const TextStyle(
                            fontWeight: FontWeight.w900,
                            fontSize: 14,
                            color: AppColors.emerald,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              if (_printMsg != null) ...[
                const SizedBox(height: 10),
                Text(
                  _printMsg!,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: _printMsg!.contains('berhasil')
                        ? AppColors.emerald
                        : AppColors.danger,
                  ),
                ),
              ],
              if (trx.unprintedBarItems != null &&
                  trx.unprintedBarItems!.isEmpty) ...[
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: Colors.green.shade50,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.green.shade300),
                  ),
                  child: const Text(
                    '✓ Semua item sudah dikirim ke Bar via Open Bill. Hanya Nota Pelanggan yang perlu dicetak agar tidak produksi ganda.',
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: AppColors.emerald,
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 16),
              ElevatedButton.icon(
                onPressed: _printing ? null : _printBoth,
                style: ElevatedButton.styleFrom(
                  backgroundColor: (trx.unprintedBarItems != null &&
                          trx.unprintedBarItems!.isEmpty)
                      ? AppColors.emerald
                      : AppColors.amberBar,
                  foregroundColor: Colors.white,
                ),
                icon: _printing
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Icon(Icons.print),
                label: Text(
                  (trx.unprintedBarItems != null &&
                          trx.unprintedBarItems!.isEmpty)
                      ? 'CETAK NOTA PELANGGAN SAJA'
                      : (trx.unprintedBarItems != null &&
                              trx.unprintedBarItems!.isNotEmpty)
                          ? 'CETAK 2x (NOTA + ${trx.unprintedBarItems!.fold<int>(0, (s, i) => s + i.qty.toInt())} TAMBAHAN BAR)'
                          : 'CETAK 2x (NOTA + ORDER BAR)',
                ),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: _printing ? null : _printCustomerOnly,
                      child: const Text('Nota Saja',
                          style: TextStyle(fontSize: 11)),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton(
                      onPressed: _printing
                          ? null
                          : () => _printBarOnly(
                                forceAll: trx.unprintedBarItems != null &&
                                    trx.unprintedBarItems!.isEmpty,
                              ),
                      child: Text(
                        (trx.unprintedBarItems != null &&
                                trx.unprintedBarItems!.isEmpty)
                            ? 'Reprint Bar'
                            : 'Order Bar',
                        style: const TextStyle(fontSize: 11),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              OutlinedButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Tutup & Transaksi Baru'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
