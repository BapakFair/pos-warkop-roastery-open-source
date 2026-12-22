import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../core/config.dart';
import '../core/theme.dart';
import '../models/pos_models.dart';
import '../providers/pos_provider.dart';
import '../services/thermal_printer_service.dart';

class TodayTransactionsView extends StatelessWidget {
  final void Function(String message, {bool isWarning}) onFeedback;
  const TodayTransactionsView({super.key, required this.onFeedback});

  @override
  Widget build(BuildContext context) {
    final pos = context.watch<PosProvider>();
    final list = pos.areaTodayTransactions;

    return Padding(
      padding: const EdgeInsets.all(14),
      child: Card(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Transaksi Hari Ini — Area ${pos.activeArea.toUpperCase()}',
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w900,
                          color: AppColors.espresso950,
                        ),
                      ),
                      const Text(
                        'Ketuk transaksi untuk melihat Detail, melakukan VOID (wajib alasan), atau Cetak Struk Bluetooth.',
                        style: TextStyle(
                          fontSize: 12,
                          color: AppColors.espresso600,
                        ),
                      ),
                    ],
                  ),
                  IconButton.filledTonal(
                    onPressed: () => pos.loadAllData(),
                    icon: const Icon(Icons.refresh),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
            Expanded(
              child: list.isEmpty
                  ? Center(
                      child: Text(
                        'Belum ada transaksi hari ini di area ${pos.activeArea.toUpperCase()}.',
                        style: const TextStyle(color: AppColors.espresso600),
                      ),
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.all(12),
                      itemCount: list.length,
                      separatorBuilder: (_, __) => const SizedBox(height: 10),
                      itemBuilder: (ctx, idx) {
                        final trx = list[idx];
                        final voidMeta = parseVoidTransactionNotes(trx.notes);
                        return InkWell(
                          onTap: () => _openDetailDialog(ctx, trx),
                          borderRadius: BorderRadius.circular(14),
                          child: Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: voidMeta.isVoided
                                  ? Colors.red.shade50
                                  : AppColors.cream50,
                              borderRadius: BorderRadius.circular(14),
                              border: Border.all(
                                color: voidMeta.isVoided
                                    ? Colors.red.shade300
                                    : AppColors.cream300,
                              ),
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Wrap(
                                        spacing: 8,
                                        crossAxisAlignment:
                                            WrapCrossAlignment.center,
                                        children: [
                                          Text(
                                            trx.invoiceNumber,
                                            style: TextStyle(
                                              fontWeight: FontWeight.w900,
                                              fontSize: 14,
                                              decoration: voidMeta.isVoided
                                                  ? TextDecoration.lineThrough
                                                  : null,
                                              color: voidMeta.isVoided
                                                  ? AppColors.danger
                                                  : AppColors.espresso950,
                                            ),
                                          ),
                                          Container(
                                            padding: const EdgeInsets.symmetric(
                                                horizontal: 8, vertical: 2),
                                            decoration: BoxDecoration(
                                              color: Colors.amber.shade100,
                                              borderRadius:
                                                  BorderRadius.circular(6),
                                            ),
                                            child: Text(
                                              trx.paymentMethod.toUpperCase(),
                                              style: const TextStyle(
                                                fontSize: 10,
                                                fontWeight: FontWeight.w800,
                                              ),
                                            ),
                                          ),
                                          if (trx.isOfflinePending)
                                            Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                      horizontal: 8,
                                                      vertical: 2),
                                              decoration: BoxDecoration(
                                                color: Colors.orange.shade800,
                                                borderRadius:
                                                    BorderRadius.circular(6),
                                              ),
                                              child: const Text(
                                                'OFFLINE • BELUM SINKRON',
                                                style: TextStyle(
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w800,
                                                  color: Colors.white,
                                                ),
                                              ),
                                            ),
                                          if (voidMeta.isVoided)
                                            Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                      horizontal: 8,
                                                      vertical: 2),
                                              decoration: BoxDecoration(
                                                color: AppColors.danger,
                                                borderRadius:
                                                    BorderRadius.circular(6),
                                              ),
                                              child: const Text(
                                                'VOID / BATAL',
                                                style: TextStyle(
                                                  fontSize: 10,
                                                  fontWeight: FontWeight.w800,
                                                  color: Colors.white,
                                                ),
                                              ),
                                            ),
                                        ],
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        '${trx.customerName} • ${formatDateTime(trx.createdAt)}',
                                        style: const TextStyle(
                                          fontSize: 12,
                                          color: AppColors.espresso600,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        trx.items
                                            .map((i) =>
                                                '${i.qty.toInt()}x ${i.itemName}')
                                            .join(', '),
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                      if (voidMeta.isVoided)
                                        Padding(
                                          padding:
                                              const EdgeInsets.only(top: 4),
                                          child: Text(
                                            'Alasan VOID: ${voidMeta.reason} (${voidMeta.voidedBy})',
                                            style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w700,
                                              color: Colors.red.shade900,
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Text(
                                      formatRupiah(trx.totalAmount),
                                      style: TextStyle(
                                        fontWeight: FontWeight.w900,
                                        fontSize: 15,
                                        decoration: voidMeta.isVoided
                                            ? TextDecoration.lineThrough
                                            : null,
                                        color: voidMeta.isVoided
                                            ? AppColors.danger
                                            : AppColors.espresso950,
                                      ),
                                    ),
                                    const SizedBox(height: 6),
                                    Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        if (!voidMeta.isVoided &&
                                            !trx.isOfflinePending)
                                          TextButton(
                                            onPressed: () => _openDetailDialog(
                                              ctx,
                                              trx,
                                              openVoid: true,
                                            ),
                                            style: TextButton.styleFrom(
                                              foregroundColor: AppColors.danger,
                                            ),
                                            child: const Text('VOID',
                                                style: TextStyle(
                                                    fontWeight:
                                                        FontWeight.w900)),
                                          ),
                                        ElevatedButton.icon(
                                          onPressed: () =>
                                              _openDetailDialog(ctx, trx),
                                          style: ElevatedButton.styleFrom(
                                            padding: const EdgeInsets.symmetric(
                                                horizontal: 12, vertical: 8),
                                          ),
                                          icon: const Icon(Icons.visibility,
                                              size: 14),
                                          label: const Text('Detail',
                                              style: TextStyle(fontSize: 12)),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _openDetailDialog(
    BuildContext context,
    TransactionModel trx, {
    bool openVoid = false,
  }) async {
    final msg = await showDialog<String>(
      context: context,
      builder: (_) => _TransactionDetailVoidDialog(
        trx: trx,
        initialShowVoid: openVoid,
      ),
    );
    if (msg != null && msg.isNotEmpty) {
      onFeedback(msg, isWarning: msg.contains('VOID'));
    }
  }
}

class _TransactionDetailVoidDialog extends StatefulWidget {
  final TransactionModel trx;
  final bool initialShowVoid;
  const _TransactionDetailVoidDialog({
    required this.trx,
    required this.initialShowVoid,
  });

  @override
  State<_TransactionDetailVoidDialog> createState() =>
      _TransactionDetailVoidDialogState();
}

class _TransactionDetailVoidDialogState
    extends State<_TransactionDetailVoidDialog> {
  final _reasonCtrl = TextEditingController();
  final _printer = ThermalPrinterService();
  late bool _showVoidForm;
  bool _submitting = false;
  bool _printing = false;
  String? _error;

  static const _presetReasons = [
    'Salah input menu / item pesanan',
    'Salah input metode pembayaran',
    'Pelanggan batal / ganti pesanan',
    'Salah input jumlah (qty) pesanan',
    'Transaksi duplikat / dobel input',
  ];

  @override
  void initState() {
    super.initState();
    _showVoidForm = widget.initialShowVoid;
  }

  @override
  void dispose() {
    _reasonCtrl.dispose();
    super.dispose();
  }

  Future<void> _confirmVoid() async {
    final reason = _reasonCtrl.text.trim();
    if (reason.length < 3) {
      setState(() => _error = 'Alasan VOID wajib diisi minimal 3 karakter.');
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final msg = await context.read<PosProvider>().submitVoid(
            widget.trx,
            reason,
          );
      if (!mounted) return;
      Navigator.pop(context, msg);
    } catch (e) {
      setState(() {
        _error = e.toString().replaceAll('Exception: ', '');
        _submitting = false;
      });
    }
  }

  Future<void> _reprint() async {
    setState(() => _printing = true);
    final res = await _printer.printReceipt(widget.trx);
    if (!mounted) return;
    setState(() {
      _printing = false;
      if (res != 'OK') _error = res;
    });
    if (res == 'OK') {
      Navigator.pop(context, 'Struk #${widget.trx.invoiceNumber} berhasil dicetak.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final trx = widget.trx;
    final voidMeta = parseVoidTransactionNotes(trx.notes);

    return Dialog(
      backgroundColor: AppColors.cream50,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 520, maxHeight: 680),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Detail Transaksi #${trx.invoiceNumber}',
                          style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w900,
                            color: AppColors.espresso950,
                          ),
                        ),
                        Text(
                          '${trx.customerName} • Kasir: ${trx.cashierName} • ${formatDateTime(trx.createdAt)}',
                          style: const TextStyle(
                            fontSize: 11,
                            color: AppColors.espresso600,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(context),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
              const Divider(),
              if (voidMeta.isVoided)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.red.shade50,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: Colors.red.shade300),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'STATUS: VOID / DIBATALKAN',
                        style: TextStyle(
                          fontWeight: FontWeight.w900,
                          color: AppColors.danger,
                          fontSize: 12,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text('Alasan: ${voidMeta.reason}',
                          style: const TextStyle(fontSize: 12)),
                      Text('Oleh: ${voidMeta.voidedBy}',
                          style: const TextStyle(fontSize: 11)),
                    ],
                  ),
                ),
              // Daftar Item
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: AppColors.cream300),
                ),
                child: Column(
                  children: trx.items
                      .map(
                        (item) => Padding(
                          padding: const EdgeInsets.symmetric(vertical: 4),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${item.qty.toInt()}x ${item.itemName} (${item.unitName})',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w800,
                                        fontSize: 13,
                                      ),
                                    ),
                                    if (item.itemNotes.isNotEmpty)
                                      Text(
                                        item.itemNotes,
                                        style: const TextStyle(
                                          fontSize: 11,
                                          fontStyle: FontStyle.italic,
                                          color: AppColors.espresso600,
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                              Text(
                                formatRupiah(item.subtotal),
                                style: const TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 13,
                                ),
                              ),
                            ],
                          ),
                        ),
                      )
                      .toList(),
                ),
              ),
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.cream100,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'Total (${trx.paymentMethod.toUpperCase()})',
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
                    Text(
                      formatRupiah(trx.totalAmount),
                      style: TextStyle(
                        fontWeight: FontWeight.w900,
                        fontSize: 17,
                        decoration:
                            voidMeta.isVoided ? TextDecoration.lineThrough : null,
                      ),
                    ),
                  ],
                ),
              ),
              if (_error != null) ...[
                const SizedBox(height: 10),
                Text(
                  _error!,
                  style: const TextStyle(
                    color: AppColors.danger,
                    fontWeight: FontWeight.w700,
                    fontSize: 12,
                  ),
                ),
              ],
              if (!voidMeta.isVoided && _showVoidForm) ...[
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: Colors.red.shade50,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: Colors.red.shade400, width: 1.5),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Text(
                        'Alasan VOID / Cancel Order (Wajib Diisi):',
                        style: TextStyle(
                          fontWeight: FontWeight.w900,
                          fontSize: 13,
                          color: AppColors.danger,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: _presetReasons
                            .map(
                              (preset) => ActionChip(
                                label: Text(preset,
                                    style: const TextStyle(fontSize: 11)),
                                onPressed: () {
                                  setState(() => _reasonCtrl.text = preset);
                                },
                              ),
                            )
                            .toList(),
                      ),
                      const SizedBox(height: 10),
                      TextField(
                        controller: _reasonCtrl,
                        maxLines: 2,
                        decoration: const InputDecoration(
                          hintText:
                              'Tuliskan alasan kenapa order ini di-VOID...',
                        ),
                      ),
                      const SizedBox(height: 10),
                      ElevatedButton.icon(
                        onPressed: _submitting ? null : _confirmVoid,
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppColors.danger,
                        ),
                        icon: _submitting
                            ? const SizedBox(
                                width: 16,
                                height: 16,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Icon(Icons.block),
                        label: const Text('KONFIRMASI VOID & KEMBALIKAN STOK'),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 14),
              Row(
                children: [
                  if (!voidMeta.isVoided && !_showVoidForm)
                    ElevatedButton.icon(
                      onPressed: () => setState(() => _showVoidForm = true),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.danger,
                      ),
                      icon: const Icon(Icons.block, size: 16),
                      label: const Text('VOID Order'),
                    ),
                  const Spacer(),
                  ElevatedButton.icon(
                    onPressed: _printing ? null : _reprint,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.amberBar,
                    ),
                    icon: const Icon(Icons.print, size: 16),
                    label: Text(_printing ? 'Mencetak...' : 'Cetak Struk'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
