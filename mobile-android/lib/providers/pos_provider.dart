import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/pos_models.dart';
import '../services/supabase_pos_service.dart';

class PosProvider extends ChangeNotifier {
  static const _openBillsPrefKey = 'kopi_rahayu_open_bills_v1';
  final SupabasePosService _service = SupabasePosService();

  StaffProfile? profile;
  bool isLoading = false;
  String? errorMessage;

  // Active Area ('bar' | 'roastery') & Active Main Tab ('pos' | 'history' | 'roasting')
  String activeArea = 'bar';
  String activeTab = 'pos';

  List<PosItemModel> allItems = [];
  List<CategoryModel> allCategories = [];
  List<TransactionModel> todayTransactions = [];
  List<RoastingBatchModel> roastingBatches = [];
  List<SavedOpenBillModel> openBills = [];
  CashierShiftModel? activeBarShift;

  // Unified Cart (BAR + ROASTERY dalam 1 Bill)
  String? activeOpenBillId;
  List<CartLine> cart = [];
  String customerName = '';
  String orderType = 'dine_in';
  double discount = 0;
  String orderNotes = '';

  List<CartLine> get currentCart => cart;
  String get currentCustomerName => customerName;
  String get currentOrderType => orderType;
  double get currentDiscount => discount;
  String get currentOrderNotes => orderNotes;

  /// Jika seluruh item di keranjang berasal dari Roastery, transaksi dicatat sebagai 'roastery'.
  /// Jika ada item Bar atau campuran Bar + Roastery, transaksi dicatat sebagai 'bar' (masuk Settlement Kasir Bar).
  String get checkoutArea =>
      cart.isNotEmpty && cart.every((l) => l.item.area == 'roastery')
          ? 'roastery'
          : 'bar';

  double get subtotal =>
      currentCart.fold<double>(0, (sum, line) => sum + line.subtotal);

  double get totalAmount =>
      (subtotal - currentDiscount).clamp(0, double.infinity).toDouble();

  int get totalItemsCount =>
      currentCart.fold<int>(0, (sum, line) => sum + line.qty);

  List<PosItemModel> get sellableItems => allItems
      .where(
        (i) =>
            i.area == activeArea &&
            i.isActive &&
            (i.itemType == 'menu_product' || i.itemType == 'both'),
      )
      .toList();

  List<PosItemModel> get roasteryPackagings => allItems
      .where(
        (i) =>
            i.area == 'roastery' &&
            i.isActive &&
            i.itemType == 'raw_material' &&
            i.baseUnit == 'pcs',
      )
      .toList();

  List<CategoryModel> get areaCategories =>
      allCategories.where((c) => c.area == activeArea).toList();

  List<TransactionModel> get areaTodayTransactions =>
      todayTransactions.where((t) => t.area == activeArea).toList();

  // Semua Open Bill tampil terpadu tanpa dibatasi tab area
  List<SavedOpenBillModel> get areaOpenBills => openBills;

  Future<void> _loadOpenBillsFromPrefs() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_openBillsPrefKey);
      if (raw != null && raw.isNotEmpty) {
        final decoded = jsonDecode(raw) as List;
        openBills = decoded
            .map((e) =>
                SavedOpenBillModel.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList();
      }
    } catch (_) {}
  }

  Future<void> _persistOpenBills() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final encoded = jsonEncode(openBills.map((b) => b.toJson()).toList());
      await prefs.setString(_openBillsPrefKey, encoded);
    } catch (_) {}
  }

  void setArea(String area, {bool switchToPos = true}) {
    activeArea = area;
    if (switchToPos) {
      activeTab = 'pos';
    }
    notifyListeners();
  }

  void setTab(String tab) {
    activeTab = tab;
    if (tab == 'roasting') {
      activeArea = 'roastery';
    }
    notifyListeners();
  }

  Future<void> loadAllData() async {
    isLoading = true;
    errorMessage = null;
    notifyListeners();
    try {
      profile = await _service.fetchCurrentProfile();
      final results = await Future.wait([
        _service.fetchItems(),
        _service.fetchCategories(),
        _service.fetchTodayTransactions(),
        _service.fetchRoastingBatches(),
      ]);
      allItems = results[0] as List<PosItemModel>;
      allCategories = results[1] as List<CategoryModel>;
      todayTransactions = results[2] as List<TransactionModel>;
      roastingBatches = results[3] as List<RoastingBatchModel>;
      activeBarShift = await _service.fetchActiveOpenShift('bar');
      await _loadOpenBillsFromPrefs();
    } catch (e) {
      errorMessage = e.toString();
    } finally {
      isLoading = false;
      notifyListeners();
    }
  }

  String checkAvailability(PosItemModel item) {
    if (item.recipes.isNotEmpty) {
      for (final r in item.recipes) {
        final ing = allItems.where((i) => i.id == r.ingredientItemId).firstOrNull;
        if (ing != null && ing.trackStock && ing.stockQty < r.qtyNeeded) {
          return 'Habis (${ing.name})';
        }
      }
      return 'OK';
    }
    if (item.trackStock && item.stockQty <= 0) {
      return 'Stok Habis';
    }
    return 'OK';
  }

  int qtyInCartForItem(String itemId) {
    return currentCart
        .where((l) => l.item.id == itemId)
        .fold<int>(0, (sum, l) => sum + l.qty);
  }

  void addToCart({
    required PosItemModel item,
    required String unitName,
    required double conversionFactor,
    required double baseUnitPrice,
    int qty = 1,
    String itemNotes = '',
    String? packagingItemId,
    String? packagingName,
  }) {
    final existingIdx = cart.indexWhere(
      (l) =>
          l.item.id == item.id &&
          l.unitName == unitName &&
          l.itemNotes == itemNotes &&
          l.packagingItemId == packagingItemId,
    );

    if (existingIdx >= 0) {
      cart[existingIdx].qty += qty;
      cart[existingIdx].recalculateTierPrice();
    } else {
      final line = CartLine(
        lineId:
            '${item.id}_${unitName}_${DateTime.now().millisecondsSinceEpoch}',
        item: item,
        unitName: unitName,
        conversionFactor: conversionFactor,
        baseUnitPrice: baseUnitPrice,
        unitPrice: baseUnitPrice,
        qty: qty,
        itemNotes: itemNotes,
        packagingItemId: packagingItemId,
        packagingName: packagingName,
      );
      line.recalculateTierPrice();
      cart.add(line);
    }
    notifyListeners();
  }

  void updateLineQty(String lineId, int newQty) {
    if (newQty <= 0) {
      cart.removeWhere((l) => l.lineId == lineId);
    } else {
      final idx = cart.indexWhere((l) => l.lineId == lineId);
      if (idx >= 0) {
        cart[idx].qty = newQty;
        if (cart[idx].printedQty > newQty) {
          cart[idx].printedQty = newQty;
        }
        cart[idx].recalculateTierPrice();
      }
    }
    notifyListeners();
  }

  void updateLineNotes(String lineId, String notes) {
    final idx = cart.indexWhere((l) => l.lineId == lineId);
    if (idx >= 0) {
      cart[idx].itemNotes = notes;
      notifyListeners();
    }
  }

  void updateLineAddons(String lineId, List<AddOnOption> addons) {
    final idx = cart.indexWhere((l) => l.lineId == lineId);
    if (idx >= 0) {
      cart[idx].addons = List.from(addons);
      cart[idx].recalculateTierPrice();
      notifyListeners();
    }
  }

  Future<SavedOpenBillModel?> saveCurrentAsOpenBill(String label) async {
    if (currentCart.isEmpty) return null;
    final cleanLabel = label.trim().isNotEmpty
        ? label.trim()
        : (currentCustomerName.trim().isNotEmpty
            ? currentCustomerName.trim()
            : 'Open Bill #${openBills.length + 1}');
    final billId = activeOpenBillId ??
        'BILL-${DateTime.now().millisecondsSinceEpoch.toString().substring(7)}';

    final rawLines = currentCart
        .map((l) => {
              'item_id': l.item.id,
              'item_name': l.item.name,
              'unit_name': l.unitName,
              'conversion_factor': l.conversionFactor,
              'base_unit_price': l.baseUnitPrice,
              'unit_price': l.unitPrice,
              'qty': l.qty,
              'printed_qty': l.printedQty,
              'item_notes': l.itemNotes,
              'addons': l.addons.map((a) => a.toJson()).toList(),
              'packaging_item_id': l.packagingItemId,
              'packaging_name': l.packagingName,
            })
        .toList();

    final bill = SavedOpenBillModel(
      billId: billId,
      area: checkoutArea,
      billLabel: cleanLabel,
      customerName: cleanLabel,
      orderType: currentOrderType,
      discount: currentDiscount,
      notes: currentOrderNotes,
      savedAt: DateTime.now().toIso8601String(),
      rawLines: rawLines,
    );

    final existingIdx = openBills.indexWhere((b) => b.billId == billId);
    if (existingIdx >= 0) {
      openBills[existingIdx] = bill;
    } else {
      openBills.insert(0, bill);
    }

    activeOpenBillId = null;
    cart = [];
    customerName = '';
    discount = 0;
    orderNotes = '';
    await _persistOpenBills();
    notifyListeners();
    return bill;
  }

  void resumeOpenBill(SavedOpenBillModel bill) {
    final restoredLines = <CartLine>[];
    for (final raw in bill.rawLines) {
      final itemId = raw['item_id'].toString();
      final item = allItems.where((i) => i.id == itemId).firstOrNull;
      if (item == null) continue;
      final addonsList = ((raw['addons'] as List?) ?? [])
          .map((e) => AddOnOption.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();
      final line = CartLine(
        lineId:
            '${item.id}_${raw['unit_name']}_${DateTime.now().microsecondsSinceEpoch}',
        item: item,
        unitName: (raw['unit_name'] ?? item.baseUnit).toString(),
        conversionFactor: (raw['conversion_factor'] as num?)?.toDouble() ?? 1,
        baseUnitPrice:
            (raw['base_unit_price'] as num?)?.toDouble() ?? item.sellPrice,
        unitPrice: (raw['unit_price'] as num?)?.toDouble() ?? item.sellPrice,
        qty: (raw['qty'] as num?)?.toInt() ?? 1,
        printedQty: (raw['printed_qty'] as num?)?.toInt() ?? 0,
        itemNotes: (raw['item_notes'] ?? '').toString(),
        addons: addonsList,
        packagingItemId: raw['packaging_item_id']?.toString(),
        packagingName: raw['packaging_name']?.toString(),
      );
      line.recalculateTierPrice();
      restoredLines.add(line);
    }

    activeTab = 'pos';
    activeOpenBillId = bill.billId;
    cart = restoredLines;
    customerName = bill.customerName;
    orderType = bill.orderType;
    discount = bill.discount;
    orderNotes = bill.notes;
    notifyListeners();
  }

  Future<void> deleteOpenBill(String billId) async {
    openBills.removeWhere((b) => b.billId == billId);
    if (activeOpenBillId == billId) activeOpenBillId = null;
    await _persistOpenBills();
    notifyListeners();
  }

  Future<void> markOpenBillPrinted(String billId, {Set<int>? lineIndices}) async {
    final idx = openBills.indexWhere((b) => b.billId == billId);
    if (idx < 0) return;
    final bill = openBills[idx];
    final nextLines = <Map<String, dynamic>>[];
    for (int i = 0; i < bill.rawLines.length; i++) {
      final raw = Map<String, dynamic>.from(bill.rawLines[i]);
      if (lineIndices == null || lineIndices.contains(i)) {
        raw['printed_qty'] = (raw['qty'] as num?)?.toInt() ?? 1;
      }
      nextLines.add(raw);
    }
    openBills[idx] = SavedOpenBillModel(
      billId: bill.billId,
      area: bill.area,
      billLabel: bill.billLabel,
      customerName: bill.customerName,
      orderType: bill.orderType,
      discount: bill.discount,
      notes: bill.notes,
      savedAt: bill.savedAt,
      rawLines: nextLines,
    );
    if (activeOpenBillId == billId) {
      for (int i = 0; i < cart.length; i++) {
        if (lineIndices == null || lineIndices.contains(i)) {
          cart[i].printedQty = cart[i].qty;
        }
      }
    }
    await _persistOpenBills();
    notifyListeners();
  }

  void removeLine(String lineId) {
    cart.removeWhere((l) => l.lineId == lineId);
    notifyListeners();
  }

  void clearCurrentCart() {
    if (activeOpenBillId != null) {
      openBills.removeWhere((b) => b.billId == activeOpenBillId);
      activeOpenBillId = null;
      _persistOpenBills();
    }
    cart = [];
    customerName = '';
    discount = 0;
    orderNotes = '';
    notifyListeners();
  }

  void setCustomerName(String name) {
    customerName = name;
    notifyListeners();
  }

  void setOrderType(String type) {
    orderType = type;
    notifyListeners();
  }

  void setDiscount(double disc) {
    discount = disc < 0 ? 0 : disc;
    notifyListeners();
  }

  void setOrderNotes(String note) {
    orderNotes = note;
    notifyListeners();
  }

  Future<TransactionModel> submitCheckout({
    required String paymentMethod,
    required double amountPaid,
  }) async {
    final prof = profile ?? await _service.fetchCurrentProfile();
    if (prof == null) throw Exception('Sesi login tidak ditemukan.');

    // Auto-Delta: jika ada item yang sudah pernah dicetak via Open Bill,
    // hitung selisih item yang belum dicetak ke Bar sebelum keranjang dikosongkan.
    final hasAnyPreviouslyPrinted =
        currentCart.any((l) => l.printedQty > 0);
    List<TransactionItemModel>? unprintedBarItems;
    if (hasAnyPreviouslyPrinted) {
      unprintedBarItems = [];
      for (final l in currentCart) {
        final delta = l.unprintedQty;
        if (delta > 0) {
          unprintedBarItems.add(
            TransactionItemModel(
              id: l.lineId,
              itemId: l.item.id,
              itemName: l.item.name,
              unitName: l.unitName,
              qty: delta.toDouble(),
              unitPrice: l.unitPrice,
              subtotal: delta * l.unitPrice,
              itemNotes: l.combinedNotesForReceipt,
            ),
          );
        }
      }
    }

    final trx = await _service.processCheckout(
      profile: prof,
      area: checkoutArea,
      customerName: currentCustomerName,
      orderType: currentOrderType,
      discount: currentDiscount,
      paymentMethod: paymentMethod,
      amountPaid: amountPaid,
      notes: currentOrderNotes,
      lines: List.from(currentCart),
    );
    clearCurrentCart();
    await loadAllData();
    return trx.copyWithUnprintedBarItems(unprintedBarItems);
  }

  Future<String> submitVoid(TransactionModel trx, String reason) async {
    final prof = profile ?? await _service.fetchCurrentProfile();
    if (prof == null) throw Exception('Sesi login tidak ditemukan.');
    final msg = await _service.voidTransaction(
      profile: prof,
      trx: trx,
      reason: reason,
    );
    await loadAllData();
    return msg;
  }

  Future<String> submitJasaRoasting({
    required String roasterName,
    required String customerName,
    required String greenBeanName,
    required double greenWeightGram,
    required double roastedWeightGram,
    double? densityGL,
    double? moisturePct,
    required String roastLevel,
    required int batchCount,
    required String paymentMethod,
    required bool recordToPosIncome,
    required String notes,
  }) async {
    final prof = profile ?? await _service.fetchCurrentProfile();
    if (prof == null) throw Exception('Sesi login tidak ditemukan.');
    final msg = await _service.recordJasaRoasting(
      profile: prof,
      roasterName: roasterName,
      customerName: customerName,
      greenBeanName: greenBeanName,
      greenWeightGram: greenWeightGram,
      roastedWeightGram: roastedWeightGram,
      densityGL: densityGL,
      moisturePct: moisturePct,
      roastLevel: roastLevel,
      batchCount: batchCount,
      paymentMethod: paymentMethod,
      recordToPosIncome: recordToPosIncome,
      notes: notes,
    );
    await loadAllData();
    return msg;
  }

  Future<void> logout() async {
    await _service.signOut(profile);
    profile = null;
    activeBarShift = null;
    notifyListeners();
  }

  Future<CashierShiftModel> performCheckIn({
    required String cashierName,
    required double startingCash,
    required String facePhotoBase64,
  }) async {
    final prof = profile ?? await _service.fetchCurrentProfile();
    if (prof == null) throw Exception('Sesi login tidak ditemukan.');
    final shift = await _service.checkInShift(
      profile: prof,
      area: 'bar',
      cashierName: cashierName,
      startingCash: startingCash,
      facePhotoBase64: facePhotoBase64,
    );
    activeBarShift = shift;
    notifyListeners();
    return shift;
  }

  Future<SettlementRecapModel> performSettlement({
    required double actualDrawerCash,
    required String closingNotes,
  }) async {
    final prof = profile ?? await _service.fetchCurrentProfile();
    if (prof == null) throw Exception('Sesi login tidak ditemukan.');
    if (activeBarShift == null) throw Exception('Tidak ada shift aktif.');
    final recap = await _service.settleShift(
      profile: prof,
      shift: activeBarShift!,
      actualDrawerCash: actualDrawerCash,
      closingNotes: closingNotes,
    );
    activeBarShift = null;
    await loadAllData();
    return recap;
  }
}
