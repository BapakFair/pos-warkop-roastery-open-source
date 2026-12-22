import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../core/config.dart';
import '../models/pos_models.dart';
import '../services/supabase_pos_service.dart';

class PosProvider extends ChangeNotifier {
  static const _openBillsPrefKey = 'pos_warkop_open_bills_v1';
  static const _offlineQueuePrefKey = 'pos_warkop_offline_queue_v1';
  static const _cachePrefKey = 'pos_warkop_pos_cache_v1';
  final SupabasePosService _service = SupabasePosService();

  StaffProfile? profile;
  bool isLoading = false;
  String? errorMessage;

  // Offline-First & Auto-Sync State
  bool isOnline = true;
  bool isSyncingOffline = false;
  String? lastSyncMessage;
  List<PendingOfflineTransaction> pendingOfflineTransactions = [];
  List<TransactionModel> _serverTodayTransactions = [];
  Timer? _connectivityTimer;
  bool _isAppInForeground = true;
  int _consecutivePingFailures = 0;
  void Function(String title, String subtitle)? onAutoSyncComplete;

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

  Future<void> _loadOfflineQueueFromPrefs() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_offlineQueuePrefKey);
      if (raw != null && raw.isNotEmpty) {
        final decoded = jsonDecode(raw) as List;
        pendingOfflineTransactions = decoded
            .map((e) => PendingOfflineTransaction.fromJson(
                Map<String, dynamic>.from(e as Map)))
            .toList();
      }
    } catch (_) {}
  }

  Future<void> _persistOfflineQueue() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final encoded = jsonEncode(
          pendingOfflineTransactions.map((t) => t.toJson()).toList());
      await prefs.setString(_offlineQueuePrefKey, encoded);
    } catch (_) {}
  }

  Future<void> _saveCacheSnapshot() async {
    if (profile == null || allItems.isEmpty) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      final payload = {
        'saved_at': DateTime.now().toIso8601String(),
        'profile': profile?.toJson(),
        'items': allItems.map((i) => i.toJson()).toList(),
        'categories': allCategories.map((c) => c.toJson()).toList(),
        'today_transactions':
            _serverTodayTransactions.map((t) => t.toJson()).toList(),
        'active_bar_shift': activeBarShift?.toJson(),
      };
      await prefs.setString(_cachePrefKey, jsonEncode(payload));
    } catch (_) {}
  }

  Future<bool> _loadCacheSnapshot() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_cachePrefKey);
      if (raw == null || raw.isEmpty) return false;
      final map = Map<String, dynamic>.from(jsonDecode(raw) as Map);

      if (profile == null && map['profile'] is Map) {
        profile = StaffProfile.fromJson(
            Map<String, dynamic>.from(map['profile'] as Map));
      }
      if (allItems.isEmpty && map['items'] is List) {
        allItems = (map['items'] as List)
            .map((e) => PosItemModel.fromJson(Map<String, dynamic>.from(e)))
            .toList();
      }
      if (allCategories.isEmpty && map['categories'] is List) {
        allCategories = (map['categories'] as List)
            .map((e) => CategoryModel.fromJson(Map<String, dynamic>.from(e)))
            .toList();
      }
      if (_serverTodayTransactions.isEmpty &&
          map['today_transactions'] is List) {
        _serverTodayTransactions = (map['today_transactions'] as List)
            .map((e) =>
                TransactionModel.fromJson(Map<String, dynamic>.from(e)))
            .toList();
      }
      if (activeBarShift == null && map['active_bar_shift'] is Map) {
        activeBarShift = CashierShiftModel.fromJson(
            Map<String, dynamic>.from(map['active_bar_shift'] as Map));
      }
      return allItems.isNotEmpty;
    } catch (_) {
      return false;
    }
  }

  void _rebuildTodayTransactions() {
    final pendingModels = pendingOfflineTransactions
        .map((p) => p.toTransactionModel())
        .toList();
    todayTransactions = [...pendingModels, ..._serverTodayTransactions];
  }

  bool _isNetworkError(Object e) {
    if (e is SocketException ||
        e is TimeoutException ||
        e is HandshakeException) {
      return true;
    }
    final s = e.toString().toLowerCase();
    return s.contains('socketexception') ||
        s.contains('clientexception') ||
        s.contains('failed host lookup') ||
        s.contains('network is unreachable') ||
        s.contains('connection refused') ||
        s.contains('connection reset') ||
        s.contains('connection closed') ||
        s.contains('timed out') ||
        s.contains('timeoutexception') ||
        s.contains('software caused connection abort');
  }

  bool _isAuthExpiredError(Object e) {
    final s = e.toString().toLowerCase();
    return s.contains('jwt expired') ||
        s.contains('pgrst301') ||
        s.contains('invalid jwt') ||
        s.contains('refresh_token_not_found') ||
        s.contains('invalid refresh token');
  }

  Future<bool> _probeReachability() async {
    final parsedHost = Uri.tryParse(SupabaseConfig.url)?.host ?? '';
    final lookupHost = (parsedHost.isNotEmpty &&
            !parsedHost.contains('YOUR_PROJECT_ID'))
        ? parsedHost
        : 'supabase.co';
    try {
      final primary = await InternetAddress.lookup(lookupHost)
          .timeout(const Duration(seconds: 5));
      if (primary.isNotEmpty && primary.first.rawAddress.isNotEmpty) {
        return true;
      }
    } catch (_) {}

    try {
      final secondary = await InternetAddress.lookup('google.com')
          .timeout(const Duration(seconds: 4));
      if (secondary.isNotEmpty && secondary.first.rawAddress.isNotEmpty) {
        return true;
      }
    } catch (_) {}

    return false;
  }

  Future<bool> checkInternetNow({bool isBackgroundPoll = false}) async {
    final reachable = await _probeReachability();
    if (reachable) {
      _consecutivePingFailures = 0;
      if (!isOnline) {
        isOnline = true;
        notifyListeners();
      }
      return true;
    }

    _consecutivePingFailures++;
    if (!isBackgroundPoll || _consecutivePingFailures >= 2) {
      if (isOnline) {
        isOnline = false;
        notifyListeners();
      }
    }
    return false;
  }

  void onAppLifecycleChanged(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _isAppInForeground = true;
      _consecutivePingFailures = 0;
      Future.delayed(const Duration(milliseconds: 2500), () async {
        if (!_isAppInForeground) return;
        final onlineNow = await checkInternetNow(isBackgroundPoll: true);
        if (onlineNow) {
          await _service.ensureValidSession();
          if (pendingOfflineTransactions.isNotEmpty && !isSyncingOffline) {
            final res = await syncOfflineTransactions(silent: true);
            if (res.syncedCount > 0 && onAutoSyncComplete != null) {
              onAutoSyncComplete!(
                'Auto-Sync Berhasil (${res.syncedCount} Transaksi)',
                res.remainingCount == 0
                    ? 'Semua transaksi offline telah masuk ke server.'
                    : 'Sisa ${res.remainingCount} transaksi belum tersinkron.',
              );
            }
          } else if (profile == null || allItems.isEmpty) {
            await loadAllData();
          }
        }
      });
    } else if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden ||
        state == AppLifecycleState.detached) {
      _isAppInForeground = false;
    }
  }

  void startConnectivityMonitor() {
    _connectivityTimer?.cancel();
    _connectivityTimer = Timer.periodic(
      const Duration(seconds: 20),
      (_) async {
        if (!_isAppInForeground) return;

        final wasOffline = !isOnline;
        final onlineNow = await checkInternetNow(isBackgroundPoll: true);
        if (onlineNow &&
            pendingOfflineTransactions.isNotEmpty &&
            !isSyncingOffline) {
          final res = await syncOfflineTransactions(silent: true);
          if (res.syncedCount > 0 && onAutoSyncComplete != null) {
            onAutoSyncComplete!(
              'Auto-Sync Berhasil (${res.syncedCount} Transaksi)',
              res.remainingCount == 0
                  ? 'Semua transaksi offline telah masuk ke server.'
                  : 'Sisa ${res.remainingCount} transaksi belum tersinkron.',
            );
          }
        } else if (wasOffline && onlineNow) {
          await loadAllData();
        }
      },
    );
  }

  @override
  void dispose() {
    _connectivityTimer?.cancel();
    super.dispose();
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
    await _loadOpenBillsFromPrefs();
    await _loadOfflineQueueFromPrefs();
    await _loadCacheSnapshot();

    Future<void> fetchFromSupabase() async {
      final sessionReady = await _service.ensureValidSession();
      if (!sessionReady && _service.currentUser == null) {
        throw const SocketException('Sesi belum terhubung ke server');
      }

      final fetchedProfile = await _service
          .fetchCurrentProfile()
          .timeout(const Duration(seconds: 12));
      final results = await Future.wait([
        _service.fetchItems(),
        _service.fetchCategories(),
        _service.fetchTodayTransactions(),
        _service.fetchRoastingBatches(),
      ]).timeout(const Duration(seconds: 15));
      final fetchedItems = results[0] as List<PosItemModel>;
      final fetchedCategories = results[1] as List<CategoryModel>;
      final fetchedTrxs = results[2] as List<TransactionModel>;
      final fetchedBatches = results[3] as List<RoastingBatchModel>;
      final fetchedShift = await _service
          .fetchActiveOpenShift('bar')
          .timeout(const Duration(seconds: 10));

      if (fetchedProfile != null) {
        profile = fetchedProfile;
      }
      if (fetchedItems.isNotEmpty || allItems.isEmpty) {
        allItems = fetchedItems;
      }
      if (fetchedCategories.isNotEmpty || allCategories.isEmpty) {
        allCategories = fetchedCategories;
      }
      _serverTodayTransactions = fetchedTrxs;
      roastingBatches = fetchedBatches;
      if (fetchedProfile != null) {
        activeBarShift = fetchedShift;
      }
    }

    try {
      try {
        await fetchFromSupabase();
      } catch (firstErr) {
        if (_isAuthExpiredError(firstErr)) {
          await _service.ensureValidSession(forceRefresh: true);
          await fetchFromSupabase();
        } else {
          rethrow;
        }
      }
      _consecutivePingFailures = 0;
      isOnline = true;
      _rebuildTodayTransactions();
      await _saveCacheSnapshot();
    } catch (e) {
      if (_isNetworkError(e)) {
        _consecutivePingFailures = 2;
        isOnline = false;
        final hasCache = allItems.isNotEmpty || await _loadCacheSnapshot();
        _rebuildTodayTransactions();
        if (!hasCache) {
          errorMessage =
              'Internet terputus dan belum ada cache katalog lokal. Hubungkan internet sekali untuk memuat menu.';
        }
      } else {
        _rebuildTodayTransactions();
        if (allItems.isEmpty) {
          errorMessage = e.toString();
        }
      }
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
    StaffProfile? prof = profile;
    if (prof == null && isOnline) {
      try {
        prof = await _service
            .fetchCurrentProfile()
            .timeout(const Duration(seconds: 8));
        profile = prof;
      } catch (e) {
        if (_isNetworkError(e)) isOnline = false;
      }
    }
    if (prof == null) {
      await _loadCacheSnapshot();
      prof = profile;
    }
    if (prof == null) {
      throw Exception('Sesi login tidak ditemukan.');
    }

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
              itemArea: l.item.area,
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

    final snapshotLines = List<CartLine>.from(currentCart);
    final snapArea = checkoutArea;
    final snapCustomer = currentCustomerName;
    final snapOrderType = currentOrderType;
    final snapDiscount = currentDiscount;
    final snapNotes = currentOrderNotes;
    final snapSubtotal = subtotal;
    final snapTotal = totalAmount;

    if (isOnline) {
      try {
        await _service.ensureValidSession();
        TransactionModel trx;
        try {
          trx = await _service.processCheckout(
            profile: prof,
            area: snapArea,
            customerName: snapCustomer,
            orderType: snapOrderType,
            discount: snapDiscount,
            paymentMethod: paymentMethod,
            amountPaid: amountPaid,
            notes: snapNotes,
            lines: snapshotLines,
          );
        } catch (firstCheckoutErr) {
          if (_isAuthExpiredError(firstCheckoutErr)) {
            await _service.ensureValidSession(forceRefresh: true);
            trx = await _service.processCheckout(
              profile: prof,
              area: snapArea,
              customerName: snapCustomer,
              orderType: snapOrderType,
              discount: snapDiscount,
              paymentMethod: paymentMethod,
              amountPaid: amountPaid,
              notes: snapNotes,
              lines: snapshotLines,
            );
          } else {
            rethrow;
          }
        }
        clearCurrentCart();
        await loadAllData();
        return trx.copyWithUnprintedBarItems(unprintedBarItems);
      } catch (e) {
        if (!_isNetworkError(e)) rethrow;
        isOnline = false;
      }
    }

    // MODE OFFLINE: simpan ke antrean lokal agar kasir tetap jalan & bisa cetak struk Bluetooth
    final now = DateTime.now();
    final dateTag =
        '${now.year}${now.month.toString().padLeft(2, '0')}${now.day.toString().padLeft(2, '0')}';
    final timeTag =
        '${now.hour.toString().padLeft(2, '0')}${now.minute.toString().padLeft(2, '0')}${now.second.toString().padLeft(2, '0')}';
    final areaTag = snapArea == 'roastery' ? 'RST' : 'BAR';
    final localInv = 'OFFLINE-$areaTag-$dateTag-$timeTag';
    final localId = 'offline_${now.millisecondsSinceEpoch}';

    final rpcItems = snapshotLines.map((line) {
      final combinedNotes = [
        if (line.combinedNotesForReceipt.isNotEmpty)
          line.combinedNotesForReceipt,
        if (line.packagingName != null && line.packagingName!.isNotEmpty)
          'Kemasan: ${line.packagingName}',
      ].join(' • ');

      return {
        'item_id': line.item.id,
        'unit_name': line.unitName,
        'qty': line.qty,
        'conversion_factor': line.conversionFactor,
        'unit_price': line.unitPrice,
        'item_notes': combinedNotes.isEmpty ? null : combinedNotes,
        'packaging_item_id': line.packagingItemId,
      };
    }).toList();

    final receiptItems = snapshotLines
        .map(
          (l) => TransactionItemModel(
            id: l.lineId,
            itemId: l.item.id,
            itemName: l.item.name,
            itemArea: l.item.area,
            unitName: l.unitName,
            qty: l.qty.toDouble(),
            unitPrice: l.unitPrice,
            subtotal: l.subtotal,
            itemNotes: l.combinedNotesForReceipt,
          ),
        )
        .toList();

    final changeAmt =
        (amountPaid - snapTotal).clamp(0, double.infinity).toDouble();

    final pending = PendingOfflineTransaction(
      localId: localId,
      localInvoiceNumber: localInv,
      area: snapArea,
      cashierId: prof.id,
      cashierName: activeBarShift?.cashierName ?? prof.fullName,
      customerName:
          snapCustomer.trim().isEmpty ? 'Pelanggan Umum' : snapCustomer.trim(),
      orderType: snapOrderType,
      subtotal: snapSubtotal,
      discount: snapDiscount,
      totalAmount: snapTotal,
      paymentMethod: paymentMethod,
      amountPaid: amountPaid,
      changeAmount: changeAmt,
      notes: snapNotes,
      createdAt: now.toIso8601String(),
      rpcItems: rpcItems,
      receiptItems: receiptItems,
    );

    pendingOfflineTransactions.insert(0, pending);
    await _persistOfflineQueue();
    clearCurrentCart();
    _rebuildTodayTransactions();
    notifyListeners();

    return pending
        .toTransactionModel()
        .copyWithUnprintedBarItems(unprintedBarItems);
  }

  Future<({int syncedCount, int remainingCount, String message})>
      syncOfflineTransactions({bool silent = false}) async {
    if (isSyncingOffline) {
      return (
        syncedCount: 0,
        remainingCount: pendingOfflineTransactions.length,
        message: 'Sinkronisasi sedang berjalan...',
      );
    }
    if (pendingOfflineTransactions.isEmpty) {
      return (
        syncedCount: 0,
        remainingCount: 0,
        message: 'Tidak ada transaksi offline yang perlu disinkronkan.',
      );
    }

    isSyncingOffline = true;
    notifyListeners();

    final onlineNow = await checkInternetNow();
    if (!onlineNow) {
      isSyncingOffline = false;
      const msg =
          'Internet masih offline. Transaksi tetap aman tersimpan di perangkat.';
      lastSyncMessage = msg;
      notifyListeners();
      return (
        syncedCount: 0,
        remainingCount: pendingOfflineTransactions.length,
        message: msg,
      );
    }

    await _service.ensureValidSession();

    int synced = 0;
    final queueCopy = List<PendingOfflineTransaction>.from(
        pendingOfflineTransactions.reversed);

    for (final item in queueCopy) {
      try {
        await _service.syncPendingOfflineTransaction(
          pending: item,
          profile: profile,
        );
        pendingOfflineTransactions
            .removeWhere((p) => p.localId == item.localId);
        await _persistOfflineQueue();
        synced++;
      } catch (e) {
        final idx = pendingOfflineTransactions
            .indexWhere((p) => p.localId == item.localId);
        if (idx >= 0) {
          pendingOfflineTransactions[idx] = item.copyWithError(
            e.toString().replaceAll('Exception: ', ''),
          );
          await _persistOfflineQueue();
        }
        if (_isNetworkError(e)) {
          isOnline = false;
          break;
        }
      }
    }

    isSyncingOffline = false;
    final rem = pendingOfflineTransactions.length;
    final msg = synced > 0
        ? (rem == 0
            ? '✓ $synced transaksi offline berhasil disinkronkan ke server!'
            : '✓ $synced tersinkron, sisa $rem transaksi masih antre.')
        : (rem > 0
            ? 'Sinkronisasi gagal untuk $rem transaksi. Cek koneksi atau coba lagi.'
            : 'Semua transaksi sudah sinkron.');
    lastSyncMessage = msg;

    if (synced > 0) {
      await loadAllData();
    } else {
      _rebuildTodayTransactions();
      notifyListeners();
    }

    return (syncedCount: synced, remainingCount: rem, message: msg);
  }

  Future<String> submitVoid(TransactionModel trx, String reason) async {
    await _service.ensureValidSession();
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
    await _service.ensureValidSession();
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
    _connectivityTimer?.cancel();
    await _service.signOut(profile);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_cachePrefKey);
    } catch (_) {}
    profile = null;
    activeBarShift = null;
    notifyListeners();
  }

  Future<CashierShiftModel> performCheckIn({
    required String cashierName,
    required double startingCash,
    required String facePhotoBase64,
  }) async {
    await _service.ensureValidSession();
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
    await _saveCacheSnapshot();
    notifyListeners();
    return shift;
  }

  Future<SettlementRecapModel> performSettlement({
    required double actualDrawerCash,
    required String closingNotes,
  }) async {
    await _service.ensureValidSession();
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
    await _saveCacheSnapshot();
    await loadAllData();
    return recap;
  }
}
