import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../core/config.dart';
import '../core/theme.dart';
import '../models/pos_models.dart';
import '../providers/pos_provider.dart';
import '../screens/login_screen.dart';
import '../widgets/payment_dialog.dart';
import '../widgets/printer_settings_dialog.dart';
import '../widgets/roasting_service_view.dart';
import '../widgets/shift_dialogs.dart';
import '../widgets/today_transactions_view.dart';
import '../services/thermal_printer_service.dart';

class PosHomeScreen extends StatefulWidget {
  const PosHomeScreen({super.key});

  @override
  State<PosHomeScreen> createState() => _PosHomeScreenState();
}

class _PosHomeScreenState extends State<PosHomeScreen>
    with WidgetsBindingObserver {
  final _searchCtrl = TextEditingController();
  final _customerCtrl = TextEditingController();
  final _discountCtrl = TextEditingController();

  String _selectedCategoryId = 'all';
  String _mobilePane = 'catalog'; // 'catalog' | 'cart' on smaller phones
  bool _isCheckInDialogShowing = false;

  // Instant Cashier Visual Feedback (Flash + Semi-Transparent Pill)
  String? _flashedItemId;
  String _flashedType = 'add'; // 'add' | 'remove'
  String? _cartFlashType;
  String? _noticeTitle;
  String? _noticeSubtitle;
  Timer? _flashTimer;
  Timer? _noticeTimer;

  static const _barQuickNotes = [
    'Less Sugar',
    'Normal Sugar',
    'No Sugar',
    'Less Ice',
    'Extra Ice',
    'Hot',
    'Extra Shot',
  ];

  static const _roasteryGrindOptions = [
    'Roasted Bean',
    'Giling Halus',
    'Giling Medium',
    'Giling Kasar',
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    Future.microtask(() async {
      final pos = context.read<PosProvider>();
      pos.onAutoSyncComplete = (title, subtitle) {
        if (!mounted) return;
        _triggerFeedback(type: 'add', title: title, subtitle: subtitle);
      };
      await pos.loadAllData();
      pos.startConnectivityMonitor();
      if (!mounted) return;
      await _enforceCashierShiftFlow();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!mounted) return;
    context.read<PosProvider>().onAppLifecycleChanged(state);
  }

  Future<void> _enforceCashierShiftFlow() async {
    final pos = context.read<PosProvider>();
    if (pos.profile == null || pos.profile!.isAdmin) return;
    if (!pos.isOnline && pos.activeBarShift == null) return;

    final shift = pos.activeBarShift;
    if (shift != null && shift.isPreviousDay) {
      await _openSettlementDialog(mustSettle: true);
      if (!mounted) return;
      if (pos.activeBarShift == null) {
        await _openCheckInDialog(canDismiss: false);
      }
    } else if (shift == null) {
      await _openCheckInDialog(canDismiss: false);
    }
  }

  Future<void> _openCheckInDialog({bool canDismiss = true}) async {
    if (_isCheckInDialogShowing) return;
    _isCheckInDialogShowing = true;
    try {
      final shift = await showDialog<CashierShiftModel>(
        context: context,
        barrierDismissible: canDismiss,
        builder: (_) => ShiftCheckInDialog(canDismiss: canDismiss),
      );
      if (shift != null && mounted) {
        _triggerFeedback(
          type: 'add',
          title: 'Check-In: ${shift.cashierName}',
          subtitle: 'Kas Starting ${formatRupiah(shift.startingCash)}',
        );
      }
    } finally {
      _isCheckInDialogShowing = false;
    }
  }

  Future<void> _openSettlementDialog({bool mustSettle = false}) async {
    final pos = context.read<PosProvider>();
    final shift = pos.activeBarShift;
    if (shift == null) {
      await _openCheckInDialog(canDismiss: true);
      return;
    }

    final recap = await showDialog<SettlementRecapModel>(
      context: context,
      barrierDismissible: !mustSettle,
      builder: (_) => ShiftSettlementDialog(
        shift: shift,
        mustSettleBeforeNewShift: mustSettle,
      ),
    );
    if (recap != null && mounted) {
      _triggerFeedback(
        type: 'add',
        title: 'Settlement Selesai (${recap.totalBills} Bill)',
        subtitle: 'Omzet ${formatRupiah(recap.totalOmzet)}',
      );
      if (mustSettle && !(pos.profile?.isAdmin ?? false)) {
        await _openCheckInDialog(canDismiss: false);
      }
    }
  }

  Future<void> _confirmAndLogout() async {
    final pos = context.read<PosProvider>();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppColors.cream50,
        title: const Row(
          children: [
            Icon(Icons.logout, color: AppColors.danger),
            SizedBox(width: 8),
            Text(
              'Keluar dari Akun Kasir?',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900),
            ),
          ],
        ),
        content: const Text(
          'Anda harus memasukkan email & kata sandi lagi untuk masuk kembali. Untuk pergantian shift kasir harian cukup gunakan menu Settlement Closing tanpa perlu Logout.',
          style: TextStyle(fontSize: 13, color: AppColors.espresso700),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Batal'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.danger,
              foregroundColor: Colors.white,
            ),
            child: const Text('Ya, Logout'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    await pos.logout();
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(builder: (_) => const LoginScreen()),
    );
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _flashTimer?.cancel();
    _noticeTimer?.cancel();
    _searchCtrl.dispose();
    _customerCtrl.dispose();
    _discountCtrl.dispose();
    super.dispose();
  }

  void _triggerFeedback({
    required String type,
    required String title,
    required String subtitle,
    String? itemId,
  }) {
    _flashTimer?.cancel();
    _noticeTimer?.cancel();

    setState(() {
      _flashedItemId = itemId;
      _flashedType = type;
      _cartFlashType = type;
      _noticeTitle = title;
      _noticeSubtitle = subtitle;
    });

    _flashTimer = Timer(const Duration(milliseconds: 850), () {
      if (mounted) {
        setState(() {
          _flashedItemId = null;
          _cartFlashType = null;
        });
      }
    });

    _noticeTimer = Timer(const Duration(milliseconds: 1700), () {
      if (mounted) {
        setState(() {
          _noticeTitle = null;
          _noticeSubtitle = null;
        });
      }
    });
  }

  Future<void> _handleSelectItem(PosItemModel item) async {
    final pos = context.read<PosProvider>();
    final avail = pos.checkAvailability(item);
    if (avail != 'OK') {
      _triggerFeedback(
        type: 'remove',
        title: item.name,
        subtitle: avail,
        itemId: item.id,
      );
      return;
    }

    // Jika area ROASTERY atau punya multi-satuan, tampilkan dialog opsi kemasan & gilingan
    if (item.area == 'roastery' || item.units.isNotEmpty) {
      await _showRoasteryOptionDialog(item);
      return;
    }

    pos.addToCart(
      item: item,
      unitName: item.baseUnit,
      conversionFactor: 1,
      baseUnitPrice: item.sellPrice,
      qty: 1,
    );
    _triggerFeedback(
      type: 'add',
      itemId: item.id,
      title: '+1 ${item.name}',
      subtitle: 'Ditambahkan ke Keranjang ${pos.activeArea.toUpperCase()}',
    );
  }

  List<ItemUnitModel> _sortItemVariants(PosItemModel item) {
    final list = List<ItemUnitModel>.from(item.units);
    if (item.area == 'bar') {
      int rank(String name) {
        final lower = name.toLowerCase();
        if (lower.contains('single') && lower.contains('house')) return 0;
        if (lower.contains('double') && lower.contains('house')) return 1;
        if (lower.contains('single') && lower.contains('arabika')) return 2;
        if (lower.contains('double') && lower.contains('arabika')) return 3;
        if (lower.contains('house') || lower.contains('robusta')) return 0;
        if (lower.contains('arabika')) return 1;
        return 10;
      }

      list.sort((a, b) {
        final diff = rank(a.unitName) - rank(b.unitName);
        if (diff != 0) return diff;
        return a.sellPrice.compareTo(b.sellPrice);
      });
      return list;
    }
    list.sort((a, b) => a.conversionFactor.compareTo(b.conversionFactor));
    return list;
  }

  Future<void> _showRoasteryOptionDialog(PosItemModel item) async {
    final pos = context.read<PosProvider>();
    final isBarVariant = item.area == 'bar';
    final units = _sortItemVariants(item);

    String unitName = units.isNotEmpty ? units.first.unitName : item.baseUnit;
    double conversion =
        units.isNotEmpty ? units.first.conversionFactor : 1.0;
    double price = units.isNotEmpty ? units.first.sellPrice : item.sellPrice;
    String grind = _roasteryGrindOptions.first;
    PosItemModel? selectedPack;
    int qty = 1;
    final selectedBarTags = <String>[];
    final customNoteCtrl = TextEditingController();

    await showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => Dialog(
          backgroundColor: AppColors.cream50,
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 460),
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(
                          color: isBarVariant
                              ? AppColors.amberBar.withValues(alpha: 0.15)
                              : AppColors.terracottaRoastery
                                  .withValues(alpha: 0.15),
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          isBarVariant
                              ? 'POS BAR • PILIH VARIAN'
                              : 'POS ROASTERY',
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w900,
                            color: isBarVariant
                                ? AppColors.amberBar
                                : AppColors.terracottaRoastery,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    item.name,
                    style: const TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w900,
                      color: AppColors.espresso950,
                    ),
                  ),
                  Text(
                    isBarVariant
                        ? 'Default terpilih: ${units.isNotEmpty ? units.first.unitName : 'House Bean'}'
                        : 'Stok tersedia: ${formatNumber(item.stockQty)} ${item.baseUnit}',
                    style: const TextStyle(
                        fontSize: 12, color: AppColors.espresso600),
                  ),
                  const Divider(),
                  if (units.isNotEmpty) ...[
                    Text(
                      isBarVariant
                          ? '1. Pilih Varian Biji Kopi:'
                          : '1. Pilih Ukuran Kemasan:',
                      style: const TextStyle(
                          fontWeight: FontWeight.w800, fontSize: 12),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: units.asMap().entries.map((entry) {
                        final idx = entry.key;
                        final u = entry.value;
                        final selected = u.unitName == unitName;
                        final isDefault = isBarVariant && idx == 0;
                        return ChoiceChip(
                          selected: selected,
                          selectedColor: isBarVariant
                              ? AppColors.espresso950
                              : AppColors.terracottaRoastery,
                          label: Text(
                            '${u.unitName}${isDefault ? ' (Default)' : ''} • ${formatRupiah(u.sellPrice)}',
                            style: TextStyle(
                              fontWeight: FontWeight.w800,
                              color: selected
                                  ? Colors.white
                                  : AppColors.espresso900,
                            ),
                          ),
                          onSelected: (_) => setLocal(() {
                            unitName = u.unitName;
                            conversion = u.conversionFactor;
                            price = u.sellPrice;
                          }),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 12),
                  ],
                  if (isBarVariant) ...[
                    const Text('2. Catatan Cepat Bar (Opsional):',
                        style: TextStyle(
                            fontWeight: FontWeight.w800, fontSize: 12)),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: const [
                        'Iced',
                        'Hot',
                        'Less Sugar',
                        'No Sugar',
                        'Less Ice',
                      ].map((tag) {
                        final active = selectedBarTags.contains(tag);
                        return FilterChip(
                          selected: active,
                          selectedColor:
                              AppColors.amberBar.withValues(alpha: 0.2),
                          label: Text(
                            tag,
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          onSelected: (_) => setLocal(() {
                            if (active) {
                              selectedBarTags.remove(tag);
                            } else {
                              selectedBarTags.add(tag);
                            }
                          }),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: customNoteCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Catatan Tambahan (Opsional)',
                        hintText: 'Misal: Pisah es, extra panas',
                        isDense: true,
                      ),
                    ),
                  ] else ...[
                    const Text('2. Opsi Gilingan (Grind Size):',
                        style: TextStyle(
                            fontWeight: FontWeight.w800, fontSize: 12)),
                    const SizedBox(height: 6),
                    DropdownButtonFormField<String>(
                      value: grind,
                      items: _roasteryGrindOptions
                          .map(
                              (g) => DropdownMenuItem(value: g, child: Text(g)))
                          .toList(),
                      onChanged: (v) => setLocal(() => grind = v ?? grind),
                    ),
                    if (pos.roasteryPackagings.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      const Text('3. Potong Stok Kemasan Pouch (Opsional):',
                          style: TextStyle(
                              fontWeight: FontWeight.w800, fontSize: 12)),
                      const SizedBox(height: 6),
                      DropdownButtonFormField<PosItemModel?>(
                        value: selectedPack,
                        items: [
                          const DropdownMenuItem(
                              value: null,
                              child: Text('Tanpa Potong Kemasan')),
                          ...pos.roasteryPackagings.map(
                            (p) => DropdownMenuItem(
                              value: p,
                              child: Text(
                                  '${p.name} (Stok: ${p.stockQty.toInt()})'),
                            ),
                          ),
                        ],
                        onChanged: (v) => setLocal(() => selectedPack = v),
                      ),
                    ],
                  ],
                  const SizedBox(height: 14),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(isBarVariant ? 'Jumlah Cup:' : 'Jumlah Pack:',
                          style: const TextStyle(fontWeight: FontWeight.w800)),
                      Row(
                        children: [
                          IconButton.filledTonal(
                            onPressed:
                                qty > 1 ? () => setLocal(() => qty--) : null,
                            icon: const Icon(Icons.remove),
                          ),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 14),
                            child: Text(
                              '$qty',
                              style: const TextStyle(
                                  fontSize: 16, fontWeight: FontWeight.w900),
                            ),
                          ),
                          IconButton.filled(
                            onPressed: () => setLocal(() => qty++),
                            style: IconButton.styleFrom(
                              backgroundColor: isBarVariant
                                  ? AppColors.espresso950
                                  : AppColors.terracottaRoastery,
                            ),
                            icon: const Icon(Icons.add, color: Colors.white),
                          ),
                        ],
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    onPressed: () {
                      final notesList = <String>[];
                      if (isBarVariant) {
                        notesList.addAll(selectedBarTags);
                        if (customNoteCtrl.text.trim().isNotEmpty) {
                          notesList.add(customNoteCtrl.text.trim());
                        }
                      } else {
                        notesList.add('Giling: $grind');
                      }
                      pos.addToCart(
                        item: item,
                        unitName: unitName,
                        conversionFactor: conversion,
                        baseUnitPrice: price,
                        qty: qty,
                        itemNotes: notesList.join(', '),
                        packagingItemId: isBarVariant ? null : selectedPack?.id,
                        packagingName: isBarVariant ? null : selectedPack?.name,
                      );
                      Navigator.pop(ctx);
                      _triggerFeedback(
                        type: 'add',
                        itemId: item.id,
                        title: '+${qty}x ${item.name} ($unitName)',
                        subtitle:
                            'Ditambahkan ke Keranjang ${isBarVariant ? 'BAR' : 'ROASTERY'}',
                      );
                    },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: isBarVariant
                          ? AppColors.espresso950
                          : AppColors.terracottaRoastery,
                    ),
                    child: Text(
                      'TAMBAH KE KERANJANG • ${formatRupiah(price * qty)}',
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    customNoteCtrl.dispose();
  }

  Future<void> _openPayment() async {
    final pos = context.read<PosProvider>();
    if (pos.currentCart.isEmpty) return;

    if (!(pos.profile?.isAdmin ?? false) && pos.activeBarShift == null) {
      await _openCheckInDialog(canDismiss: true);
      if (!mounted || pos.activeBarShift == null) return;
    }

    final trx = await showDialog<TransactionModel>(
      context: context,
      barrierDismissible: false,
      builder: (_) => const PaymentDialog(),
    );

    if (trx != null && mounted) {
      _customerCtrl.clear();
      _discountCtrl.clear();
      await showDialog(
        context: context,
        builder: (_) => ReceiptSuccessDialog(transaction: trx),
      );
    }
  }

  Future<void> _editLineNote(CartLine line) async {
    final ctrl = TextEditingController(text: line.itemNotes);
    final pos = context.read<PosProvider>();
    final selectedAddons = List<AddOnOption>.from(line.addons);

    await showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          backgroundColor: AppColors.cream50,
          title: Text(
            'Add-On & Catatan: ${line.item.name}',
            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w900),
          ),
          content: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 460),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (line.item.area == 'bar') ...[
                    const Text(
                      'Add-Ons / Tambahan Minuman:',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w900,
                        color: AppColors.espresso900,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: kDrinkAddOns.map((addon) {
                        final active =
                            selectedAddons.any((a) => a.id == addon.id);
                        return FilterChip(
                          selected: active,
                          selectedColor: AppColors.espresso900,
                          checkmarkColor: Colors.amber,
                          label: Text(
                            '${addon.name} (+${(addon.price / 1000).toInt()}k)',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color:
                                  active ? Colors.amber.shade200 : AppColors.espresso900,
                            ),
                          ),
                          onSelected: (_) {
                            setLocal(() {
                              if (active) {
                                selectedAddons
                                    .removeWhere((a) => a.id == addon.id);
                              } else {
                                selectedAddons.add(addon);
                              }
                            });
                          },
                        );
                      }).toList(),
                    ),
                    const Divider(height: 20),
                    const Text(
                      'Catatan Cepat:',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w900,
                        color: AppColors.espresso900,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: _barQuickNotes.map((tag) {
                        final parts = ctrl.text
                            .split(',')
                            .map((e) => e.trim())
                            .where((e) => e.isNotEmpty)
                            .toList();
                        final active = parts.contains(tag);
                        return FilterChip(
                          selected: active,
                          label: Text(tag, style: const TextStyle(fontSize: 11)),
                          onSelected: (_) {
                            if (active) {
                              parts.remove(tag);
                            } else {
                              parts.add(tag);
                            }
                            setLocal(() => ctrl.text = parts.join(', '));
                          },
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 10),
                  ],
                  TextField(
                    controller: ctrl,
                    decoration: const InputDecoration(
                      hintText: 'Catatan tambahan...',
                    ),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('Batal'),
            ),
            ElevatedButton(
              onPressed: () {
                pos.updateLineAddons(line.lineId, selectedAddons);
                pos.updateLineNotes(line.lineId, ctrl.text.trim());
                Navigator.pop(ctx);
              },
              child: const Text('Simpan'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _showSaveOpenBillDialog() async {
    final pos = context.read<PosProvider>();
    if (pos.currentCart.isEmpty) return;

    final labelCtrl = TextEditingController(
      text: pos.currentCustomerName.trim(),
    );

    await showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppColors.cream50,
        title: const Text(
          'Simpan Pesanan (Open Bill)',
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900),
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Simpan pesanan rombongan / meja sementara untuk dibayar belakangan.',
              style: TextStyle(fontSize: 12, color: AppColors.espresso600),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: labelCtrl,
              autofocus: true,
              decoration: const InputDecoration(
                labelText: 'Nama Meja / Rombongan *',
                hintText: 'Contoh: Meja 5 (Rombongan Mas Andi)',
              ),
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppColors.cream100,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Text(
                '${pos.totalItemsCount} item • Estimasi ${formatRupiah(pos.totalAmount)}',
                style: const TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 13,
                ),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Batal'),
          ),
          ElevatedButton.icon(
            onPressed: () async {
              final saved = await pos.saveCurrentAsOpenBill(labelCtrl.text);
              if (!mounted) return;
              _customerCtrl.clear();
              _discountCtrl.clear();
              Navigator.pop(ctx);
              if (saved != null) {
                _triggerFeedback(
                  type: 'add',
                  title: 'Open Bill Disimpan: ${saved.billLabel}',
                  subtitle: 'Pesanan tersimpan sementara',
                );
              }
            },
            icon: const Icon(Icons.bookmark_add, size: 16),
            label: const Text('Simpan Open Bill'),
          ),
        ],
      ),
    );
  }

  Future<String?> _showManualReprintDialog(
    BuildContext parentCtx,
    SavedOpenBillModel bill,
    String cashierName,
  ) async {
    final selectedIndices = <int>{};
    bool isPrinting = false;

    return await showDialog<String>(
      context: parentCtx,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          backgroundColor: AppColors.cream50,
          title: Text(
            'Pilih / Cetak Ulang: ${bill.billLabel}',
            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w900),
          ),
          content: SizedBox(
            width: 420,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Centang item yang ingin dicetak ulang ke Bar (tiket akan diberi tanda REPRINT):',
                    style:
                        TextStyle(fontSize: 12, color: AppColors.espresso600),
                  ),
                  const SizedBox(height: 10),
                  ...bill.rawLines.asMap().entries.map((entry) {
                    final idx = entry.key;
                    final raw = entry.value;
                    final qty = (raw['qty'] as num?)?.toInt() ?? 1;
                    final printed = (raw['printed_qty'] as num?)?.toInt() ?? 0;
                    final name = (raw['item_name'] ?? 'Item').toString();
                    final unit = (raw['unit_name'] ?? 'pcs').toString();
                    final checked = selectedIndices.contains(idx);
                    return CheckboxListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      value: checked,
                      onChanged: (v) => setLocal(() {
                        if (v == true) {
                          selectedIndices.add(idx);
                        } else {
                          selectedIndices.remove(idx);
                        }
                      }),
                      title: Text(
                        '${qty}x $name ($unit)',
                        style: const TextStyle(
                            fontSize: 12, fontWeight: FontWeight.w800),
                      ),
                      subtitle: Text(
                        printed >= qty
                            ? '✓ Sudah terkirim Bar ($printed/$qty)'
                            : 'Belum tercetak: ${qty - printed}',
                        style: TextStyle(
                          fontSize: 10,
                          color: printed >= qty
                              ? AppColors.emerald
                              : AppColors.amberBar,
                        ),
                      ),
                    );
                  }),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: isPrinting ? null : () => Navigator.pop(ctx, null),
              child: const Text('Batal'),
            ),
            ElevatedButton.icon(
              onPressed: (isPrinting || selectedIndices.isEmpty)
                  ? null
                  : () async {
                      setLocal(() => isPrinting = true);
                      final chosenLines = selectedIndices
                          .map((i) => bill.rawLines[i])
                          .toList();
                      final printer = ThermalPrinterService();
                      final res = await printer.printOpenBillProductList(
                        bill,
                        cashierName,
                        customLines: chosenLines,
                        isReprint: true,
                      );
                      if (res == 'OK' && mounted) {
                        await context
                            .read<PosProvider>()
                            .markOpenBillPrinted(bill.billId,
                                lineIndices: selectedIndices);
                      }
                      if (ctx.mounted) {
                        Navigator.pop(ctx, res);
                      }
                    },
              icon: isPrinting
                  ? const SizedBox(
                      width: 14,
                      height: 14,
                      child: CircularProgressIndicator(
                          strokeWidth: 2, color: Colors.white),
                    )
                  : const Icon(Icons.print, size: 16),
              label: Text('Cetak Ulang (${selectedIndices.length})'),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _showOpenBillsListDialog() async {
    String? printingBillId;
    String? dialogStatusMsg;
    bool dialogStatusOk = true;

    await showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => Consumer<PosProvider>(
          builder: (ctx, pos, _) {
            final bills = pos.areaOpenBills;
            return Dialog(
              backgroundColor: AppColors.cream50,
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(20)),
              child: ConstrainedBox(
                constraints:
                    const BoxConstraints(maxWidth: 540, maxHeight: 620),
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.folder_special,
                              color: AppColors.amberBar),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'Open Bill Tersimpan (${pos.activeArea.toUpperCase()})',
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ),
                          TextButton.icon(
                            onPressed: () {
                              showDialog(
                                context: ctx,
                                builder: (_) => const PrinterSettingsDialog(),
                              );
                            },
                            icon: const Icon(Icons.print, size: 16),
                            label: const Text('Atur Printer',
                                style: TextStyle(fontSize: 11)),
                          ),
                          IconButton(
                            onPressed: () => Navigator.pop(ctx),
                            icon: const Icon(Icons.close),
                          ),
                        ],
                      ),
                      if (dialogStatusMsg != null)
                        Container(
                          margin: const EdgeInsets.only(top: 6, bottom: 8),
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: dialogStatusOk
                                ? Colors.green.shade50
                                : Colors.red.shade50,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(
                              color: dialogStatusOk
                                  ? Colors.green.shade300
                                  : Colors.red.shade300,
                            ),
                          ),
                          child: Text(
                            dialogStatusMsg!,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w800,
                              color: dialogStatusOk
                                  ? Colors.green.shade900
                                  : Colors.red.shade900,
                            ),
                          ),
                        ),
                      const Divider(),
                      Expanded(
                        child: bills.isEmpty
                            ? const Center(
                                child: Text(
                                  'Belum ada Open Bill tersimpan di area ini.',
                                  style:
                                      TextStyle(color: AppColors.espresso600),
                                ),
                              )
                            : ListView.separated(
                                itemCount: bills.length,
                                separatorBuilder: (_, __) =>
                                    const SizedBox(height: 10),
                                itemBuilder: (_, idx) {
                                  final b = bills[idx];
                                  final isPrintingThis =
                                      printingBillId == b.billId;
                                  return Container(
                                    padding: const EdgeInsets.all(12),
                                    decoration: BoxDecoration(
                                      color: Colors.white,
                                      borderRadius: BorderRadius.circular(14),
                                      border:
                                          Border.all(color: AppColors.cream300),
                                    ),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                          Row(
                                            mainAxisAlignment:
                                                MainAxisAlignment.spaceBetween,
                                            children: [
                                              Expanded(
                                                child: Wrap(
                                                  crossAxisAlignment:
                                                      WrapCrossAlignment.center,
                                                  spacing: 6,
                                                  runSpacing: 4,
                                                  children: [
                                                    Text(
                                                      b.billLabel,
                                                      style: const TextStyle(
                                                        fontWeight:
                                                            FontWeight.w900,
                                                        fontSize: 14,
                                                      ),
                                                    ),
                                                    Container(
                                                      padding: const EdgeInsets
                                                          .symmetric(
                                                          horizontal: 6,
                                                          vertical: 2),
                                                      decoration: BoxDecoration(
                                                        color: b.totalUnprintedQty ==
                                                                0
                                                            ? Colors
                                                                .green.shade50
                                                            : b.totalPrintedQty >
                                                                    0
                                                                ? Colors.amber
                                                                    .shade100
                                                                : AppColors
                                                                    .cream100,
                                                        borderRadius:
                                                            BorderRadius
                                                                .circular(6),
                                                      ),
                                                      child: Text(
                                                        b.totalUnprintedQty == 0
                                                            ? '✓ Semua Terkirim Bar'
                                                            : b.totalPrintedQty >
                                                                    0
                                                                ? '+${b.totalUnprintedQty} Baru Belum Dicetak'
                                                                : 'Belum Dicetak (${b.totalUnprintedQty})',
                                                        style: TextStyle(
                                                          fontSize: 10,
                                                          fontWeight:
                                                              FontWeight.w800,
                                                          color: b.totalUnprintedQty ==
                                                                  0
                                                              ? AppColors
                                                                  .emerald
                                                              : b.totalPrintedQty >
                                                                      0
                                                                  ? AppColors
                                                                      .amberBar
                                                                  : AppColors
                                                                      .espresso600,
                                                        ),
                                                      ),
                                                    ),
                                                  ],
                                                ),
                                              ),
                                              Text(
                                                formatRupiah(b.estimatedTotal),
                                                style: const TextStyle(
                                                  fontWeight: FontWeight.w900,
                                                  fontSize: 14,
                                                  color: AppColors.amberBar,
                                                ),
                                              ),
                                            ],
                                          ),
                                          Text(
                                            '${b.rawLines.length} baris item • Disimpan ${formatDateTime(b.savedAt)}',
                                            style: const TextStyle(
                                              fontSize: 11,
                                              color: AppColors.espresso600,
                                            ),
                                          ),
                                          const SizedBox(height: 8),
                                          Wrap(
                                            alignment: WrapAlignment.end,
                                            spacing: 6,
                                            runSpacing: 6,
                                            children: [
                                              OutlinedButton.icon(
                                                onPressed: isPrintingThis
                                                    ? null
                                                    : () async {
                                                        final cashier = pos
                                                                .activeBarShift
                                                                ?.cashierName ??
                                                            pos.profile
                                                                ?.fullName ??
                                                            'Kasir';
                                                        if (b.totalUnprintedQty ==
                                                            0) {
                                                          final res =
                                                              await _showManualReprintDialog(
                                                                  ctx,
                                                                  b,
                                                                  cashier);
                                                          if (res != null &&
                                                              ctx.mounted) {
                                                            setLocal(() {
                                                              dialogStatusOk =
                                                                  res == 'OK';
                                                              dialogStatusMsg =
                                                                  res == 'OK'
                                                                      ? '✓ Reprint Order Bar "${b.billLabel}" berhasil!'
                                                                      : res;
                                                            });
                                                          }
                                                          return;
                                                        }
                                                        final isAdd =
                                                            b.totalPrintedQty >
                                                                0;
                                                        final deltaCount =
                                                            b.totalUnprintedQty;
                                                        setLocal(() {
                                                          printingBillId =
                                                              b.billId;
                                                          dialogStatusMsg = isAdd
                                                              ? 'Mengirim $deltaCount tambahan baru "${b.billLabel}" ke printer...'
                                                              : 'Mengirim Order Bar "${b.billLabel}" ke printer Bluetooth...';
                                                          dialogStatusOk = true;
                                                        });
                                                        final printer =
                                                            ThermalPrinterService();
                                                        final res = await printer
                                                            .printOpenBillProductList(
                                                          b,
                                                          cashier,
                                                          isAdditional: isAdd,
                                                        );
                                                        if (res == 'OK') {
                                                          await pos
                                                              .markOpenBillPrinted(
                                                                  b.billId);
                                                        }
                                                        if (!ctx.mounted) return;
                                                        setLocal(() {
                                                          printingBillId = null;
                                                          dialogStatusOk =
                                                              res == 'OK';
                                                          dialogStatusMsg = res ==
                                                                  'OK'
                                                              ? (isAdd
                                                                  ? '✓ $deltaCount tambahan baru "${b.billLabel}" berhasil dicetak!'
                                                                  : '✓ Order Bar "${b.billLabel}" berhasil dicetak!')
                                                              : res;
                                                        });
                                                      },
                                                icon: isPrintingThis
                                                    ? const SizedBox(
                                                        width: 14,
                                                        height: 14,
                                                        child:
                                                            CircularProgressIndicator(
                                                          strokeWidth: 2,
                                                        ),
                                                      )
                                                    : const Icon(Icons.print,
                                                        size: 14),
                                                label: Text(
                                                  isPrintingThis
                                                      ? 'Mencetak...'
                                                      : b.totalUnprintedQty == 0
                                                          ? 'Reprint / Pilih'
                                                          : b.totalPrintedQty >
                                                                  0
                                                              ? 'Cetak Tambahan (+${b.totalUnprintedQty})'
                                                              : 'Cetak Order (${b.totalUnprintedQty})',
                                                  style: const TextStyle(
                                                      fontSize: 11,
                                                      fontWeight:
                                                          FontWeight.w800),
                                                ),
                                              ),
                                              if (b.totalPrintedQty > 0 &&
                                                  b.totalUnprintedQty > 0)
                                                TextButton(
                                                  onPressed: isPrintingThis
                                                      ? null
                                                      : () async {
                                                          final cashier = pos
                                                                  .activeBarShift
                                                                  ?.cashierName ??
                                                              pos.profile
                                                                  ?.fullName ??
                                                              'Kasir';
                                                          final res =
                                                              await _showManualReprintDialog(
                                                                  ctx,
                                                                  b,
                                                                  cashier);
                                                          if (res != null &&
                                                              ctx.mounted) {
                                                            setLocal(() {
                                                              dialogStatusOk =
                                                                  res == 'OK';
                                                              dialogStatusMsg =
                                                                  res == 'OK'
                                                                      ? '✓ Reprint Order Bar "${b.billLabel}" berhasil!'
                                                                      : res;
                                                            });
                                                          }
                                                        },
                                                  child: const Text(
                                                    'Pilih Manual',
                                                    style: TextStyle(
                                                        fontSize: 11,
                                                        fontWeight:
                                                            FontWeight.w700),
                                                  ),
                                                ),
                                            TextButton(
                                              onPressed: () async {
                                                final totalQty = b.rawLines.fold<int>(
                                                  0,
                                                  (s, l) =>
                                                      s +
                                                      ((l['qty'] as num?)
                                                              ?.toInt() ??
                                                          0),
                                                );
                                                final confirm =
                                                    await showDialog<bool>(
                                                  context: ctx,
                                                  builder: (confirmCtx) =>
                                                      AlertDialog(
                                                    title: Row(
                                                      children: [
                                                        const Icon(
                                                          Icons
                                                              .warning_amber_rounded,
                                                          color:
                                                              AppColors.danger,
                                                        ),
                                                        const SizedBox(
                                                            width: 8),
                                                        const Text(
                                                          'Hapus Open Bill?',
                                                          style: TextStyle(
                                                            fontWeight:
                                                                FontWeight.w800,
                                                            fontSize: 17,
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                    content: Column(
                                                      mainAxisSize:
                                                          MainAxisSize.min,
                                                      crossAxisAlignment:
                                                          CrossAxisAlignment
                                                              .start,
                                                      children: [
                                                        const Text(
                                                          'Tindakan ini tidak dapat dibatalkan. Pastikan pesanan memang dibatalkan atau bill tidak lagi dibutuhkan.',
                                                          style: TextStyle(
                                                            fontSize: 13,
                                                            color: AppColors
                                                                .espresso600,
                                                          ),
                                                        ),
                                                        const SizedBox(
                                                            height: 12),
                                                        Container(
                                                          width:
                                                              double.infinity,
                                                          padding:
                                                              const EdgeInsets
                                                                  .all(12),
                                                          decoration:
                                                              BoxDecoration(
                                                            color: const Color(
                                                                0xFFFFF8EC),
                                                            borderRadius:
                                                                BorderRadius
                                                                    .circular(
                                                                        10),
                                                            border: Border.all(
                                                              color: AppColors
                                                                  .cream300,
                                                            ),
                                                          ),
                                                          child: Column(
                                                            crossAxisAlignment:
                                                                CrossAxisAlignment
                                                                    .start,
                                                            children: [
                                                              Text(
                                                                b.billLabel,
                                                                style:
                                                                    const TextStyle(
                                                                  fontWeight:
                                                                      FontWeight
                                                                          .w800,
                                                                  fontSize: 14,
                                                                ),
                                                              ),
                                                              const SizedBox(
                                                                  height: 4),
                                                              Text(
                                                                '$totalQty item • ${formatRupiah(b.estimatedTotal)}',
                                                                style:
                                                                    const TextStyle(
                                                                  fontWeight:
                                                                      FontWeight
                                                                          .w700,
                                                                  fontSize: 12,
                                                                  color: AppColors
                                                                      .espresso600,
                                                                ),
                                                              ),
                                                            ],
                                                          ),
                                                        ),
                                                      ],
                                                    ),
                                                    actions: [
                                                      TextButton(
                                                        onPressed: () =>
                                                            Navigator.pop(
                                                                confirmCtx,
                                                                false),
                                                        child:
                                                            const Text('Batal'),
                                                      ),
                                                      ElevatedButton(
                                                        onPressed: () =>
                                                            Navigator.pop(
                                                                confirmCtx,
                                                                true),
                                                        style: ElevatedButton
                                                            .styleFrom(
                                                          backgroundColor:
                                                              AppColors.danger,
                                                          foregroundColor:
                                                              Colors.white,
                                                        ),
                                                        child: const Text(
                                                            'Ya, Hapus Bill'),
                                                      ),
                                                    ],
                                                  ),
                                                );
                                                if (confirm == true) {
                                                  await pos.deleteOpenBill(
                                                      b.billId);
                                                  if (ctx.mounted) {
                                                    setLocal(() {
                                                      dialogStatusOk = true;
                                                      dialogStatusMsg =
                                                          'Open Bill "${b.billLabel}" berhasil dihapus.';
                                                    });
                                                  }
                                                }
                                              },
                                              style: TextButton.styleFrom(
                                                foregroundColor:
                                                    AppColors.danger,
                                              ),
                                              child: const Text('Hapus'),
                                            ),
                                            ElevatedButton(
                                              onPressed: () {
                                                pos.resumeOpenBill(b);
                                                _customerCtrl.text =
                                                    b.customerName;
                                                _discountCtrl.text =
                                                    b.discount > 0
                                                        ? b.discount
                                                            .toInt()
                                                            .toString()
                                                        : '';
                                                Navigator.pop(ctx);
                                                _triggerFeedback(
                                                  type: 'add',
                                                  title:
                                                      'Open Bill Dibuka: ${b.billLabel}',
                                                  subtitle:
                                                      'Siap tambah pesanan atau bayar',
                                                );
                                              },
                                              child: const Text(
                                                  'Buka & Lanjutkan'),
                                            ),
                                          ],
                                        ),
                                      ],
                                    ),
                                  );
                                },
                              ),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }

  Future<void> _handleManualSync() async {
    final pos = context.read<PosProvider>();
    final res = await pos.syncOfflineTransactions();
    if (!mounted) return;
    _triggerFeedback(
      type: res.syncedCount > 0 ? 'add' : 'clear',
      title: res.syncedCount > 0
          ? 'Sinkronisasi Selesai (${res.syncedCount})'
          : (pos.isOnline ? 'Status Sinkronisasi' : 'Masih Offline'),
      subtitle: res.message,
    );
  }

  Future<void> _showOfflineQueueDialog() async {
    await showDialog(
      context: context,
      builder: (ctx) => Consumer<PosProvider>(
        builder: (ctx, pos, _) {
          final queue = pos.pendingOfflineTransactions;
          return Dialog(
            backgroundColor: AppColors.cream50,
            shape:
                RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 520, maxHeight: 560),
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Icon(
                          pos.isOnline ? Icons.cloud_upload : Icons.wifi_off,
                          color: pos.isOnline
                              ? AppColors.emerald
                              : AppColors.danger,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Antrean Transaksi Offline (${queue.length})',
                                style: const TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w900,
                                ),
                              ),
                              Text(
                                pos.isOnline
                                    ? 'Status: ONLINE — Siap sinkron otomatis & manual'
                                    : 'Status: OFFLINE — Menunggu koneksi internet kembali',
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w700,
                                  color: pos.isOnline
                                      ? AppColors.emerald
                                      : AppColors.danger,
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          onPressed: () => Navigator.pop(ctx),
                          icon: const Icon(Icons.close),
                        ),
                      ],
                    ),
                    const Divider(),
                    Expanded(
                      child: queue.isEmpty
                          ? const Center(
                              child: Text(
                                'Semua transaksi sudah tersinkron ke server Supabase.',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  color: AppColors.emerald,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            )
                          : ListView.separated(
                              itemCount: queue.length,
                              separatorBuilder: (_, __) =>
                                  const SizedBox(height: 8),
                              itemBuilder: (_, idx) {
                                final item = queue[idx];
                                return Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: Colors.white,
                                    borderRadius: BorderRadius.circular(12),
                                    border:
                                        Border.all(color: AppColors.cream300),
                                  ),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.spaceBetween,
                                        children: [
                                          Text(
                                            item.localInvoiceNumber,
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w900,
                                              fontSize: 13,
                                            ),
                                          ),
                                          Text(
                                            formatRupiah(item.totalAmount),
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w900,
                                              fontSize: 13,
                                              color: AppColors.amberBar,
                                            ),
                                          ),
                                        ],
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        '${item.customerName} • ${item.paymentMethod.toUpperCase()} • ${formatDateTime(item.createdAt)}',
                                        style: const TextStyle(
                                          fontSize: 11,
                                          color: AppColors.espresso600,
                                        ),
                                      ),
                                      Text(
                                        item.receiptItems
                                            .map((i) =>
                                                '${i.qty.toInt()}x ${i.itemName}')
                                            .join(', '),
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(fontSize: 11),
                                      ),
                                      if (item.lastSyncError != null)
                                        Padding(
                                          padding:
                                              const EdgeInsets.only(top: 4),
                                          child: Text(
                                            'Error terakhir: ${item.lastSyncError}',
                                            style: const TextStyle(
                                              fontSize: 10,
                                              color: AppColors.danger,
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                );
                              },
                            ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () async {
                              await pos.checkInternetNow();
                            },
                            icon: const Icon(Icons.network_check, size: 16),
                            label: const Text('Cek Koneksi'),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          flex: 2,
                          child: ElevatedButton.icon(
                            onPressed:
                                (pos.isSyncingOffline || queue.isEmpty)
                                    ? null
                                    : _handleManualSync,
                            style: ElevatedButton.styleFrom(
                              backgroundColor: AppColors.emerald,
                              foregroundColor: Colors.white,
                            ),
                            icon: pos.isSyncingOffline
                                ? const SizedBox(
                                    width: 15,
                                    height: 15,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: Colors.white,
                                    ),
                                  )
                                : const Icon(Icons.sync, size: 16),
                            label: Text(
                              pos.isSyncingOffline
                                  ? 'Menyinkronkan...'
                                  : 'Sinkronkan Manual (${queue.length})',
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pos = context.watch<PosProvider>();
    final width = MediaQuery.of(context).size.width;
    final isTablet = width >= 820;

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 64,
        title: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: pos.activeArea == 'bar'
                    ? AppColors.amberBar
                    : AppColors.terracottaRoastery,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(
                pos.activeArea == 'bar'
                    ? Icons.coffee
                    : Icons.local_fire_department,
                color: Colors.white,
                size: 20,
              ),
            ),
            const SizedBox(width: 10),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'KOPI RAHAYU POS',
                  style: TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 15,
                    letterSpacing: 1,
                  ),
                ),
                Text(
                  '${pos.profile?.fullName ?? 'Kasir'} (${(pos.profile?.role ?? 'kasir').toUpperCase()})',
                  style: const TextStyle(
                    fontSize: 11,
                    color: AppColors.cream300,
                  ),
                ),
              ],
            ),
          ],
        ),
        actions: [
          // Area Switcher: POS BAR & POS ROASTERY (otomatis pindah ke Kasir Aktif)
          Container(
            margin: const EdgeInsets.symmetric(vertical: 10),
            padding: const EdgeInsets.all(3),
            decoration: BoxDecoration(
              color: AppColors.espresso800,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                _areaHeaderBtn(
                  label: 'BAR',
                  active: pos.activeArea == 'bar' && pos.activeTab == 'pos',
                  color: AppColors.amberBar,
                  onTap: () {
                    setState(() => _selectedCategoryId = 'all');
                    pos.setArea('bar', switchToPos: true);
                  },
                ),
                _areaHeaderBtn(
                  label: 'ROASTERY',
                  active:
                      pos.activeArea == 'roastery' && pos.activeTab == 'pos',
                  color: AppColors.terracottaRoastery,
                  onTap: () {
                    setState(() => _selectedCategoryId = 'all');
                    pos.setArea('roastery', switchToPos: true);
                  },
                ),
              ],
            ),
          ),
          const SizedBox(width: 6),
          // Status Koneksi & Tombol Sinkron Offline Manual
          InkWell(
            onTap: _showOfflineQueueDialog,
            borderRadius: BorderRadius.circular(10),
            child: Container(
              margin: const EdgeInsets.symmetric(vertical: 12),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: !pos.isOnline
                    ? Colors.red.shade700
                    : pos.pendingOfflineTransactions.isNotEmpty
                        ? Colors.orange.shade700
                        : AppColors.emerald,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (pos.isSyncingOffline)
                    const SizedBox(
                      width: 13,
                      height: 13,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    )
                  else
                    Icon(
                      !pos.isOnline
                          ? Icons.wifi_off
                          : pos.pendingOfflineTransactions.isNotEmpty
                              ? Icons.sync_problem
                              : Icons.wifi,
                      size: 14,
                      color: Colors.white,
                    ),
                  const SizedBox(width: 5),
                  Text(
                    !pos.isOnline
                        ? 'OFFLINE${pos.pendingOfflineTransactions.isNotEmpty ? ' (${pos.pendingOfflineTransactions.length})' : ''}'
                        : pos.pendingOfflineTransactions.isNotEmpty
                            ? 'SYNC (${pos.pendingOfflineTransactions.length})'
                            : 'ONLINE',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 11,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ],
              ),
            ),
          ),
          IconButton(
            tooltip: 'Pengaturan Printer Bluetooth',
            onPressed: () {
              showDialog(
                context: context,
                builder: (_) => const PrinterSettingsDialog(),
              );
            },
            icon: const Icon(Icons.print_outlined, color: AppColors.cream200),
          ),
          IconButton(
            tooltip: 'Refresh Data Supabase',
            onPressed: () => pos.loadAllData(),
            icon: const Icon(Icons.refresh, color: AppColors.cream200),
          ),
          IconButton(
            tooltip: 'Keluar',
            onPressed: _confirmAndLogout,
            icon: const Icon(Icons.logout, color: Colors.redAccent),
          ),
          const SizedBox(width: 6),
        ],
      ),
      body: SafeArea(
        child: Stack(
        children: [
          Column(
            children: [
              // Banner Peringatan Offline / Antrean Sinkronisasi
              if (!pos.isOnline || pos.pendingOfflineTransactions.isNotEmpty)
                Container(
                  width: double.infinity,
                  color: !pos.isOnline
                      ? Colors.red.shade800
                      : Colors.orange.shade800,
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                  child: Row(
                    children: [
                      Icon(
                        !pos.isOnline ? Icons.wifi_off : Icons.cloud_upload,
                        color: Colors.white,
                        size: 18,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          !pos.isOnline
                              ? 'MODE OFFLINE AKTIF — Kasir tetap bisa transaksi & cetak struk Bluetooth.${pos.pendingOfflineTransactions.isNotEmpty ? ' (${pos.pendingOfflineTransactions.length} transaksi menunggu sinkron)' : ''}'
                              : '${pos.pendingOfflineTransactions.length} transaksi offline siap disinkronkan ke server.',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      TextButton(
                        onPressed: _showOfflineQueueDialog,
                        style: TextButton.styleFrom(
                          foregroundColor: Colors.white,
                          padding: const EdgeInsets.symmetric(horizontal: 8),
                        ),
                        child: const Text(
                          'Lihat Antrean',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w900,
                            decoration: TextDecoration.underline,
                            decorationColor: Colors.white,
                          ),
                        ),
                      ),
                      if (pos.pendingOfflineTransactions.isNotEmpty)
                        ElevatedButton.icon(
                          onPressed:
                              pos.isSyncingOffline ? null : _handleManualSync,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: Colors.white,
                            foregroundColor: !pos.isOnline
                                ? Colors.red.shade900
                                : Colors.orange.shade900,
                            padding: const EdgeInsets.symmetric(
                                horizontal: 10, vertical: 6),
                            minimumSize: Size.zero,
                          ),
                          icon: pos.isSyncingOffline
                              ? const SizedBox(
                                  width: 12,
                                  height: 12,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                )
                              : const Icon(Icons.sync, size: 14),
                          label: Text(
                            pos.isSyncingOffline
                                ? 'Sinkron...'
                                : 'Sinkron Manual',
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              // Sub-tab Strip: Kasir Aktif | Open Bill | Transaksi Hari Ini | Jasa Roasting
              Container(
                color: Colors.white,
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      _subTabBtn(
                        icon: Icons.point_of_sale,
                        label: 'Kasir Aktif',
                        active: pos.activeTab == 'pos',
                        onTap: () => pos.setTab('pos'),
                      ),
                      const SizedBox(width: 8),
                      _subTabBtn(
                        icon: Icons.folder_special,
                        label: 'Open Bill (${pos.areaOpenBills.length})',
                        active: pos.areaOpenBills.isNotEmpty,
                        accentColor: AppColors.amberBar,
                        onTap: _showOpenBillsListDialog,
                      ),
                      const SizedBox(width: 8),
                      _subTabBtn(
                        icon: pos.activeBarShift != null
                            ? Icons.calculate
                            : Icons.verified_user,
                        label: pos.activeBarShift != null
                            ? 'Shift: ${pos.activeBarShift!.cashierName} • Settlement'
                            : 'Check-In Kasir',
                        active: true,
                        accentColor: pos.activeBarShift != null
                            ? AppColors.emerald
                            : AppColors.danger,
                        onTap: () => pos.activeBarShift != null
                            ? _openSettlementDialog(mustSettle: false)
                            : _openCheckInDialog(canDismiss: true),
                      ),
                      const SizedBox(width: 8),
                      _subTabBtn(
                        icon: Icons.receipt_long,
                        label:
                            'Transaksi Hari Ini (${pos.areaTodayTransactions.length})',
                        active: pos.activeTab == 'history',
                        onTap: () => pos.setTab('history'),
                      ),
                      const SizedBox(width: 8),
                      _subTabBtn(
                        icon: Icons.local_fire_department,
                        label: 'Jasa Roasting (Rp 50rb) & Fee Roaster',
                        active: pos.activeTab == 'roasting',
                        accentColor: AppColors.terracottaRoastery,
                        onTap: () => pos.setTab('roasting'),
                      ),
                    ],
                  ),
                ),
              ),
              const Divider(height: 1),
              Expanded(
                child: pos.isLoading && pos.allItems.isEmpty
                    ? const Center(child: CircularProgressIndicator())
                    : pos.activeTab == 'roasting'
                        ? RoastingServiceView(
                            onSuccess: (msg) => _triggerFeedback(
                              type: 'add',
                              title: 'Jasa Roasting Tercatat',
                              subtitle: msg,
                            ),
                          )
                        : pos.activeTab == 'history'
                            ? TodayTransactionsView(
                                onFeedback: (msg, {isWarning = false}) =>
                                    _triggerFeedback(
                                  type: isWarning ? 'remove' : 'add',
                                  title: isWarning
                                      ? 'Transaksi Di-VOID'
                                      : 'Info Transaksi',
                                  subtitle: msg,
                                ),
                              )
                            : _buildPosWorkspace(pos, isTablet),
              ),
            ],
          ),

          // Semi-transparent Cashier Action Notice Pill (Top Center)
          if (_noticeTitle != null)
            Positioned(
              top: 12,
              left: 20,
              right: 20,
              child: IgnorePointer(
                child: Center(
                  child: Container(
                    constraints: const BoxConstraints(maxWidth: 420),
                    padding: const EdgeInsets.symmetric(
                        horizontal: 16, vertical: 12),
                    decoration: BoxDecoration(
                      color: (_flashedType == 'add'
                              ? const Color(0xFF064E3B)
                              : const Color(0xFF7F1D1D))
                          .withValues(alpha: 0.92),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(
                        color: _flashedType == 'add'
                            ? Colors.greenAccent
                            : Colors.redAccent,
                        width: 1.5,
                      ),
                      boxShadow: const [
                        BoxShadow(color: Colors.black38, blurRadius: 14),
                      ],
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          _flashedType == 'add'
                              ? Icons.check_circle
                              : Icons.delete_outline,
                          color: Colors.white,
                        ),
                        const SizedBox(width: 10),
                        Flexible(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                _noticeTitle!,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.w900,
                                  fontSize: 13,
                                ),
                              ),
                              if (_noticeSubtitle != null)
                                Text(
                                  _noticeSubtitle!,
                                  style: const TextStyle(
                                    color: Colors.white70,
                                    fontSize: 11,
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
            ),
        ],
      ),
      ),
    );
  }

  Widget _buildPosWorkspace(PosProvider pos, bool isTablet) {
    final catalogPane = _buildCatalogPane(pos, isTablet);
    final cartPane = _buildCartPane(pos);

    if (isTablet) {
      return Padding(
        padding: const EdgeInsets.all(14),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(flex: 7, child: catalogPane),
            const SizedBox(width: 14),
            Expanded(flex: 4, child: cartPane),
          ],
        ),
      );
    }

    // Compact Phone Layout: Switcher Catalog vs Cart
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
          child: Row(
            children: [
              Expanded(
                child: ElevatedButton(
                  onPressed: () => setState(() => _mobilePane = 'catalog'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: _mobilePane == 'catalog'
                        ? AppColors.espresso900
                        : AppColors.cream200,
                    foregroundColor: _mobilePane == 'catalog'
                        ? Colors.white
                        : AppColors.espresso900,
                  ),
                  child: const Text('Katalog'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: ElevatedButton(
                  onPressed: () => setState(() => _mobilePane = 'cart'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: _cartFlashType == 'add'
                        ? AppColors.emerald
                        : _cartFlashType == 'remove'
                            ? AppColors.danger
                            : _mobilePane == 'cart'
                                ? AppColors.espresso900
                                : AppColors.cream200,
                    foregroundColor: (_cartFlashType != null ||
                            _mobilePane == 'cart')
                        ? Colors.white
                        : AppColors.espresso900,
                  ),
                  child: Text(
                    'Keranjang (${pos.totalItemsCount}) • ${formatRupiah(pos.totalAmount)}',
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: _mobilePane == 'catalog' ? catalogPane : cartPane,
          ),
        ),
      ],
    );
  }

  Widget _buildCatalogPane(PosProvider pos, bool isTablet) {
    final q = _searchCtrl.text.trim().toLowerCase();
    final filtered = pos.sellableItems.where((item) {
      if (_selectedCategoryId != 'all' &&
          item.categoryId != _selectedCategoryId) {
        return false;
      }
      if (q.isNotEmpty) {
        return item.name.toLowerCase().contains(q) ||
            item.sku.toLowerCase().contains(q) ||
            (item.barcode ?? '').toLowerCase().contains(q);
      }
      return true;
    }).toList();

    return Column(
      children: [
        // Search & Category Filter
        Card(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              children: [
                TextField(
                  controller: _searchCtrl,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    hintText: pos.activeArea == 'bar'
                        ? 'Cari menu Bar (Kopi Susu, V60, Pisang Goreng...)'
                        : 'Cari Roasted Bean / Bubuk Roastery...',
                    prefixIcon: const Icon(Icons.search),
                    suffixIcon: _searchCtrl.text.isNotEmpty
                        ? IconButton(
                            onPressed: () {
                              _searchCtrl.clear();
                              setState(() {});
                            },
                            icon: const Icon(Icons.close),
                          )
                        : null,
                  ),
                ),
                const SizedBox(height: 10),
                SizedBox(
                  height: 36,
                  child: ListView(
                    scrollDirection: Axis.horizontal,
                    children: [
                      _catChip('all', 'Semua', pos.activeArea),
                      ...pos.areaCategories.map(
                        (c) => _catChip(c.id, c.name, pos.activeArea),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 10),
        // Product Grid
        Expanded(
          child: GridView.builder(
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: isTablet ? 3 : 2,
              crossAxisSpacing: 10,
              mainAxisSpacing: 10,
              childAspectRatio: isTablet ? 1.18 : 0.92,
            ),
            itemCount: filtered.length,
            itemBuilder: (_, idx) {
              final item = filtered[idx];
              final avail = pos.checkAvailability(item);
              final isAvail = avail == 'OK';
              final qtyInCart = pos.qtyInCartForItem(item.id);
              final isFlashed = _flashedItemId == item.id;
              final matchingLines =
                  pos.currentCart.where((l) => l.item.id == item.id).toList();
              final primaryLine =
                  matchingLines.length == 1 ? matchingLines.first : null;

              return AnimatedContainer(
                duration: const Duration(milliseconds: 220),
                decoration: BoxDecoration(
                  color: isFlashed
                      ? (_flashedType == 'add'
                          ? Colors.green.shade50
                          : Colors.red.shade50)
                      : qtyInCart > 0
                          ? const Color(0xFFFFFBF2)
                          : Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    width: isFlashed ? 2.2 : 1.2,
                    color: isFlashed
                        ? (_flashedType == 'add'
                            ? AppColors.emerald
                            : AppColors.danger)
                        : qtyInCart > 0
                            ? AppColors.amberBar
                            : AppColors.cream300,
                  ),
                ),
                child: InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: isAvail ? () => _handleSelectItem(item) : null,
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Text(
                                item.categoryName ?? item.sku,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.espresso600,
                                ),
                              ),
                            ),
                            if (qtyInCart > 0)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 7, vertical: 2),
                                decoration: BoxDecoration(
                                  color: isFlashed && _flashedType == 'add'
                                      ? AppColors.emerald
                                      : AppColors.amberBar,
                                  borderRadius: BorderRadius.circular(99),
                                ),
                                child: Text(
                                  '$qtyInCart di keranjang',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 9,
                                    fontWeight: FontWeight.w900,
                                  ),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Expanded(
                          child: Text(
                            item.name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontWeight: FontWeight.w900,
                              fontSize: 13.5,
                              color: AppColors.espresso950,
                            ),
                          ),
                        ),
                        if (!isAvail)
                          Text(
                            avail,
                            style: const TextStyle(
                              color: AppColors.danger,
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Text(
                                item.units.isNotEmpty
                                    ? 'Mulai ${formatRupiah(item.units.map((u) => u.sellPrice).reduce((a, b) => a < b ? a : b))}'
                                    : formatRupiah(item.sellPrice),
                                style: const TextStyle(
                                  fontWeight: FontWeight.w900,
                                  fontSize: 13,
                                  color: AppColors.espresso900,
                                ),
                              ),
                            ),
                            if (primaryLine != null &&
                                item.area == 'bar' &&
                                item.units.isEmpty)
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  _miniStepBtn(
                                    icon: primaryLine.qty <= 1
                                        ? Icons.delete_outline
                                        : Icons.remove,
                                    bg: Colors.red.shade100,
                                    fg: AppColors.danger,
                                    onTap: () {
                                      final next = primaryLine.qty - 1;
                                      pos.updateLineQty(
                                          primaryLine.lineId, next);
                                      _triggerFeedback(
                                        type: 'remove',
                                        itemId: item.id,
                                        title: next <= 0
                                            ? 'Dihapus: ${item.name}'
                                            : '-1 ${item.name} (Sisa ${next}x)',
                                        subtitle: 'Keranjang diperbarui',
                                      );
                                    },
                                  ),
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 6),
                                    child: Text(
                                      '${primaryLine.qty}',
                                      style: const TextStyle(
                                          fontWeight: FontWeight.w900,
                                          fontSize: 13),
                                    ),
                                  ),
                                  _miniStepBtn(
                                    icon: Icons.add,
                                    bg: AppColors.emerald,
                                    fg: Colors.white,
                                    onTap: () {
                                      final next = primaryLine.qty + 1;
                                      pos.updateLineQty(
                                          primaryLine.lineId, next);
                                      _triggerFeedback(
                                        type: 'add',
                                        itemId: item.id,
                                        title:
                                            '+1 ${item.name} (Total ${next}x)',
                                        subtitle: 'Ditambahkan ke keranjang',
                                      );
                                    },
                                  ),
                                ],
                              )
                            else
                              Container(
                                width: 32,
                                height: 32,
                                decoration: BoxDecoration(
                                  color: isAvail
                                      ? (pos.activeArea == 'bar'
                                          ? AppColors.amberBar
                                          : AppColors.terracottaRoastery)
                                      : Colors.grey,
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: const Icon(Icons.add,
                                    color: Colors.white, size: 18),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }

  Widget _buildCartPane(PosProvider pos) {
    final isAddFlash = _cartFlashType == 'add';
    final isRemoveFlash = _cartFlashType == 'remove';

    return AnimatedContainer(
      duration: const Duration(milliseconds: 220),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          width: _cartFlashType != null ? 2.2 : 1.2,
          color: isAddFlash
              ? AppColors.emerald
              : isRemoveFlash
                  ? AppColors.danger
                  : AppColors.cream300,
        ),
      ),
      child: Column(
        children: [
          // Cart Header
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(
              color: isAddFlash
                  ? AppColors.emerald
                  : isRemoveFlash
                      ? AppColors.danger
                      : pos.activeArea == 'bar'
                          ? AppColors.espresso900
                          : AppColors.terracottaRoastery,
              borderRadius:
                  const BorderRadius.vertical(top: Radius.circular(16)),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    const Icon(Icons.shopping_cart,
                        color: Colors.white, size: 18),
                    const SizedBox(width: 8),
                    Text(
                      'KERANJANG BELANJA (${pos.totalItemsCount})',
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w900,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
                if (pos.currentCart.isNotEmpty)
                  TextButton(
                    onPressed: () {
                      pos.clearCurrentCart();
                      _triggerFeedback(
                        type: 'remove',
                        title: 'Keranjang Dikosongkan',
                        subtitle: 'Seluruh item dihapus',
                      );
                    },
                    style: TextButton.styleFrom(foregroundColor: Colors.white),
                    child: const Text('Kosongkan',
                        style: TextStyle(fontSize: 11)),
                  ),
              ],
            ),
          ),

          // Order Type & Customer Name
          Padding(
            padding: const EdgeInsets.all(10),
            child: Column(
              children: [
                Row(
                  children: [
                    _orderTypeBtn(pos, 'dine_in', 'Dine-In'),
                    const SizedBox(width: 4),
                    _orderTypeBtn(pos, 'takeaway', 'Takeaway'),
                    const SizedBox(width: 4),
                    _orderTypeBtn(pos, 'roastery_retail', 'Eceran'),
                    const SizedBox(width: 4),
                    _orderTypeBtn(pos, 'roastery_wholesale', 'Grosir'),
                  ],
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: _customerCtrl,
                  onChanged: pos.setCustomerName,
                  decoration: const InputDecoration(
                    hintText: 'Nama Pelanggan / No. Meja...',
                    isDense: true,
                  ),
                ),
              ],
            ),
          ),
          const Divider(height: 1),

          // Cart Lines
          Expanded(
            child: pos.currentCart.isEmpty
                ? const Center(
                    child: Text(
                      'Keranjang masih kosong.\nKetuk produk di katalog untuk menambah.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 12,
                        color: AppColors.espresso600,
                      ),
                    ),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.all(10),
                    itemCount: pos.currentCart.length,
                    separatorBuilder: (_, __) => const Divider(height: 12),
                    itemBuilder: (_, idx) {
                      final line = pos.currentCart[idx];
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Wrap(
                                      crossAxisAlignment:
                                          WrapCrossAlignment.center,
                                      spacing: 6,
                                      children: [
                                        Text(
                                          line.item.name,
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w800,
                                            fontSize: 13,
                                          ),
                                        ),
                                        Container(
                                          padding: const EdgeInsets.symmetric(
                                              horizontal: 5, vertical: 1),
                                          decoration: BoxDecoration(
                                            color: line.item.area == 'bar'
                                                ? AppColors.amberBar
                                                    .withValues(alpha: 0.16)
                                                : AppColors.terracottaRoastery
                                                    .withValues(alpha: 0.16),
                                            borderRadius:
                                                BorderRadius.circular(4),
                                          ),
                                          child: Text(
                                            line.item.area == 'bar'
                                                ? 'BAR'
                                                : 'ROASTERY',
                                            style: TextStyle(
                                              fontSize: 9,
                                              fontWeight: FontWeight.w900,
                                              color: line.item.area == 'bar'
                                                  ? AppColors.amberBar
                                                  : AppColors
                                                      .terracottaRoastery,
                                            ),
                                          ),
                                        ),
                                        if (line.printedQty > 0)
                                          Container(
                                            padding: const EdgeInsets.symmetric(
                                                horizontal: 5, vertical: 1),
                                            decoration: BoxDecoration(
                                              color: line.unprintedQty == 0
                                                  ? Colors.green.shade50
                                                  : Colors.amber.shade100,
                                              borderRadius:
                                                  BorderRadius.circular(4),
                                            ),
                                            child: Text(
                                              line.unprintedQty == 0
                                                  ? '✓ Terkirim Bar'
                                                  : 'Terkirim ${line.printedQty}/${line.qty}',
                                              style: TextStyle(
                                                fontSize: 9,
                                                fontWeight: FontWeight.w800,
                                                color: line.unprintedQty == 0
                                                    ? AppColors.emerald
                                                    : AppColors.amberBar,
                                              ),
                                            ),
                                          ),
                                      ],
                                    ),
                                    Text(
                                      '${line.unitName} • @${formatRupiah(line.unitPrice)}',
                                      style: const TextStyle(
                                        fontSize: 11,
                                        color: AppColors.espresso600,
                                      ),
                                    ),
                                    if (line.addons.isNotEmpty)
                                      Padding(
                                        padding: const EdgeInsets.only(top: 2),
                                        child: Text(
                                          '+ ${line.addons.map((a) => '${a.name} (${(a.price / 1000).toInt()}k)').join(', ')}',
                                          style: const TextStyle(
                                            fontSize: 10,
                                            fontWeight: FontWeight.w800,
                                            color: AppColors.amberBar,
                                          ),
                                        ),
                                      ),
                                  ],
                                ),
                              ),
                              Column(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text(
                                    formatRupiah(line.subtotal),
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w900,
                                      fontSize: 13,
                                    ),
                                  ),
                                  InkWell(
                                    onTap: () {
                                      pos.removeLine(line.lineId);
                                      _triggerFeedback(
                                        type: 'remove',
                                        itemId: line.item.id,
                                        title: 'Dihapus: ${line.item.name}',
                                        subtitle: 'Dikeluarkan dari keranjang',
                                      );
                                    },
                                    child: const Text(
                                      'Hapus',
                                      style: TextStyle(
                                        color: AppColors.danger,
                                        fontSize: 11,
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Row(
                                children: [
                                  _miniStepBtn(
                                    icon: Icons.remove,
                                    bg: AppColors.cream200,
                                    fg: AppColors.espresso900,
                                    onTap: () {
                                      final next = line.qty - 1;
                                      pos.updateLineQty(line.lineId, next);
                                      _triggerFeedback(
                                        type: 'remove',
                                        itemId: line.item.id,
                                        title: next <= 0
                                            ? 'Dihapus: ${line.item.name}'
                                            : '-1 ${line.item.name}',
                                        subtitle: 'Keranjang diperbarui',
                                      );
                                    },
                                  ),
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 10),
                                    child: Text(
                                      '${line.qty}',
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w900,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ),
                                  _miniStepBtn(
                                    icon: Icons.add,
                                    bg: AppColors.cream200,
                                    fg: AppColors.espresso900,
                                    onTap: () {
                                      final next = line.qty + 1;
                                      pos.updateLineQty(line.lineId, next);
                                      _triggerFeedback(
                                        type: 'add',
                                        itemId: line.item.id,
                                        title: '+1 ${line.item.name}',
                                        subtitle: 'Total ${next}x di keranjang',
                                      );
                                    },
                                  ),
                                ],
                              ),
                              InkWell(
                                onTap: () => _editLineNote(line),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 8, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: AppColors.cream100,
                                    borderRadius: BorderRadius.circular(8),
                                    border:
                                        Border.all(color: AppColors.cream300),
                                  ),
                                  child: Text(
                                    line.combinedNotesForReceipt.isEmpty
                                        ? (line.item.area == 'bar'
                                            ? '+ Add-On / Catatan'
                                            : '+ Catatan')
                                        : line.combinedNotesForReceipt,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      );
                    },
                  ),
          ),

          // Summary & Checkout Button
          Container(
            padding: const EdgeInsets.all(12),
            decoration: const BoxDecoration(
              color: AppColors.cream50,
              borderRadius: BorderRadius.vertical(bottom: Radius.circular(16)),
              border: Border(top: BorderSide(color: AppColors.cream300)),
            ),
            child: Column(
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text('Diskon (Rp)', style: TextStyle(fontSize: 12)),
                    SizedBox(
                      width: 110,
                      child: TextField(
                        controller: _discountCtrl,
                        keyboardType: TextInputType.number,
                        textAlign: TextAlign.right,
                        onChanged: (v) =>
                            pos.setDiscount(double.tryParse(v) ?? 0),
                        decoration: const InputDecoration(
                          hintText: '0',
                          isDense: true,
                          contentPadding: EdgeInsets.symmetric(
                              horizontal: 8, vertical: 6),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'TOTAL TAGIHAN',
                      style: TextStyle(
                        fontWeight: FontWeight.w900,
                        fontSize: 14,
                      ),
                    ),
                    Text(
                      formatRupiah(pos.totalAmount),
                      style: const TextStyle(
                        fontWeight: FontWeight.w900,
                        fontSize: 18,
                        color: AppColors.espresso950,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      flex: 4,
                      child: SizedBox(
                        height: 48,
                        child: OutlinedButton.icon(
                          onPressed: pos.currentCart.isEmpty
                              ? null
                              : _showSaveOpenBillDialog,
                          style: OutlinedButton.styleFrom(
                            foregroundColor: AppColors.espresso900,
                            side: const BorderSide(
                              color: AppColors.espresso900,
                              width: 1.5,
                            ),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          icon: const Icon(Icons.bookmark_add, size: 17),
                          label: const Text(
                            'SIMPAN',
                            style: TextStyle(
                              fontWeight: FontWeight.w900,
                              fontSize: 12,
                            ),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      flex: 6,
                      child: SizedBox(
                        height: 48,
                        child: ElevatedButton.icon(
                          onPressed:
                              pos.currentCart.isEmpty ? null : _openPayment,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: pos.activeArea == 'bar'
                                ? AppColors.amberBar
                                : AppColors.terracottaRoastery,
                          ),
                          icon: const Icon(Icons.payments_outlined, size: 18),
                          label: const Text(
                            'BAYAR',
                            style: TextStyle(
                              fontWeight: FontWeight.w900,
                              fontSize: 13,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _areaHeaderBtn({
    required String label,
    required bool active,
    required Color color,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(9),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        decoration: BoxDecoration(
          color: active ? color : Colors.transparent,
          borderRadius: BorderRadius.circular(9),
        ),
        child: Text(
          label,
          style: TextStyle(
            color: active ? Colors.white : AppColors.cream300,
            fontWeight: FontWeight.w900,
            fontSize: 11,
          ),
        ),
      ),
    );
  }

  Widget _subTabBtn({
    required IconData icon,
    required String label,
    required bool active,
    Color accentColor = AppColors.espresso900,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: active ? accentColor : AppColors.cream100,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(
            color: active ? accentColor : AppColors.cream300,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon,
                size: 16, color: active ? Colors.white : AppColors.espresso800),
            const SizedBox(width: 6),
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
    );
  }

  Widget _catChip(String id, String label, String area) {
    final active = _selectedCategoryId == id;
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: ChoiceChip(
        selected: active,
        selectedColor:
            area == 'bar' ? AppColors.amberBar : AppColors.terracottaRoastery,
        label: Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w800,
            color: active ? Colors.white : AppColors.espresso800,
          ),
        ),
        onSelected: (_) => setState(() => _selectedCategoryId = id),
      ),
    );
  }

  Widget _orderTypeBtn(PosProvider pos, String value, String label) {
    final active = pos.currentOrderType == value;
    final activeColor = pos.activeArea == 'bar'
        ? AppColors.amberBar
        : AppColors.terracottaRoastery;
    return Expanded(
      child: InkWell(
        onTap: () => pos.setOrderType(value),
        borderRadius: BorderRadius.circular(10),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 8),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: active ? activeColor : Colors.white,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(
              color: active ? activeColor : AppColors.cream300,
            ),
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w800,
              color: active ? Colors.white : AppColors.espresso800,
            ),
          ),
        ),
      ),
    );
  }

  Widget _miniStepBtn({
    required IconData icon,
    required Color bg,
    required Color fg,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Container(
        width: 28,
        height: 28,
        decoration: BoxDecoration(
          color: bg,
          borderRadius: BorderRadius.circular(8),
        ),
        child: Icon(icon, size: 15, color: fg),
      ),
    );
  }
}
